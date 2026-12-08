import { useEffect, useState } from 'react';
import type { ArtistRef, TrackHit } from '../api/deezer';
import { buildShelves, surprise, type Novelty, type Shelf } from '../data/discover';
import { togglePlaylistTrack, useTrackState } from '../data/playlist';
import { putSetting, useSetting, type SavedSearch } from '../data/taste';
import { Bridge } from './Bridge';
import { CardMode } from './CardMode';

const NOVELTY_KEY = 'novelty';
const LEVELS: { id: Novelty; label: string; hint: string }[] = [
  { id: 0, label: 'Familiar', hint: 'Seus estilos e artistas parecidos com os seus' },
  { id: 1, label: 'Meio a meio', hint: 'Um passo além do que você costuma ouvir' },
  { id: 2, label: 'Novo', hint: 'Estilos que você ainda não explorou' },
];

type Open = SavedSearch & { similar?: boolean };

function ShelfCard({ hit, onArtist }: { hit: TrackHit; onArtist: (a: ArtistRef) => void }) {
  const state = useTrackState(hit);
  return (
    <div className="card">
      <div className="card-title" title={hit.title}>
        {hit.title}
      </div>
      <button className="link card-artist" onClick={() => onArtist({ id: hit.artistId, name: hit.artist })}>
        {hit.artist}
      </button>
      <button
        className={`icon-btn add ${state?.inPlaylist ? 'on' : ''}`}
        aria-label={state?.inPlaylist ? 'Remover da playlist' : 'Adicionar à playlist'}
        onClick={() => togglePlaylistTrack(hit)}
      >
        {state?.inPlaylist ? '✓' : '+'}
      </button>
    </div>
  );
}

export function Discover({ onOpen }: { onOpen: (s: Open) => void }) {
  const novelty = useSetting<Novelty>(NOVELTY_KEY, 0);
  const [shelves, setShelves] = useState<Shelf[]>();
  const [round, setRound] = useState(0);
  const [error, setError] = useState('');
  const [cards, setCards] = useState(false);
  const [bridge, setBridge] = useState(false);

  useEffect(() => {
    let stale = false;
    setShelves(undefined);
    setError('');
    buildShelves(novelty)
      .then((s) => !stale && setShelves(s))
      .catch(() => !stale && setError('Não foi possível carregar sugestões agora.'));
    return () => {
      stale = true;
    };
  }, [novelty, round]);

  const onSurprise = async () => {
    try {
      onOpen(await surprise(novelty));
    } catch {
      setError('Não foi possível sortear agora.');
    }
  };

  return (
    <div className="discover">
      <div className="segmented" role="radiogroup" aria-label="Quanto sair do seu gosto">
        {LEVELS.map((l) => (
          <button
            key={l.id}
            role="radio"
            aria-checked={novelty === l.id}
            className={novelty === l.id ? 'on' : ''}
            title={l.hint}
            onClick={() => putSetting(NOVELTY_KEY, l.id)}
          >
            {l.label}
          </button>
        ))}
      </div>
      <p className="muted small discover-hint">{LEVELS[novelty].hint}</p>

      <div className="chips">
        <button className="chip small gen" onClick={onSurprise}>
          🎲 Surpreenda-me
        </button>
        <button className="chip small" onClick={() => setCards(true)}>
          🃏 Descobrir uma a uma
        </button>
        <button className="chip small" onClick={() => setBridge(true)}>
          🌉 Ponte entre estilos
        </button>
        <button className="chip ghost small" onClick={() => setRound((r) => r + 1)} title="Outras sugestões">
          ↻
        </button>
      </div>

      {error && <p className="error small">{error}</p>}
      {!shelves && !error && <p className="muted center hint">Montando sugestões…</p>}

      {shelves?.map((s) => (
        <section key={s.key} className="shelf">
          <div className="shelf-head">
            {s.open ? (
              <button className="shelf-title link" onClick={() => onOpen(s.open!)}>
                {s.title} →
              </button>
            ) : (
              <h3 className="shelf-title">{s.title}</h3>
            )}
          </div>
          <div className="shelf-row">
            {s.tracks.map((h) => (
              <ShelfCard key={`${h.artistId}|${h.title}`} hit={h} onArtist={(artist) => onOpen({ artist })} />
            ))}
          </div>
        </section>
      ))}

      {cards && <CardMode novelty={novelty} onClose={() => setCards(false)} />}
      {bridge && <Bridge onClose={() => setBridge(false)} onArtist={(artist) => (setBridge(false), onOpen({ artist }))} />}
    </div>
  );
}
