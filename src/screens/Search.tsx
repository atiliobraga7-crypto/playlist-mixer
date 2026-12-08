import { useEffect, useRef, useState } from 'react';
import { relatedArtists, type ArtistRef } from '../api/deezer';
import { runSearch, type Filters, type SearchResult } from '../api/search';
import { TrackRow } from '../components/TrackRow';
import { trackId } from '../data/db';
import { STYLES, STYLE_BY_ID } from '../data/styles';
import {
  clearRecentSearches,
  getSetting,
  ownedTrackIds,
  putSetting,
  rememberSearch,
  searchKey,
  searchLabel,
  useRecentSearches,
  useSetting,
  type SavedSearch,
} from '../data/taste';
import { Discover } from './Discover';

const EMPTY: SearchResult = { tracks: [], artists: [] };
const LAST_KEY = 'lastSearch';
const HIDE_KEY = 'hideOwned';

/** Filter set from outside (e.g. a ranking click); `nonce` makes repeated clicks re-apply. */
export interface SearchIntent {
  q?: string;
  artist?: ArtistRef;
  styleId?: number;
  nonce: number;
}

export function Search({ intent }: { intent?: SearchIntent }) {
  const [input, setInput] = useState('');
  const [filters, setFilters] = useState<Filters>({ q: '', similar: false });
  const [result, setResult] = useState<SearchResult>(EMPTY);
  const [similar, setSimilar] = useState<ArtistRef[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pickStyle, setPickStyle] = useState(false);
  // What the user owned when the results loaded: adding a track does not make it vanish mid-list.
  const [ownedAtLoad, setOwnedAtLoad] = useState<Set<string>>(new Set());
  const hideOwned = useSetting(HIDE_KEY, false);
  const recents = useRecentSearches();

  const restored = useRef(false);

  // Restore the last search when the app opens (unless something else asked for a search).
  useEffect(() => {
    getSetting<Filters | undefined>(LAST_KEY, undefined).then((last) => {
      restored.current = true;
      if (!last) return;
      setInput((cur) => cur || last.q);
      setFilters((cur) => (cur.q || cur.artist || cur.styleId ? cur : last));
    });
  }, []);

  useEffect(() => {
    if (restored.current) putSetting(LAST_KEY, filters);
  }, [filters]);

  // Debounce typing into the query filter.
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === input ? f : { ...f, q: input })), 400);
    return () => clearTimeout(t);
  }, [input]);

  useEffect(() => {
    if (!intent) return;
    setInput(intent.q ?? '');
    setPickStyle(false);
    setFilters({ q: intent.q ?? '', artist: intent.artist, styleId: intent.styleId, similar: false });
  }, [intent]);

  useEffect(() => {
    let stale = false;
    setError('');
    if (!filters.q.trim() && !filters.artist && !filters.styleId) {
      setResult(EMPTY);
      return;
    }
    setLoading(true);
    Promise.all([runSearch(filters), ownedTrackIds()])
      .then(([r, owned]) => {
        if (stale) return;
        setResult(r);
        setOwnedAtLoad(owned);
      })
      .catch(() => !stale && setError('Não foi possível buscar agora. Verifique a conexão e tente de novo.'))
      .finally(() => !stale && setLoading(false));
    return () => {
      stale = true;
    };
  }, [filters]);

  useEffect(() => {
    setSimilar([]);
    if (!filters.artist) return;
    relatedArtists(filters.artist.id, 12)
      .then(setSimilar)
      .catch(() => {});
  }, [filters.artist]);

  const setArtist = (artist?: ArtistRef) => {
    setInput('');
    setFilters((f) => ({ ...f, q: '', artist, similar: artist ? f.similar : false }));
  };
  const setStyle = (styleId?: number) => {
    setPickStyle(false);
    setFilters((f) => ({ ...f, styleId }));
  };

  const hasFilters = !!(filters.artist || filters.styleId);
  const isEmpty = !filters.q.trim() && !hasFilters;

  // A search becomes "recent" once it has stayed on screen for a moment with results.
  useEffect(() => {
    if (isEmpty || !result.tracks.length) return;
    const t = setTimeout(() => rememberSearch({ q: filters.q.trim() || undefined, artist: filters.artist, styleId: filters.styleId }), 2000);
    return () => clearTimeout(t);
  }, [result, filters, isEmpty]);

  const openSaved = (s: SavedSearch & { similar?: boolean }) => {
    setInput(s.q ?? '');
    setPickStyle(false);
    setFilters({ q: s.q ?? '', artist: s.artist, styleId: s.styleId, similar: !!s.similar });
  };

  const tracks = hideOwned ? result.tracks.filter((h) => !ownedAtLoad.has(trackId(h.artist, h.title))) : result.tracks;
  const hiddenCount = result.tracks.length - tracks.length;

  return (
    <section className="search">
      <input
        className="search-input"
        type="search"
        placeholder="Buscar música ou artista…"
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />

      <div className="chips">
        {filters.artist && (
          <button className="chip active" onClick={() => setArtist(undefined)}>
            {filters.artist.name} ×
          </button>
        )}
        {filters.styleId != null && (
          <button className="chip active" onClick={() => setStyle(undefined)}>
            {STYLE_BY_ID.get(filters.styleId)?.label} ×
          </button>
        )}
        {filters.artist && (
          <button
            className={`chip ${filters.similar || filters.styleId ? 'active' : ''}`}
            onClick={() => setFilters((f) => ({ ...f, similar: !f.similar }))}
            title="Incluir músicas de artistas parecidos"
          >
            ≈ parecidos
          </button>
        )}
        {!filters.styleId && (
          <button className="chip" onClick={() => setPickStyle((v) => !v)}>
            + estilo
          </button>
        )}
        {!isEmpty && (
          <button
            className={`chip ${hideOwned ? 'active' : ''}`}
            onClick={() => putSetting(HIDE_KEY, !hideOwned)}
            title="Esconder músicas que já estão nas suas playlists"
          >
            {hideOwned ? '✓ ' : ''}só novidades
          </button>
        )}
        {!isEmpty && (
          <button className="chip ghost" onClick={() => (setInput(''), openSaved({}))}>
            limpar
          </button>
        )}
      </div>

      {isEmpty && recents.length > 0 && (
        <div className="strip">
          <span className="muted">Recentes:</span>
          {recents.map((r) => (
            <button key={searchKey(r)} className="chip small" onClick={() => openSaved(r)}>
              {searchLabel(r)}
            </button>
          ))}
          <button className="chip ghost small" onClick={() => clearRecentSearches()} title="Limpar recentes">
            ×
          </button>
        </div>
      )}

      {pickStyle && (
        <div className="chips wrap">
          {STYLES.map((s) => (
            <button key={s.id} className="chip" onClick={() => setStyle(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
      )}

      {similar.length > 0 && (
        <div className="strip">
          <span className="muted">Parecidos:</span>
          {similar.map((a) => (
            <button key={a.id} className="chip small" onClick={() => setArtist(a)}>
              {a.name}
            </button>
          ))}
        </div>
      )}

      {result.artists.length > 0 && (
        <div className="strip">
          <span className="muted">Artistas:</span>
          {result.artists.map((a) => (
            <button key={a.id} className="chip small" onClick={() => setArtist(a)}>
              {a.name}
            </button>
          ))}
        </div>
      )}

      {loading && <p className="muted center">Buscando…</p>}
      {error && <p className="error center">{error}</p>}
      {!loading && !error && tracks.length === 0 && !isEmpty && (
        <p className="muted center">{hiddenCount ? 'Você já tem todas as músicas desta busca.' : 'Nada encontrado.'}</p>
      )}
      {!loading && hiddenCount > 0 && tracks.length > 0 && (
        <p className="muted small">{hiddenCount} que você já tem foram escondidas.</p>
      )}
      {isEmpty && <Discover onOpen={openSaved} />}

      <ul className="tracks">
        {tracks.map((h) => (
          <TrackRow key={`${h.artist}|${h.title}`} hit={h} onArtist={setArtist} onStyle={setStyle} />
        ))}
      </ul>
    </section>
  );
}
