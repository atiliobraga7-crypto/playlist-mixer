import { useState } from 'react';
import type { ArtistRef } from '../api/deezer';
import { TrackRow } from '../components/TrackRow';
import { bridge, type BridgeResult } from '../data/discover';
import { STYLES, STYLE_BY_ID } from '../data/styles';

/** Finds artists that live between two styles. */
export function Bridge({ onClose, onArtist }: { onClose: () => void; onArtist: (a: ArtistRef) => void }) {
  const [a, setA] = useState(152); // Rock
  const [b, setB] = useState(78); // MPB
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<BridgeResult>();

  const run = async () => {
    setError('');
    setResult(undefined);
    setBusy('Procurando artistas…');
    try {
      setResult(await bridge(a, b, (d, n) => setBusy(`Analisando artistas… ${d}/${n}`)));
    } catch {
      setError('Não foi possível buscar agora.');
    } finally {
      setBusy('');
    }
  };

  const select = (value: number, set: (n: number) => void, label: string) => (
    <select aria-label={label} value={value} onChange={(e) => set(Number(e.target.value))}>
      {STYLES.map((s) => (
        <option key={s.id} value={s.id}>
          {s.label}
        </option>
      ))}
    </select>
  );

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Ponte entre estilos">
      <div className="sheet">
        <header className="sheet-head">
          <h2>🌉 Ponte entre estilos</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar" disabled={!!busy}>
            ×
          </button>
        </header>
        <div className="sheet-body">
          <div className="bridge-pick">
            {select(a, setA, 'Primeiro estilo')}
            <span className="muted">↔</span>
            {select(b, setB, 'Segundo estilo')}
            <button className="primary" onClick={run} disabled={!!busy || a === b}>
              Buscar
            </button>
          </div>
          <p className="muted small">A primeira busca de um par analisa 30 artistas (uns 10 s); depois fica em cache.</p>
          {busy && <p className="muted small">{busy}</p>}
          {error && <p className="error small">{error}</p>}

          {result && (
            <>
              {result.artists.length > 0 ? (
                <div className="strip">
                  <span className="muted">Entre {STYLE_BY_ID.get(a)?.label} e {STYLE_BY_ID.get(b)?.label}:</span>
                  {result.artists.map((r) => (
                    <button key={r.id} className="chip small" onClick={() => onArtist(r)}>
                      {r.name}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="muted small">Nenhum artista dos dois estilos ao mesmo tempo; aqui vai uma mistura alternada.</p>
              )}
              <ul className="tracks">
                {result.tracks.map((h) => (
                  <TrackRow key={`${h.artistId}|${h.title}`} hit={h} onArtist={onArtist} onStyle={() => {}} />
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
