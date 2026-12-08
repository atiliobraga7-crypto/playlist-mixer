import { artistTopTracks, genreTopTracks, relatedArtists, type ArtistRef, type TrackHit } from '../api/deezer';
import { db, trackId, type Track } from './db';
import { shuffle } from './mix';
import { currentPlaylist } from './playlist';
import { STYLES, STYLE_BY_ID } from './styles';
import { ownedTrackIds, skipFilter, tasteProfile } from './taste';

/** 0 = familiar (your styles/artists), 1 = a step away, 2 = new ground. */
export type Novelty = 0 | 1 | 2;

export interface Shelf {
  key: string;
  title: string;
  /** Opening the shelf in the search, when it maps to a filter. */
  open?: { artist?: ArtistRef; styleId?: number; similar?: boolean };
  tracks: TrackHit[];
}

const SHELF_SIZE = 12;
const pick = <T,>(list: T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

/** Keeps tracks that are new to the user and not skipped; one track per artist first, then fills. */
async function fresh(hits: TrackHit[], n = SHELF_SIZE): Promise<TrackHit[]> {
  const [owned, notSkipped] = await Promise.all([ownedTrackIds(), skipFilter()]);
  const ok = hits.filter((h) => !owned.has(trackId(h.artist, h.title)) && notSkipped(h));
  const seen = new Set<number>();
  const first = ok.filter((h) => !seen.has(h.artistId) && seen.add(h.artistId));
  return [...first, ...ok.filter((h) => !first.includes(h))].slice(0, n);
}

/** Primary style of the current playlist, falling back to the ranking. */
async function currentStyle(topStyles: number[]): Promise<number | undefined> {
  const p = await currentPlaylist();
  const tracks = (await db.tracks.bulkGet(p.trackIds)).filter((t): t is Track => !!t);
  const count = new Map<number, number>();
  for (const t of tracks) if (t.styles[0] != null) count.set(t.styles[0], (count.get(t.styles[0]) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? topStyles[0];
}

/** Related artists one step (familiar) or two steps (further) away from `seed`. */
async function neighbours(seed: ArtistRef, steps: 1 | 2): Promise<ArtistRef[]> {
  const first = await relatedArtists(seed.id, 10);
  if (steps === 1) return first;
  const known = new Set([seed.id, ...first.map((a) => a.id)]);
  const second = await Promise.all(shuffle(first).slice(0, 3).map((a) => relatedArtists(a.id, 10)));
  return shuffle(second.flat().filter((a) => !known.has(a.id) && known.add(a.id)));
}

async function tracksOf(artists: ArtistRef[], perArtist = 2): Promise<TrackHit[]> {
  const lists = await Promise.all(artists.slice(0, 6).map((a) => artistTopTracks(a.id, 5).then((l) => shuffle(l).slice(0, perArtist))));
  return shuffle(lists.flat());
}

/** Styles the user never (or least) used, in random order. */
function unusedStyles(used: Set<number>): number[] {
  const never = STYLES.filter((s) => !used.has(s.id) && s.id !== 95).map((s) => s.id); // skip kids' music
  return shuffle(never.length ? never : STYLES.map((s) => s.id));
}

async function styleShelf(styleId: number, title: string, key: string): Promise<Shelf> {
  return { key, title, open: { styleId }, tracks: await fresh(shuffle(await genreTopTracks(styleId, 100))) };
}

async function becauseShelf(seed: ArtistRef, steps: 1 | 2): Promise<Shelf> {
  const near = await neighbours(seed, steps);
  return {
    key: `because-${seed.id}-${steps}`,
    title: steps === 1 ? `Porque você adicionou ${seed.name}` : `Um passo além de ${seed.name}`,
    open: steps === 1 ? { artist: seed, similar: true } : undefined,
    tracks: await fresh(await tracksOf(near)),
  };
}

/** Discovery shelves for the empty search screen, shaped by the novelty level. */
export async function buildShelves(novelty: Novelty): Promise<Shelf[]> {
  const taste = await tasteProfile();
  const style = await currentStyle(taste.topStyles);
  const seed = taste.recentArtists[0] ?? taste.topArtists[0];
  const others = unusedStyles(taste.usedStyles);
  const label = (id: number) => STYLE_BY_ID.get(id)?.label ?? 'esse estilo';
  const jobs: Promise<Shelf>[] = [];

  if (novelty === 0) {
    if (style != null) jobs.push(styleShelf(style, `Continuar no ${label(style)}`, 'continue'));
    if (seed) jobs.push(becauseShelf(seed, 1));
    const second = taste.recentArtists[1];
    if (second) jobs.push(becauseShelf(second, 1));
  } else if (novelty === 1) {
    if (seed) jobs.push(becauseShelf(seed, 2));
    if (style != null) jobs.push(styleShelf(style, `Continuar no ${label(style)}`, 'continue'));
    jobs.push(styleShelf(others[0], `Fora da sua rotina: ${label(others[0])}`, 'out-0'));
  } else {
    jobs.push(styleShelf(others[0], `Fora da sua rotina: ${label(others[0])}`, 'out-0'));
    jobs.push(styleShelf(others[1], `Fora da sua rotina: ${label(others[1])}`, 'out-1'));
    if (seed) jobs.push(becauseShelf(seed, 2));
  }
  // No history yet: start from what is popular in two random styles.
  if (!jobs.length) for (const id of others.slice(0, 2)) jobs.push(styleShelf(id, `Para começar: ${label(id)}`, `start-${id}`));

  return (await Promise.all(jobs)).filter((s) => s.tracks.length > 0);
}

/** A random artist or style to open, according to the novelty level. */
export async function surprise(novelty: Novelty): Promise<{ artist?: ArtistRef; styleId?: number }> {
  const taste = await tasteProfile();
  const seed = pick(taste.topArtists.slice(0, 5));
  if (novelty === 2 || !seed) return { styleId: unusedStyles(taste.usedStyles)[0] };
  const artist = pick(await neighbours(seed, novelty === 0 ? 1 : 2));
  return artist ? { artist } : { styleId: unusedStyles(taste.usedStyles)[0] };
}

/** Endless-ish queue for the card mode: mixes all shelves, then refills from a new batch. */
export async function cardBatch(novelty: Novelty): Promise<TrackHit[]> {
  const shelves = await buildShelves(novelty);
  return shuffle(shelves.flatMap((s) => s.tracks));
}

export interface BridgeResult {
  artists: ArtistRef[];
  tracks: TrackHit[];
}

/**
 * Artists that sit between two styles: popular in one style while Deezer lists artists of the
 * other style among their related artists (or charting in both). Falls back to an alternating mix.
 */
export async function bridge(a: number, b: number, onProgress: (done: number, total: number) => void): Promise<BridgeResult> {
  const [ta, tb] = await Promise.all([genreTopTracks(a, 100), genreTopTracks(b, 100)]);
  const artistsOf = (list: TrackHit[]) => {
    const m = new Map<number, ArtistRef>();
    for (const h of list) if (!m.has(h.artistId)) m.set(h.artistId, { id: h.artistId, name: h.artist });
    return m;
  };
  const inA = artistsOf(ta);
  const inB = artistsOf(tb);
  const found = new Map<number, ArtistRef>();
  for (const [id, ref] of inA) if (inB.has(id)) found.set(id, ref);

  // Check each side's most popular artists against the other side.
  const probes: [ArtistRef, Map<number, ArtistRef>][] = [
    ...[...inA.values()].slice(0, 15).map((r): [ArtistRef, Map<number, ArtistRef>] => [r, inB]),
    ...[...inB.values()].slice(0, 15).map((r): [ArtistRef, Map<number, ArtistRef>] => [r, inA]),
  ];
  for (let i = 0; i < probes.length; i++) {
    const [ref, other] = probes[i];
    const related = await relatedArtists(ref.id, 20);
    if (related.some((r) => other.has(r.id))) found.set(ref.id, ref);
    onProgress(i + 1, probes.length);
  }

  const artists = [...found.values()];
  if (artists.length) return { artists, tracks: await fresh(await tracksOf(shuffle(artists), 3), 20) };
  const mixed: TrackHit[] = [];
  const sa = shuffle(ta);
  const sb = shuffle(tb);
  for (let i = 0; i < 10; i++) mixed.push(...[sa[i], sb[i]].filter(Boolean));
  return { artists: [], tracks: await fresh(mixed, 20) };
}
