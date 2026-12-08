import { artistTopTracks, genreTopTracks, relatedArtists, type ArtistRef, type TrackHit } from '../api/deezer';
import { trackId } from './db';
import { shuffle, spreadArtists } from './mix';

export type Seed = { kind: 'artist'; artist: ArtistRef; weight: number } | { kind: 'style'; styleId: number; label: string; weight: number };

export const seedKey = (s: Seed) => (s.kind === 'artist' ? `a${s.artist.id}` : `s${s.styleId}`);

const MAX_PER_ARTIST = 4; // keeps related-artist and style pools varied

/** Candidate tracks for one seed, in random order. */
async function pool(seed: Seed, withRelated: boolean): Promise<TrackHit[]> {
  if (seed.kind === 'style') return shuffle(await genreTopTracks(seed.styleId, 100));
  const own = shuffle(await artistTopTracks(seed.artist.id, 20));
  if (!withRelated) return own;
  const related = (await relatedArtists(seed.artist.id, 10)).slice(0, 6);
  const others = await Promise.all(related.map((r) => artistTopTracks(r.id, 6).then((l) => shuffle(l).slice(0, 4))));
  // Roughly half from the artist, half from similar artists.
  return shuffle([...own.slice(0, 10), ...others.flat()]);
}

/** Splits `size` among seeds by weight, summing exactly to `size`. */
export function quotas(weights: number[], size: number): number[] {
  if (!weights.length) return [];
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const raw = weights.map((w) => (w / total) * size);
  const out = raw.map(Math.floor);
  const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; out.reduce((a, b) => a + b, 0) < size; k++) out[order[k % order.length][1]]++;
  return out;
}

/**
 * Builds a mix: each seed contributes its share; shortfalls are refilled from the other seeds.
 * Result alternates between seeds and avoids the same artist twice in a row.
 */
export async function generateMix(
  seeds: Seed[],
  size: number,
  opts: { withRelated: boolean; exclude: Set<string> },
): Promise<TrackHit[]> {
  const pools = await Promise.all(seeds.map((s) => pool(s, opts.withRelated)));
  const want = quotas(
    seeds.map((s) => s.weight),
    size,
  );
  const taken = new Set(opts.exclude);
  const perArtist = new Map<number, number>();
  const seedArtistIds = new Set(seeds.flatMap((s) => (s.kind === 'artist' ? [s.artist.id] : [])));
  const picked: TrackHit[][] = seeds.map(() => []);
  const cursor = seeds.map(() => 0);

  const takeFrom = (i: number): boolean => {
    const p = pools[i];
    while (cursor[i] < p.length) {
      const h = p[cursor[i]++];
      const id = trackId(h.artist, h.title);
      const count = perArtist.get(h.artistId) ?? 0;
      if (taken.has(id) || (!seedArtistIds.has(h.artistId) && count >= MAX_PER_ARTIST)) continue;
      taken.add(id);
      perArtist.set(h.artistId, count + 1);
      picked[i].push(h);
      return true;
    }
    return false;
  };

  for (let i = 0; i < seeds.length; i++) for (let n = 0; n < want[i]; n++) if (!takeFrom(i)) break;

  // Refill from any seed that still has candidates.
  let total = picked.reduce((a, l) => a + l.length, 0);
  for (let i = 0; total < size && i < seeds.length * size; i++) if (takeFrom(i % seeds.length)) total++;

  // Round-robin across seeds so styles/artists alternate, then spread repeated artists.
  const merged: TrackHit[] = [];
  for (let k = 0; picked.some((l) => k < l.length); k++) for (const l of picked) if (k < l.length) merged.push(l[k]);
  return spreadArtists(merged);
}
