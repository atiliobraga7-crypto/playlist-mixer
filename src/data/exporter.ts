import { COST, NotFoundError, QuotaError, addToYtPlaylist, createYtPlaylist, searchVideos, type VideoCandidate } from '../api/youtube';
import { db, type Playlist, type Track } from './db';

type Confidence = NonNullable<Track['yt']>['confidence'];

const norm = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();

// Versions we avoid unless the track title itself asks for them.
const UNWANTED = ['live', 'ao vivo', 'en vivo', 'cover', 'karaoke', 'remix', 'reaction', 'react', 'tutorial', 'aula', 'instrumental', 'sped up', 'slowed', '8d', 'nightcore', 'acustico', 'acoustic'];

/** Higher is better. "Artist - Topic" channels are YouTube's official audio uploads. */
export function scoreCandidate(track: Track, c: VideoCandidate, position: number): number {
  const title = norm(c.title);
  const channel = norm(c.channel);
  const want = norm(track.title);
  const artist = norm(track.artist);
  let score = (5 - position) * 0.2;
  if (channel === `${artist} topic`) score += 3;
  else if (channel.includes(artist) || title.includes(artist)) score += 1;
  if (title.includes(want)) score += 2;
  if (/\b(official|oficial)\b/.test(title)) score += 0.5;
  for (const w of UNWANTED) if (title.includes(w) && !want.includes(w)) score -= 3;
  return score;
}

const confidenceOf = (score: number): Confidence => (score >= 4 ? 'high' : score >= 2 ? 'medium' : 'low');

export const needsSearch = (t: Track) => !t.yt;

/** Finds a YouTube video for each track not searched yet (100 quota units each). Stops on quota errors. */
export async function resolveTracks(tracks: Track[], onProgress: (done: number, total: number) => void) {
  const todo = tracks.filter(needsSearch);
  for (let i = 0; i < todo.length; i++) {
    const t = todo[i];
    const candidates = await searchVideos(`${t.artist} ${t.title}`);
    const ranked = candidates
      .map((c, pos) => ({ c, score: scoreCandidate(t, c, pos) }))
      .sort((a, b) => b.score - a.score);
    const best = ranked[0];
    await db.tracks.update(t.id, {
      yt: {
        videoId: best?.c.videoId,
        videoTitle: best?.c.title,
        channel: best?.c.channel,
        confidence: best ? confidenceOf(best.score) : 'none',
        confirmed: false,
        candidates: ranked.map((r) => r.c),
        resolvedAt: Date.now(),
      },
    });
    onProgress(i + 1, todo.length);
  }
}

/** User picked a video (from the candidates or a pasted link). */
export async function chooseVideo(trackId: string, video: VideoCandidate) {
  const t = await db.tracks.get(trackId);
  if (!t) return;
  const candidates = t.yt?.candidates ?? [];
  await db.tracks.update(trackId, {
    yt: {
      videoId: video.videoId,
      videoTitle: video.title,
      channel: video.channel,
      confidence: 'high',
      confirmed: true,
      candidates: candidates.some((c) => c.videoId === video.videoId) ? candidates : [video, ...candidates],
      resolvedAt: Date.now(),
    },
  });
}

/** Drops the match so the next export searches this track again. */
export const resetVideo = (trackId: string) => db.tracks.update(trackId, { yt: undefined });

export interface ExportPlan {
  toSearch: number;
  toAdd: Track[];
  createNew: boolean;
  cost: number;
}

/** What an export would do now: search unresolved tracks, create the playlist if needed, add missing items. */
export function planExport(playlist: Playlist, tracks: Track[], createNew: boolean): ExportPlan {
  const exported = createNew ? new Set<string>() : new Set(playlist.export?.exportedTrackIds ?? []);
  const toSearch = tracks.filter(needsSearch).length;
  const toAdd = tracks.filter((t) => !exported.has(t.id) && (needsSearch(t) || t.yt?.videoId));
  const cost = toSearch * COST.search + (createNew ? COST.playlistInsert : 0) + toAdd.length * COST.itemInsert;
  return { toSearch, toAdd, createNew, cost };
}

export interface ExportResult {
  ytPlaylistId?: string;
  added: number;
  skipped: number; // tracks with no video
  error?: string;
  quotaHit?: boolean;
}

/**
 * Adds missing tracks, in playlist order, to the YouTube playlist (creating it if needed).
 * Progress is saved after every item, so a quota stop can be resumed later.
 */
export async function runExport(
  playlist: Playlist,
  opts: { createNew: boolean; privacy: 'private' | 'unlisted' | 'public' },
  onStatus: (text: string) => void,
): Promise<ExportResult> {
  let ytPlaylistId = opts.createNew ? undefined : playlist.export?.ytPlaylistId;
  let exportedIds = opts.createNew ? [] : [...(playlist.export?.exportedTrackIds ?? [])];
  const result: ExportResult = { added: 0, skipped: 0 };

  const save = (status: 'partial' | 'done') =>
    db.playlists.update(playlist.id, {
      export: { ytPlaylistId, status, exportedTrackIds: exportedIds, lastExportAt: Date.now() },
    });

  try {
    const load = async () => (await db.tracks.bulkGet(playlist.trackIds)).filter((t): t is Track => !!t);
    await resolveTracks(await load(), (d, n) => onStatus(`Buscando vídeos… ${d}/${n}`));
    const tracks = await load();

    if (!ytPlaylistId) {
      onStatus('Criando playlist no YouTube…');
      ytPlaylistId = await createYtPlaylist(playlist.name, opts.privacy);
      exportedIds = [];
      await save('partial');
    }

    const pending = tracks.filter((t) => !exportedIds.includes(t.id));
    for (let i = 0; i < pending.length; i++) {
      const t = pending[i];
      if (!t.yt?.videoId) {
        result.skipped++;
        continue;
      }
      onStatus(`Adicionando ${i + 1}/${pending.length}: ${t.title}`);
      try {
        await addToYtPlaylist(ytPlaylistId, t.yt.videoId);
      } catch (e) {
        if (!(e instanceof NotFoundError) || e.reason === 'playlistNotFound') throw e;
        // Video removed or blocked: forget the match so it is searched again next time.
        await resetVideo(t.id);
        result.skipped++;
        continue;
      }
      exportedIds.push(t.id);
      result.added++;
      await save('partial');
      await db.events.add({ type: 'export', trackId: t.id, artist: t.artist, artistId: t.artistId, styles: t.styles, at: Date.now() });
    }
    await save(result.skipped ? 'partial' : 'done');
  } catch (e) {
    if (e instanceof QuotaError) result.quotaHit = true;
    if (e instanceof NotFoundError && e.reason === 'playlistNotFound') {
      // The playlist was deleted on YouTube: forget it so the next export creates a new one.
      ytPlaylistId = undefined;
      exportedIds = [];
      await db.playlists.update(playlist.id, { export: undefined });
      result.error = 'A playlist não existe mais no YouTube. Exporte de novo para criar outra.';
    } else {
      result.error = e instanceof Error ? e.message : 'Falha na exportação.';
      if (ytPlaylistId) await save('partial');
    }
  }
  result.ytPlaylistId = ytPlaylistId;
  return result;
}
