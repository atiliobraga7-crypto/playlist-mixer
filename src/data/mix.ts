import type { Track } from './db';

export type MixMode = 'shuffle' | 'styles' | 'artists';

export function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Round-robin across primary styles (largest group first), keeping order inside each group. */
export function interleaveStyles(tracks: Track[]): Track[] {
  const groups = new Map<number, Track[]>();
  for (const t of tracks) {
    const key = t.styles[0] ?? -1;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const lists = [...groups.values()].sort((a, b) => b.length - a.length);
  const out: Track[] = [];
  for (let i = 0; out.length < tracks.length; i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

/** Keeps the current order but avoids the same artist twice in a row whenever possible. */
export function spreadArtists<T extends { artistId: number }>(tracks: T[]): T[] {
  const rest = [...tracks];
  const out: T[] = [];
  while (rest.length) {
    const prev = out[out.length - 1]?.artistId;
    const i = rest.findIndex((t) => t.artistId !== prev);
    out.push(rest.splice(i === -1 ? 0 : i, 1)[0]);
  }
  return out;
}

export function applyMix(tracks: Track[], mode: MixMode): Track[] {
  if (mode === 'shuffle') return shuffle(tracks);
  if (mode === 'styles') return spreadArtists(interleaveStyles(shuffle(tracks)));
  return spreadArtists(tracks);
}
