import Dexie, { type EntityTable } from 'dexie';

export interface Track {
  id: string; // normalized "artist|title"
  title: string;
  artist: string;
  artistId: number;
  album?: string;
  albumId?: number;
  duration?: number; // seconds
  styles: number[]; // Deezer genre ids
  weight: 0 | 1 | 2;
  /** YouTube match, found once at export time and reused by every playlist. */
  yt?: {
    videoId?: string; // undefined = searched but nothing found
    videoTitle?: string;
    channel?: string;
    confidence: 'high' | 'medium' | 'low' | 'none';
    confirmed: boolean; // chosen or approved by the user
    candidates: { videoId: string; title: string; channel: string }[];
    resolvedAt: number;
  };
}

export interface Artist {
  id: number; // Deezer artist id
  name: string;
  styles: number[]; // Deezer genre ids
  fetchedAt: number;
}

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
  export?: {
    ytPlaylistId?: string;
    status: 'idle' | 'partial' | 'done';
    exportedTrackIds: string[];
    lastExportAt?: number;
  };
}

export interface AppEvent {
  id?: number;
  type: 'add' | 'fav' | 'fav2' | 'export';
  trackId: string;
  artist: string;
  artistId: number;
  styles: number[];
  at: number;
}

export interface ApiCacheEntry {
  key: string;
  data: unknown;
  expiresAt: number;
}

export interface Setting {
  key: string;
  value: unknown;
}

export const db = new Dexie('mixer') as Dexie & {
  tracks: EntityTable<Track, 'id'>;
  artists: EntityTable<Artist, 'id'>;
  playlists: EntityTable<Playlist, 'id'>;
  events: EntityTable<AppEvent, 'id'>;
  apiCache: EntityTable<ApiCacheEntry, 'key'>;
  settings: EntityTable<Setting, 'key'>;
};

db.version(1).stores({
  tracks: 'id, artistId, weight',
  artists: 'id',
  playlists: 'id, updatedAt',
  events: '++id, type, trackId, artistId, at',
  apiCache: 'key, expiresAt',
  settings: 'key',
});

/** Stable id for a track: lowercase, no accents, trimmed. */
export function trackId(artist: string, title: string): string {
  const norm = (s: string) =>
    s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  return `${norm(artist)}|${norm(title)}`;
}
