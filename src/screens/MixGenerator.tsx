import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { searchArtists, type ArtistRef } from '../api/deezer';
import { generateMix, quotas, seedKey, type Seed } from '../data/mixGenerator';
import { addGeneratedTracks, useCurrentPlaylist } from '../data/playlist';
import { computeRanking } from '../data/ranking';
import { STYLES } from '../data/styles';

const SIZES = [20, 30, 50];
const MAX_SEEDS = 3;

export function MixGenerator({ onClose }: { onClose: () => void }) {
  const current = useCurrentPlaylist();
  const [seeds, setSeeds] = useState<Seed[]>([]);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<ArtistRef[]>([]);
  const [size, setSize] = useState(30);
  const [replace, setReplace] = useState(false);
  const [withRelated, setWithRelated] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  // Quick picks from the personal ranking (all time).
  const favorites = useLiveQuery(async () => {
    const [artists, styles] = await Promise.all([computeRanking('artists', 'all', 4), computeRanking('styles', 'all', 4)]);
    return [
      ...artists.flatMap((a): Seed[] => (a.target.artist ? [{ kind: 'artist', artist: a.target.artist, weight: 50 }] : [])),
      ...styles.flatMap((s): Seed[] => (s.target.styleId ? [{ kind: 'style', styleId: s.target.styleId, label: s.label, weight: 50 }] : [])),
    ];
  });

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return setFound([]);
    const t = setTimeout(() => searchArtists(q, 6).then(setFound).catch(() => setFound([])), 350);
    return () => clearTimeout(t);
  }, [query]);

  const addSeed = (s: Seed) => {
    setSeeds((list) => (list.length >= MAX_SEEDS || list.some((x) => seedKey(x) === seedKey(s)) ? list : [...list, s]));
    setQuery('');
  };
  const setWeight = (key: string, weight: number) =>
    setSeeds((list) => list.map((s) => (seedKey(s) === key ? { ...s, weight } : s)));
  const removeSeed = (key: string) => setSeeds((list) => list.filter((s) => seedKey(s) !== key));

  const q = query.trim().toLowerCase();
  const styleMatches = q ? STYLES.filter((s) => s.label.toLowerCase().includes(q)).slice(0, 4) : [];
  const shares = quotas(
    seeds.map((s) => s.weight),
    size,
  );
  const full = seeds.length >= MAX_SEEDS;

  const onGenerate = async () => {
    if (!current) return;
    setError('');
    try {
      setBusy('Escolhendo músicas…');
      const exclude = new Set(replace ? [] : current.playlist.trackIds);
      const hits = await generateMix(seeds, size, { withRelated, exclude });
      if (!hits.length) throw new Error('Não encontrei músicas para essas escolhas.');
      await addGeneratedTracks(hits, replace, (d, n) => setBusy(`Adicionando ${d}/${n}…`));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao gerar o mix.');
    } finally {
      setBusy('');
    }
  };

  const label = (s: Seed) => (s.kind === 'artist' ? s.artist.name : s.label);

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Gerar mix">
      <div className="sheet">
        <header className="sheet-head">
          <h2>✨ Gerar mix</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar" disabled={!!busy}>
            ×
          </button>
        </header>

        <div className="sheet-body">
          <p className="muted small">Escolha até 3 artistas ou estilos e ajuste quanto cada um pesa no mix.</p>

          {!full && (
            <>
              <input
                className="search-input"
                placeholder="Buscar artista ou estilo…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {(found.length > 0 || styleMatches.length > 0) && (
                <div className="chips wrap">
                  {styleMatches.map((s) => (
                    <button key={`s${s.id}`} className="chip small" onClick={() => addSeed({ kind: 'style', styleId: s.id, label: s.label, weight: 50 })}>
                      ♫ {s.label}
                    </button>
                  ))}
                  {found.map((a) => (
                    <button key={a.id} className="chip small" onClick={() => addSeed({ kind: 'artist', artist: a, weight: 50 })}>
                      {a.name}
                    </button>
                  ))}
                </div>
              )}
              {!q && favorites && favorites.length > 0 && (
                <div className="strip">
                  <span className="muted">Seus favoritos:</span>
                  {favorites.map((s) => (
                    <button key={seedKey(s)} className="chip small" onClick={() => addSeed(s)}>
                      {s.kind === 'style' ? `♫ ${s.label}` : s.artist.name}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          <ul className="seed-list">
            {seeds.map((s, i) => (
              <li key={seedKey(s)} className="seed">
                <div className="seed-head">
                  <span className="track-title">
                    {s.kind === 'style' ? '♫ ' : ''}
                    {label(s)}
                  </span>
                  <span className="muted small">{shares[i]} músicas</span>
                  <button className="icon-btn" aria-label={`Remover ${label(s)}`} onClick={() => removeSeed(seedKey(s))}>
                    ×
                  </button>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={s.weight}
                  aria-label={`Peso de ${label(s)}`}
                  onChange={(e) => setWeight(seedKey(s), Number(e.target.value))}
                />
              </li>
            ))}
          </ul>
          {seeds.length === 0 && <p className="muted center hint">Adicione pelo menos um artista ou estilo.</p>}

          <div className="gen-options">
            <div className="segmented">
              {SIZES.map((n) => (
                <button key={n} className={size === n ? 'on' : ''} onClick={() => setSize(n)}>
                  {n} músicas
                </button>
              ))}
            </div>
            <div className="segmented">
              <button className={!replace ? 'on' : ''} onClick={() => setReplace(false)}>
                Adicionar à lista
              </button>
              <button className={replace ? 'on' : ''} onClick={() => setReplace(true)}>
                Substituir lista
              </button>
            </div>
            <label className="check">
              <input type="checkbox" checked={withRelated} onChange={(e) => setWithRelated(e.target.checked)} />
              Incluir artistas parecidos
            </label>
          </div>
        </div>

        <footer className="sheet-foot">
          {busy && <p className="muted small">{busy}</p>}
          {error && <p className="error small">{error}</p>}
          <div className="sheet-actions">
            <button className="primary" onClick={onGenerate} disabled={!!busy || seeds.length === 0}>
              Gerar
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
