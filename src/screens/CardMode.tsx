import { useCallback, useEffect, useRef, useState } from 'react';
import { albumGenres, type TrackHit } from '../api/deezer';
import { trackId } from '../data/db';
import { cardBatch, type Novelty } from '../data/discover';
import { cycleFavorite, togglePlaylistTrack, useTrackState } from '../data/playlist';
import { STYLE_BY_ID, knownStyles } from '../data/styles';
import { recordSkip } from '../data/taste';

const SWIPE_PX = 80;

/** One track at a time: ✓ adds to the playlist, ✗ skips (and teaches the suggestions). */
export function CardMode({ novelty, onClose }: { novelty: Novelty; onClose: () => void }) {
  const [queue, setQueue] = useState<TrackHit[]>([]);
  const [index, setIndex] = useState(0);
  const [added, setAdded] = useState(0);
  const [loading, setLoading] = useState(true);
  const [styles, setStyles] = useState<number[]>([]);
  const [dx, setDx] = useState(0);
  const seen = useRef(new Set<string>());
  const start = useRef<number | undefined>(undefined);

  const loadMore = useCallback(async () => {
    setLoading(true);
    try {
      const batch = (await cardBatch(novelty)).filter((h) => {
        const id = trackId(h.artist, h.title);
        return !seen.current.has(id) && seen.current.add(id);
      });
      setQueue((q) => [...q, ...batch]);
    } finally {
      setLoading(false);
    }
  }, [novelty]);

  useEffect(() => {
    loadMore();
  }, [loadMore]);

  const hit = queue[index];
  const state = useTrackState(hit ?? { title: '', artist: '', artistId: 0 });

  useEffect(() => {
    setStyles([]);
    if (!hit?.albumId) return;
    albumGenres(hit.albumId).then((g) => setStyles(knownStyles(g)), () => {});
  }, [hit]);

  // Keep a few cards ahead.
  useEffect(() => {
    if (!loading && queue.length - index < 3) loadMore();
  }, [index, queue.length, loading, loadMore]);

  const next = () => {
    setDx(0);
    setIndex((i) => i + 1);
  };
  const skip = () => {
    if (!hit) return;
    recordSkip(hit.artist, hit.title, hit.artistId);
    next();
  };
  const add = async () => {
    if (!hit) return;
    if (!state?.inPlaylist) {
      await togglePlaylistTrack(hit);
      setAdded((n) => n + 1);
    }
    next();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') skip();
      if (e.key === 'ArrowRight') add();
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const onPointerUp = () => {
    if (dx > SWIPE_PX) add();
    else if (dx < -SWIPE_PX) skip();
    else setDx(0);
    start.current = undefined;
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Descobrir uma a uma">
      <div className="sheet">
        <header className="sheet-head">
          <h2>🃏 Descobrir uma a uma</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar">
            ×
          </button>
        </header>
        <div className="sheet-body card-stage">
          {hit ? (
            <div
              className={`big-card ${dx > SWIPE_PX ? 'yes' : dx < -SWIPE_PX ? 'no' : ''}`}
              style={{ transform: `translateX(${dx}px) rotate(${dx / 20}deg)` }}
              onPointerDown={(e) => {
                start.current = e.clientX;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => start.current != null && setDx(e.clientX - start.current)}
              onPointerUp={onPointerUp}
              onPointerCancel={() => setDx(0)}
            >
              <div className="big-title">{hit.title}</div>
              <div className="big-artist">{hit.artist}</div>
              {hit.album && <div className="muted small">{hit.album}</div>}
              <div className="track-styles center-row">
                {styles.map((id) => (
                  <span key={id} className="tag">
                    {STYLE_BY_ID.get(id)?.label}
                  </span>
                ))}
              </div>
              {state?.inPlaylist && <div className="muted small">já está na playlist</div>}
            </div>
          ) : (
            <p className="muted center hint">{loading ? 'Buscando músicas…' : 'Acabaram as sugestões por agora.'}</p>
          )}
          <p className="muted small center">Arraste para a direita para adicionar, para a esquerda para pular.</p>
        </div>
        <footer className="sheet-foot">
          <div className="card-actions">
            <button className="round no" onClick={skip} disabled={!hit} aria-label="Pular">
              ✗
            </button>
            <button
              className={`round fav ${state?.weight ? 'on' : ''}`}
              onClick={() => hit && cycleFavorite(hit)}
              disabled={!hit}
              aria-label="Favoritar"
            >
              {state?.weight === 2 ? '♥♥' : state?.weight ? '♥' : '♡'}
            </button>
            <button className="round yes" onClick={add} disabled={!hit} aria-label="Adicionar">
              ✓
            </button>
          </div>
          <p className="muted small center">{added} adicionadas nesta rodada</p>
        </footer>
      </div>
    </div>
  );
}
