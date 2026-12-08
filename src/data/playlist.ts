import { useLiveQuery } from 'dexie-react-hooks';
import { albumGenres, type TrackHit } from '../api/deezer';
import { db, trackId, type AppEvent, type Playlist, type Track } from './db';
import { applyMix, type MixMode } from './mix';
import { knownStyles } from './styles';

const CURRENT_KEY = 'currentPlaylistId';

const newId = () => crypto.randomUUID();

export async function createPlaylist(name = 'Nova playlist'): Promise<Playlist> {
  const now = Date.now();
  const p: Playlist = { id: newId(), name, trackIds: [], createdAt: now, updatedAt: now };
  await db.transaction('rw', db.playlists, db.settings, async () => {
    await db.playlists.add(p);
    await db.settings.put({ key: CURRENT_KEY, value: p.id });
  });
  return p;
}

// Shared in-flight lookup so concurrent first calls do not each create a playlist.
let resolving: Promise<Playlist> | undefined;

export function currentPlaylist(): Promise<Playlist> {
  resolving ??= resolveCurrent().finally(() => (resolving = undefined));
  return resolving;
}

async function resolveCurrent(): Promise<Playlist> {
  const id = (await db.settings.get(CURRENT_KEY))?.value as string | undefined;
  const p = id ? await db.playlists.get(id) : undefined;
  if (p) return p;
  const latest = await db.playlists.orderBy('updatedAt').last();
  if (latest) {
    await db.settings.put({ key: CURRENT_KEY, value: latest.id });
    return latest;
  }
  return createPlaylist('Minha playlist');
}

export const setCurrentPlaylist = (id: string) => db.settings.put({ key: CURRENT_KEY, value: id });

export async function renamePlaylist(id: string, name: string) {
  await db.playlists.update(id, { name: name.trim() || 'Sem nome', updatedAt: Date.now() });
}

export async function deletePlaylist(id: string) {
  await db.playlists.delete(id);
  await db.settings.delete(CURRENT_KEY);
  await currentPlaylist(); // falls back to the latest one, or creates a new one
}

async function savePlaylistTracks(p: Playlist, trackIds: string[]) {
  await db.playlists.update(p.id, { trackIds, updatedAt: Date.now() });
}

function logEvent(type: AppEvent['type'], t: Track) {
  return db.events.add({ type, trackId: t.id, artist: t.artist, artistId: t.artistId, styles: t.styles, at: Date.now() });
}

/** Stores the track (with its album genres) if new; returns the stored version. */
async function upsertTrack(hit: TrackHit): Promise<Track> {
  const id = trackId(hit.artist, hit.title);
  const existing = await db.tracks.get(id);
  if (existing) return existing;
  const styles = hit.albumId ? knownStyles(await albumGenres(hit.albumId).catch(() => [])) : [];
  const t: Track = {
    id,
    title: hit.title,
    artist: hit.artist,
    artistId: hit.artistId,
    album: hit.album,
    albumId: hit.albumId,
    duration: hit.duration,
    styles,
    weight: 0,
  };
  await db.tracks.put(t);
  return t;
}

/** Adds the hit to the current playlist, or removes it if already there. */
export async function togglePlaylistTrack(hit: TrackHit) {
  const p = await currentPlaylist();
  const t = await upsertTrack(hit);
  if (p.trackIds.includes(t.id)) return savePlaylistTracks(p, p.trackIds.filter((id) => id !== t.id));
  await savePlaylistTracks(p, [...p.trackIds, t.id]);
  await logEvent('add', t);
}

/**
 * Adds generated tracks to the current playlist (or replaces its content).
 * Not logged as 'add' events: the ranking reflects the user's own picks, not the generator's.
 */
export async function addGeneratedTracks(hits: TrackHit[], replace: boolean, onProgress: (done: number, total: number) => void) {
  const ids: string[] = [];
  for (let i = 0; i < hits.length; i++) {
    ids.push((await upsertTrack(hits[i])).id);
    onProgress(i + 1, hits.length);
  }
  const p = await currentPlaylist();
  const base = replace ? [] : p.trackIds;
  await savePlaylistTracks(p, [...base, ...ids.filter((id) => !base.includes(id))]);
}

export async function removeFromPlaylist(id: string) {
  const p = await currentPlaylist();
  await savePlaylistTracks(p, p.trackIds.filter((x) => x !== id));
}

/** Cycles favorite weight: none → ♥ → ♥♥ → none. */
export async function cycleFavorite(hit: TrackHit) {
  const t = await upsertTrack(hit);
  const weight = ((t.weight + 1) % 3) as Track['weight'];
  await db.tracks.update(t.id, { weight });
  if (weight === 1) await logEvent('fav', t);
  if (weight === 2) await logEvent('fav2', t);
}

export async function reorderPlaylist(trackIds: string[]) {
  await savePlaylistTracks(await currentPlaylist(), trackIds);
}

export async function mixPlaylist(mode: MixMode) {
  const p = await currentPlaylist();
  const tracks = (await db.tracks.bulkGet(p.trackIds)).filter((t): t is Track => !!t);
  await savePlaylistTracks(p, applyMix(tracks, mode).map((t) => t.id));
}

// --- hooks ---

export function useCurrentPlaylist() {
  return useLiveQuery(async () => {
    const id = (await db.settings.get(CURRENT_KEY))?.value as string | undefined;
    const p = id ? await db.playlists.get(id) : undefined;
    if (!p) return undefined;
    const tracks = (await db.tracks.bulkGet(p.trackIds)).filter((t): t is Track => !!t);
    return { playlist: p, tracks };
  });
}

export const useAllPlaylists = () => useLiveQuery(() => db.playlists.orderBy('updatedAt').reverse().toArray(), []);

export function useTrackState(hit: TrackHit) {
  const id = trackId(hit.artist, hit.title);
  return useLiveQuery(async () => {
    const [t, current] = await Promise.all([db.tracks.get(id), db.settings.get(CURRENT_KEY)]);
    const p = current ? await db.playlists.get(current.value as string) : undefined;
    return { weight: t?.weight ?? 0, inPlaylist: !!p?.trackIds.includes(id) };
  }, [id]);
}
