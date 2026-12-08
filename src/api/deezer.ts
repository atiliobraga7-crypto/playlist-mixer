import { db, type Artist } from '../data/db';

// Deezer public API: free, no key. No CORS headers, so requests go through JSONP.
const BASE = 'https://api.deezer.com';
const CACHE_TTL = 30 * 24 * 3600 * 1000;
const MIN_INTERVAL_MS = 110; // Deezer allows 50 requests / 5 s
const TIMEOUT_MS = 10000;

export interface ArtistRef {
  id: number;
  name: string;
}

export interface TrackHit {
  title: string;
  artist: string;
  artistId: number;
  album?: string;
  albumId?: number;
  duration?: number; // seconds
}

type Prio = 'high' | 'low';

// --- scheduler: user searches ('high') jump ahead of background row lookups ('low') ---

type Job = { run: () => void; signal?: AbortSignal };
const queues: Record<Prio, Job[]> = { high: [], low: [] };
let lastCall = 0;
let pumping = false;
const inflight = new Map<string, Promise<any>>();

async function pump() {
  if (pumping) return;
  pumping = true;
  while (queues.high.length || queues.low.length) {
    const job = (queues.high.shift() ?? queues.low.shift())!;
    if (!job.signal?.aborted) {
      const wait = lastCall + MIN_INTERVAL_MS - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      lastCall = Date.now();
    }
    job.run();
  }
  pumping = false;
}

function schedule<T>(fn: () => Promise<T>, prio: Prio, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    queues[prio].push({
      signal,
      run: () => {
        if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
        fn().then(resolve, reject);
      },
    });
    pump();
  });
}

let cbSeq = 0;
function jsonp(path: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const cb = `__dz${++cbSeq}`;
    const script = document.createElement('script');
    const w = window as any;
    const cleanup = () => {
      clearTimeout(timer);
      delete w[cb];
      script.remove();
    };
    const timer = setTimeout(() => (cleanup(), reject(new Error('Deezer: timeout'))), TIMEOUT_MS);
    w[cb] = (data: unknown) => (cleanup(), resolve(data));
    script.onerror = () => (cleanup(), reject(new Error('Deezer: network error')));
    script.src = `${BASE}${path}${path.includes('?') ? '&' : '?'}output=jsonp&callback=${cb}`;
    document.head.appendChild(script);
  });
}

async function call(path: string, prio: Prio = 'high', signal?: AbortSignal): Promise<any> {
  const cached = await db.apiCache.get(path);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  const pending = inflight.get(path);
  if (pending) return pending;

  const fetchOnce = () => schedule(() => jsonp(path), prio, signal);
  const p = (async () => {
    let data = await fetchOnce();
    if (data?.error?.code === 4) {
      // quota exceeded: wait for the 5 s window and retry once
      await new Promise((r) => setTimeout(r, 5000));
      data = await fetchOnce();
    }
    if (data?.error?.code === 800) data = null; // no data
    else if (data?.error) throw new Error(`Deezer: ${data.error.message}`);
    await db.apiCache.put({ key: path, data, expiresAt: Date.now() + CACHE_TTL });
    return data;
  })().finally(() => inflight.delete(path));
  if (!signal) inflight.set(path, p);
  return p;
}

const enc = encodeURIComponent;

const toHit = (t: any): TrackHit => ({
  title: t.title,
  artist: t.artist?.name,
  artistId: t.artist?.id,
  album: t.album?.title,
  albumId: t.album?.id,
  duration: t.duration,
});

const hits = (data: any): TrackHit[] =>
  ((data?.data ?? []) as any[]).filter((t) => t.title && t.artist?.id).map(toHit);

// --- public API ---

export async function searchTracks(query: string, artist?: string, limit = 40): Promise<TrackHit[]> {
  const q = artist ? `artist:"${artist}" track:"${query}"` : query;
  return hits(await call(`/search?q=${enc(q)}&limit=${limit}`));
}

export async function searchArtists(query: string, limit = 8): Promise<ArtistRef[]> {
  const data = await call(`/search/artist?q=${enc(query)}&limit=${limit}`);
  return ((data?.data ?? []) as any[]).map((a) => ({ id: a.id, name: a.name }));
}

export async function artistTopTracks(artistId: number, limit = 25): Promise<TrackHit[]> {
  // Deezer's "top" also lists collaborations led by other artists; keep only the artist's own tracks.
  return hits(await call(`/artist/${artistId}/top?limit=${limit}`)).filter((h) => h.artistId === artistId);
}

export async function genreTopTracks(genreId: number, limit = 50): Promise<TrackHit[]> {
  return hits(await call(`/chart/${genreId}/tracks?limit=${limit}`));
}

/** Genre ids of an album (Deezer assigns genres per album). */
export async function albumGenres(albumId: number, prio: Prio = 'high', signal?: AbortSignal): Promise<number[]> {
  const data = await call(`/album/${albumId}`, prio, signal);
  return ((data?.genres?.data ?? []) as any[]).map((g) => g.id as number);
}

/** Artist genres = genres of the album of their most popular track. Persisted for 30 days. */
export async function artistInfo(ref: ArtistRef): Promise<Artist> {
  const stored = await db.artists.get(ref.id);
  if (stored && Date.now() - stored.fetchedAt < CACHE_TTL) return stored;
  const [top] = await artistTopTracks(ref.id, 3);
  const styles = top?.albumId ? await albumGenres(top.albumId) : [];
  const artist: Artist = { ...stored, id: ref.id, name: ref.name, styles, fetchedAt: Date.now() };
  await db.artists.put(artist);
  return artist;
}

export async function relatedArtists(artistId: number, limit = 12): Promise<ArtistRef[]> {
  const data = await call(`/artist/${artistId}/related?limit=${limit}`);
  return ((data?.data ?? []) as any[]).map((a) => ({ id: a.id, name: a.name }));
}
