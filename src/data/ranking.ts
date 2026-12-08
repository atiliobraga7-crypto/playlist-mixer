import { useLiveQuery } from 'dexie-react-hooks';
import { db, type AppEvent } from './db';
import { STYLE_BY_ID } from './styles';

export type RankKind = 'tracks' | 'artists' | 'styles';
export type Period = '30d' | '1y' | 'all';

/** Points per action: favoriting weighs more than adding; exporting confirms the choice. */
export const EVENT_WEIGHT: Record<AppEvent['type'], number> = { add: 1, export: 2, fav: 3, fav2: 5 };

const PERIOD_MS: Record<Period, number> = { '30d': 30 * 864e5, '1y': 365 * 864e5, all: Infinity };

export interface RankItem {
  key: string;
  label: string;
  sub?: string;
  score: number;
  /** What to filter in the search when the item is clicked. */
  target: { artist?: { id: number; name: string }; styleId?: number; q?: string };
}

export async function computeRanking(kind: RankKind, period: Period, limit = 10): Promise<RankItem[]> {
  const since = period === 'all' ? 0 : Date.now() - PERIOD_MS[period];
  const events = await db.events.where('at').aboveOrEqual(since).toArray();
  const scores = new Map<string, RankItem>();

  const bump = (key: string, make: () => Omit<RankItem, 'score'>, pts: number) => {
    const item = scores.get(key) ?? { ...make(), score: 0 };
    item.score += pts;
    scores.set(key, item);
  };

  for (const e of events) {
    const pts = EVENT_WEIGHT[e.type];
    if (kind === 'artists') {
      bump(String(e.artistId), () => ({ key: String(e.artistId), label: e.artist, target: { artist: { id: e.artistId, name: e.artist } } }), pts);
    } else if (kind === 'styles') {
      const id = e.styles[0];
      if (id == null || !STYLE_BY_ID.has(id)) continue;
      bump(String(id), () => ({ key: String(id), label: STYLE_BY_ID.get(id)!.label, target: { styleId: id } }), pts);
    } else {
      bump(e.trackId, () => ({ key: e.trackId, label: e.trackId, sub: e.artist, target: {} }), pts);
    }
  }

  const top = [...scores.values()].sort((a, b) => b.score - a.score).slice(0, limit);

  if (kind === 'tracks') {
    const tracks = await db.tracks.bulkGet(top.map((t) => t.key));
    top.forEach((item, i) => {
      const t = tracks[i];
      if (!t) return;
      item.label = t.title;
      item.target = { q: t.title, artist: { id: t.artistId, name: t.artist } };
    });
  }
  return top;
}

export const useRanking = (kind: RankKind, period: Period) =>
  useLiveQuery(() => computeRanking(kind, period), [kind, period]);
