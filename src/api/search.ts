import { trackId } from '../data/db';
import {
  albumGenres,
  artistInfo,
  artistTopTracks,
  genreTopTracks,
  relatedArtists,
  searchArtists,
  searchTracks,
  type ArtistRef,
  type TrackHit,
} from './deezer';

export interface Filters {
  q: string;
  artist?: ArtistRef;
  styleId?: number;
  /** Include tracks from related artists (only meaningful with an artist). */
  similar: boolean;
}

export interface SearchResult {
  tracks: TrackHit[];
  /** Artist suggestions for a plain text search. */
  artists: ArtistRef[];
}

const dedupe = (list: TrackHit[]) => {
  const seen = new Set<string>();
  return list.filter((h) => {
    const id = trackId(h.artist, h.title);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
};

/** Round-robin merge so one artist does not dominate the list. */
const interleave = (lists: TrackHit[][]) => {
  const out: TrackHit[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
};

async function filterHitsByStyle(list: TrackHit[], styleId: number): Promise<TrackHit[]> {
  const albumIds = [...new Set(list.map((h) => h.albumId).filter((id): id is number => !!id))];
  const ok = new Set<number>();
  await Promise.all(albumIds.map(async (id) => (await albumGenres(id)).includes(styleId) && ok.add(id)));
  return list.filter((h) => h.albumId && ok.has(h.albumId));
}

export async function runSearch(f: Filters): Promise<SearchResult> {
  const q = f.q.trim();

  // Text query: full-text search, optionally scoped to the artist, then filtered by album genre.
  if (q) {
    const [found, artists] = await Promise.all([
      searchTracks(q, f.artist?.name),
      f.artist ? Promise.resolve([]) : searchArtists(q),
    ]);
    const tracks = f.styleId ? await filterHitsByStyle(found, f.styleId) : found;
    return { tracks: dedupe(tracks), artists };
  }

  // Artist (+ related and/or style): the artist's top tracks mixed with related artists' top tracks.
  if (f.artist) {
    const wantRelated = f.similar || !!f.styleId;
    let refs: ArtistRef[] = [f.artist];
    if (wantRelated) refs.push(...(await relatedArtists(f.artist.id, 20)));
    if (f.styleId) {
      const infos = await Promise.all(refs.map(artistInfo));
      refs = refs.filter((_, i) => infos[i].styles.includes(f.styleId!));
    }
    const lists = await Promise.all(
      refs.slice(0, 8).map((r) => artistTopTracks(r.id, r.id === f.artist!.id ? 12 : 5)),
    );
    return { tracks: dedupe(interleave(lists)), artists: [] };
  }

  // Style only: Deezer chart for the genre.
  if (f.styleId) return { tracks: dedupe(await genreTopTracks(f.styleId, 50)), artists: [] };

  return { tracks: [], artists: [] };
}
