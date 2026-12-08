import { db } from '../data/db';
import { getAccessToken, invalidateToken } from './google';

const BASE = 'https://www.googleapis.com/youtube/v3';
export const DAILY_QUOTA = 10_000;
export const COST = { search: 100, playlistInsert: 50, itemInsert: 50 } as const;
const QUOTA_KEY = 'ytQuota';

export class QuotaError extends Error {
  constructor() {
    super('A cota diária do YouTube acabou. Ela renova à meia-noite do horário do Pacífico (≈ 4h–5h em Brasília).');
  }
}
export class NotFoundError extends Error {
  constructor(
    message: string,
    readonly reason?: string,
  ) {
    super(message);
  }
}

export interface VideoCandidate {
  videoId: string;
  title: string;
  channel: string;
}

// --- local quota estimate (YouTube resets at midnight Pacific Time) ---

const pacificDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });

export async function quotaUsedToday(): Promise<number> {
  const q = (await db.settings.get(QUOTA_KEY))?.value as { day: string; used: number } | undefined;
  return q?.day === pacificDay() ? q.used : 0;
}

async function addQuota(units: number) {
  await db.settings.put({ key: QUOTA_KEY, value: { day: pacificDay(), used: (await quotaUsedToday()) + units } });
}

/** Marks today's quota as exhausted when Google says so, keeping the estimate honest. */
const markQuotaExhausted = () => db.settings.put({ key: QUOTA_KEY, value: { day: pacificDay(), used: DAILY_QUOTA } });

// --- requests ---

async function yt(path: string, cost: number, init: RequestInit = {}, retried = false): Promise<any> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${await getAccessToken()}`, 'Content-Type': 'application/json' },
  });
  if (res.status === 401 && !retried) {
    invalidateToken();
    return yt(path, cost, init, true);
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) {
    await addQuota(cost);
    return data;
  }
  const reason = data?.error?.errors?.[0]?.reason;
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
    await markQuotaExhausted();
    throw new QuotaError();
  }
  await addQuota(cost); // failed calls still consume quota
  if (res.status === 404) throw new NotFoundError(data?.error?.message ?? 'Não encontrado', reason);
  throw new Error(`YouTube: ${data?.error?.message ?? res.statusText}`);
}

export async function searchVideos(query: string): Promise<VideoCandidate[]> {
  const qs = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoCategoryId: '10', // Music
    maxResults: '5',
    q: query,
  });
  const data = await yt(`/search?${qs}`, COST.search);
  return (data.items ?? []).map((it: any) => ({
    videoId: it.id.videoId,
    title: decodeEntities(it.snippet.title),
    channel: decodeEntities(it.snippet.channelTitle),
  }));
}

export async function createYtPlaylist(title: string, privacy: 'private' | 'unlisted' | 'public'): Promise<string> {
  const data = await yt('/playlists?part=snippet,status', COST.playlistInsert, {
    method: 'POST',
    body: JSON.stringify({
      snippet: { title, description: 'Criada com Playlist Mixer' },
      status: { privacyStatus: privacy },
    }),
  });
  return data.id;
}

export async function addToYtPlaylist(playlistId: string, videoId: string): Promise<void> {
  await yt('/playlistItems?part=snippet', COST.itemInsert, {
    method: 'POST',
    body: JSON.stringify({ snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } }),
  });
}

/** YouTube search returns HTML-escaped titles (&amp;, &#39;…). */
function decodeEntities(s: string): string {
  const el = document.createElement('textarea');
  el.innerHTML = s;
  return el.value;
}

/** Accepts a full YouTube/YouTube Music URL or a bare 11-char id. */
export function parseVideoId(input: string): string | undefined {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/);
  return m?.[1];
}
