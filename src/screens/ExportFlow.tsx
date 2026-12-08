import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getClientId } from '../api/google';
import { COST, DAILY_QUOTA, parseVideoId, quotaUsedToday } from '../api/youtube';
import type { Track } from '../data/db';
import { chooseVideo, needsSearch, planExport, resetVideo, resolveTracks, runExport, type ExportResult } from '../data/exporter';
import { useCurrentPlaylist } from '../data/playlist';

type Privacy = 'private' | 'unlisted' | 'public';

const BADGE: Record<string, { icon: string; label: string }> = {
  pending: { icon: '○', label: 'a buscar' },
  high: { icon: '🟢', label: 'confiável' },
  medium: { icon: '🟡', label: 'conferir' },
  low: { icon: '🔴', label: 'duvidoso' },
  none: { icon: '⚠️', label: 'não achado' },
};

const fmt = (n: number) => n.toLocaleString('pt-BR');

function ReviewRow({ track, exported }: { track: Track; exported: boolean }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const yt = track.yt;
  const badge = BADGE[yt ? (yt.confirmed ? 'high' : yt.confidence) : 'pending'];

  const usePastedLink = () => {
    const id = parseVideoId(link);
    if (!id) return alert('Link do YouTube inválido.');
    chooseVideo(track.id, { videoId: id, title: 'Vídeo escolhido por link', channel: '' });
    setLink('');
  };

  return (
    <li className="rv-row">
      <button className="rv-head" onClick={() => yt && setOpen((v) => !v)} disabled={!yt}>
        <span className="rv-badge" title={badge.label}>
          {badge.icon}
        </span>
        <span className="track-main">
          <span className="track-title">{track.title}</span>
          <span className="track-meta muted">
            {track.artist}
            {yt?.videoTitle && ` → ${yt.videoTitle}`}
          </span>
        </span>
        {exported && <span className="muted small">✓ enviada</span>}
      </button>

      {open && yt && (
        <div className="rv-body">
          {yt.candidates.map((c) => (
            <label key={c.videoId} className="rv-cand">
              <input
                type="radio"
                name={`v-${track.id}`}
                checked={c.videoId === yt.videoId}
                onChange={() => chooseVideo(track.id, c)}
              />
              <span className="track-main">
                <span>{c.title}</span>
                <span className="muted small">{c.channel}</span>
              </span>
              <a href={`https://www.youtube.com/watch?v=${c.videoId}`} target="_blank" rel="noreferrer" className="small">
                ver
              </a>
            </label>
          ))}
          <div className="rv-paste">
            <input
              className="search-input"
              placeholder="Ou cole um link do YouTube"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && usePastedLink()}
            />
            <button className="chip small" onClick={usePastedLink}>
              Usar
            </button>
          </div>
          <button className="chip ghost small" onClick={() => resetVideo(track.id)} title={`Custa ${COST.search} unidades`}>
            Buscar de novo
          </button>
        </div>
      )}
    </li>
  );
}

export function ExportFlow({ onClose }: { onClose: () => void }) {
  const current = useCurrentPlaylist();
  const used = useLiveQuery(quotaUsedToday) ?? 0;
  const [privacy, setPrivacy] = useState<Privacy>('private');
  const [forceNew, setForceNew] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<ExportResult>();

  if (!current) return null;
  const { playlist, tracks } = current;
  const hasRemote = !!playlist.export?.ytPlaylistId;
  const createNew = !hasRemote || forceNew;
  const plan = planExport(playlist, tracks, createNew);
  const remaining = Math.max(0, DAILY_QUOTA - used);
  const exportedIds = new Set(createNew ? [] : playlist.export?.exportedTrackIds ?? []);
  const unresolved = tracks.filter(needsSearch).length;

  const guard = async (fn: () => Promise<void>) => {
    if (!getClientId()) return setError('Configure o Client ID do Google em Ajustes antes de exportar.');
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo deu errado.');
    } finally {
      setBusy('');
    }
  };

  const onSearch = () =>
    guard(async () => {
      setBusy('Buscando vídeos…');
      await resolveTracks(tracks, (d, n) => setBusy(`Buscando vídeos… ${d}/${n}`));
    });

  const onExport = () =>
    guard(async () => {
      setBusy('Preparando…');
      setResult(undefined);
      const r = await runExport(playlist, { createNew, privacy }, setBusy);
      setResult(r);
      setForceNew(false);
      if (r.error) setError(r.error);
    });

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Exportar para o YouTube">
      <div className="sheet">
        <header className="sheet-head">
          <h2>Exportar “{playlist.name}”</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar" disabled={!!busy}>
            ×
          </button>
        </header>

        <div className="sheet-body">
          <div className="ex-options">
            {hasRemote ? (
              <div className="segmented">
                <button className={!forceNew ? 'on' : ''} onClick={() => setForceNew(false)}>
                  Atualizar a existente
                </button>
                <button className={forceNew ? 'on' : ''} onClick={() => setForceNew(true)}>
                  Criar nova
                </button>
              </div>
            ) : null}
            {createNew && (
              <label className="ex-privacy">
                Visibilidade
                <select value={privacy} onChange={(e) => setPrivacy(e.target.value as Privacy)}>
                  <option value="private">Privada</option>
                  <option value="unlisted">Não listada</option>
                  <option value="public">Pública</option>
                </select>
              </label>
            )}
          </div>

          <div className="ex-quota">
            <div>
              Custo estimado: <strong>{fmt(plan.cost)}</strong> unidades
              <span className="muted small">
                {' '}
                ({plan.toSearch} buscas × {COST.search}
                {plan.createNew && ` + criar ${COST.playlistInsert}`} + {plan.toAdd.length} músicas × {COST.itemInsert})
              </span>
            </div>
            <div className="muted small">
              Disponível hoje (estimativa): {fmt(remaining)} de {fmt(DAILY_QUOTA)}
            </div>
            {plan.cost > remaining && (
              <p className="warn small">
                Não cabe tudo hoje. O app envia o que der, salva o progresso e você continua amanhã.
              </p>
            )}
          </div>

          <ol className="rv-list">
            {tracks.map((t) => (
              <ReviewRow key={t.id} track={t} exported={exportedIds.has(t.id)} />
            ))}
          </ol>
          <p className="muted small">
            Toque numa música para trocar o vídeo, ver as opções ou colar um link. 🟢 confiável · 🟡 conferir · 🔴
            duvidoso
          </p>
        </div>

        <footer className="sheet-foot">
          {busy && <p className="muted small">{busy}</p>}
          {error && <p className="error small">{error}</p>}
          {result && !result.error && (
            <p className="ok small">
              {result.added} {result.added === 1 ? 'música enviada' : 'músicas enviadas'}
              {result.skipped > 0 && ` · ${result.skipped} sem vídeo`}.{' '}
              {result.ytPlaylistId && (
                <a href={`https://www.youtube.com/playlist?list=${result.ytPlaylistId}`} target="_blank" rel="noreferrer">
                  Abrir no YouTube
                </a>
              )}
            </p>
          )}
          <div className="sheet-actions">
            {unresolved > 0 && (
              <button className="chip" onClick={onSearch} disabled={!!busy}>
                Buscar vídeos ({fmt(unresolved * COST.search)})
              </button>
            )}
            <button className="primary" onClick={onExport} disabled={!!busy || plan.toAdd.length === 0}>
              {plan.toAdd.length === 0 ? 'Tudo enviado' : 'Exportar ▶'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
