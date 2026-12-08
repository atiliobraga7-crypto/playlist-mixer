import { useEffect, useState } from 'react';
import { relatedArtists, type ArtistRef } from '../api/deezer';
import { runSearch, type Filters, type SearchResult } from '../api/search';
import { TrackRow } from '../components/TrackRow';
import { STYLES, STYLE_BY_ID } from '../data/styles';

const EMPTY: SearchResult = { tracks: [], artists: [] };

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
    runSearch(filters)
      .then((r) => !stale && setResult(r))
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
        {hasFilters && (
          <button className="chip ghost" onClick={() => (setArtist(undefined), setStyle(undefined))}>
            limpar
          </button>
        )}
      </div>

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
      {!loading && !error && result.tracks.length === 0 && (filters.q || hasFilters) && (
        <p className="muted center">Nada encontrado.</p>
      )}
      {!filters.q && !hasFilters && (
        <p className="muted center hint">Digite uma música ou artista, ou escolha um estilo.</p>
      )}

      <ul className="tracks">
        {result.tracks.map((h) => (
          <TrackRow key={`${h.artist}|${h.title}`} hit={h} onArtist={setArtist} onStyle={setStyle} />
        ))}
      </ul>
    </section>
  );
}
