import { useState } from 'react';
import { useRanking, type Period, type RankItem, type RankKind } from '../data/ranking';

const KINDS: { id: RankKind; label: string }[] = [
  { id: 'tracks', label: 'Músicas' },
  { id: 'artists', label: 'Artistas' },
  { id: 'styles', label: 'Estilos' },
];

const PERIODS: { id: Period; label: string }[] = [
  { id: '30d', label: '30 dias' },
  { id: '1y', label: '1 ano' },
  { id: 'all', label: 'Sempre' },
];

export function Ranking({ onOpen }: { onOpen: (target: RankItem['target']) => void }) {
  const [kind, setKind] = useState<RankKind>('tracks');
  const [period, setPeriod] = useState<Period>('30d');
  const items = useRanking(kind, period);
  const max = items?.[0]?.score ?? 1;

  return (
    <section className="ranking">
      <div className="segmented">
        {KINDS.map((k) => (
          <button key={k.id} className={kind === k.id ? 'on' : ''} onClick={() => setKind(k.id)}>
            {k.label}
          </button>
        ))}
      </div>
      <div className="chips">
        {PERIODS.map((p) => (
          <button key={p.id} className={`chip small ${period === p.id ? 'active' : ''}`} onClick={() => setPeriod(p.id)}>
            {p.label}
          </button>
        ))}
      </div>

      {items && items.length === 0 && (
        <p className="muted center hint">Seu ranking aparece conforme você adiciona e favorita músicas.</p>
      )}

      <ol className="rank-list">
        {items?.map((it, i) => (
          <li key={it.key}>
            <button className="rank-row" onClick={() => onOpen(it.target)} title="Abrir na busca">
              <span className="rank-pos">{i + 1}</span>
              <span className="rank-main">
                <span className="track-title">{it.label}</span>
                {it.sub && <span className="track-meta muted">{it.sub}</span>}
                <span className="rank-bar">
                  <span style={{ width: `${(it.score / max) * 100}%` }} />
                </span>
              </span>
              <span className="rank-score muted">{it.score} pts</span>
            </button>
          </li>
        ))}
      </ol>
      {items && items.length > 0 && (
        <p className="muted rank-note">Pontos: adicionar 1 · exportar 2 · ♥ 3 · ♥♥ 5</p>
      )}
    </section>
  );
}
