import { useLiveQuery } from 'dexie-react-hooks';
import type { ArtistRef } from '../api/deezer';
import { db, trackId } from './db';
import { STYLE_BY_ID } from './styles';

// --- small persisted preferences (settings table) ---

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  return ((await db.settings.get(key))?.value as T) ?? fallback;
}

export const putSetting = (key: string, value: unknown) => db.settings.put({ key, value });

export function useSetting<T>(key: string, fallback: T): T {
  return useLiveQuery(() => getSetting(key, fallback), [key]) ?? fallback;
}

// --- recent searches ---

export interface SavedSearch {
  q?: string;
  artist?: ArtistRef;
  styleId?: number;
}

const RECENT_KEY = 'recentSearches';
const MAX_RECENT = 8;

export const searchKey = (s: SavedSearch) => `${s.q?.trim().toLowerCase() ?? ''}|${s.artist?.id ?? ''}|${s.styleId ?? ''}`;

export function searchLabel(s: SavedSearch): string {
  return [s.q?.trim() && `“${s.q.trim()}”`, s.artist?.name, s.styleId != null && STYLE_BY_ID.get(s.styleId)?.label]
    .filter(Boolean)
    .join(' + ');
}

export async function rememberSearch(s: SavedSearch) {
  if (!searchLabel(s)) return;
  const list = await getSetting<SavedSearch[]>(RECENT_KEY, []);
  const next = [s, ...list.filter((x) => searchKey(x) !== searchKey(s))].slice(0, MAX_RECENT);
  await putSetting(RECENT_KEY, next);
}

export const useRecentSearches = () => useSetting<SavedSearch[]>(RECENT_KEY, []);
export const clearRecentSearches = () => putSetting(RECENT_KEY, []);

// --- what the user already has (any playlist or exported) ---

export async function ownedTrackIds(): Promise<Set<string>> {
  const playlists = await db.playlists.toArray();
  return new Set(playlists.flatMap((p) => [...p.trackIds, ...(p.export?.exportedTrackIds ?? [])]));
}

export const useOwnedTrackIds = () => useLiveQuery(ownedTrackIds) ?? new Set<string>();

// --- skips from the card discovery mode ---

const SKIPS_KEY = 'skips';
const ARTIST_SKIP_LIMIT = 3; // artists skipped this often stop being suggested

interface Skips {
  tracks: string[];
  artists: Record<number, number>;
}

export async function recordSkip(artist: string, title: string, artistId: number) {
  const s = await getSetting<Skips>(SKIPS_KEY, { tracks: [], artists: {} });
  s.tracks = [trackId(artist, title), ...s.tracks.filter((t) => t !== trackId(artist, title))].slice(0, 500);
  s.artists[artistId] = (s.artists[artistId] ?? 0) + 1;
  await putSetting(SKIPS_KEY, s);
}

export async function skipFilter(): Promise<(h: { artist: string; title: string; artistId: number }) => boolean> {
  const s = await getSetting<Skips>(SKIPS_KEY, { tracks: [], artists: {} });
  const tracks = new Set(s.tracks);
  return (h) => !tracks.has(trackId(h.artist, h.title)) && (s.artists[h.artistId] ?? 0) < ARTIST_SKIP_LIMIT;
}

// --- taste profile from the event log ---

export interface Taste {
  topStyles: number[]; // most chosen first
  topArtists: ArtistRef[];
  recentArtists: ArtistRef[]; // from the latest adds/favorites, newest first
  usedStyles: Set<number>;
}

export async function tasteProfile(): Promise<Taste> {
  const events = await db.events.orderBy('at').reverse().toArray();
  const styleScore = new Map<number, number>();
  const artistScore = new Map<number, { ref: ArtistRef; score: number }>();
  const recent: ArtistRef[] = [];
  for (const e of events) {
    const s = e.styles[0];
    if (s != null) styleScore.set(s, (styleScore.get(s) ?? 0) + 1);
    const a = artistScore.get(e.artistId) ?? { ref: { id: e.artistId, name: e.artist }, score: 0 };
    a.score++;
    artistScore.set(e.artistId, a);
    if (e.type !== 'export' && !recent.some((r) => r.id === e.artistId)) recent.push({ id: e.artistId, name: e.artist });
  }
  const topStyles = [...styleScore].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  return {
    topStyles,
    topArtists: [...artistScore.values()].sort((a, b) => b.score - a.score).map((a) => a.ref),
    recentArtists: recent.slice(0, 5),
    usedStyles: new Set(topStyles),
  };
}
