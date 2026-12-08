import { useEffect, useState } from 'react';
import { DndContext, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Track } from '../data/db';
import type { MixMode } from '../data/mix';
import {
  createPlaylist,
  deletePlaylist,
  mixPlaylist,
  removeFromPlaylist,
  renamePlaylist,
  reorderPlaylist,
  setCurrentPlaylist,
  useAllPlaylists,
  useCurrentPlaylist,
} from '../data/playlist';
import { STYLE_BY_ID } from '../data/styles';
import { ExportFlow } from './ExportFlow';
import { MixGenerator } from './MixGenerator';

const MIXES: { mode: MixMode; label: string; title: string }[] = [
  { mode: 'shuffle', label: 'Aleatório', title: 'Embaralhar tudo' },
  { mode: 'styles', label: 'Intercalar estilos', title: 'Alternar entre os estilos da lista' },
  { mode: 'artists', label: 'Sem repetir artista', title: 'Evitar o mesmo artista em sequência' },
];

const BAR_COLORS = ['#c99a12', '#4f86c6', '#d0643c', '#5aa469', '#9b6fc4', '#c95b8a'];

function formatDuration(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}

/** Share of each primary style, largest first; small ones grouped as "Outros". */
function styleShares(tracks: Track[]) {
  const counts = new Map<string, number>();
  for (const t of tracks) {
    const label = STYLE_BY_ID.get(t.styles[0])?.label ?? 'Outros';
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const sorted = [...counts].sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 5);
  const rest = sorted.slice(5).reduce((n, [, c]) => n + c, 0);
  if (rest) top.push(['Outros', rest]);
  return top.map(([label, count]) => ({ label, pct: (count / tracks.length) * 100 }));
}

function SortableRow({ track, index }: { track: Track; index: number }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: track.id });
  return (
    <li
      ref={setNodeRef}
      className={`pl-row ${isDragging ? 'dragging' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <button className="handle" aria-label="Arrastar para reordenar" {...attributes} {...listeners}>
        ⋮⋮
      </button>
      <span className="pl-num muted">{index + 1}</span>
      <div className="track-main">
        <div className="track-title">{track.title}</div>
        <div className="track-meta muted">
          {track.artist}
          {track.styles[0] != null && ` · ${STYLE_BY_ID.get(track.styles[0])?.label ?? ''}`}
        </div>
      </div>
      {track.weight > 0 && <span className="fav-mark">{track.weight === 2 ? '♥♥' : '♥'}</span>}
      <button className="icon-btn" aria-label="Remover" title="Remover" onClick={() => removeFromPlaylist(track.id)}>
        ×
      </button>
    </li>
  );
}

export function PlaylistPanel() {
  const current = useCurrentPlaylist();
  const all = useAllPlaylists();
  const [name, setName] = useState('');
  const [exporting, setExporting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
  );

  useEffect(() => setName(current?.playlist.name ?? ''), [current?.playlist.id, current?.playlist.name]);

  if (!current) return null;
  const { playlist, tracks } = current;
  const total = tracks.reduce((s, t) => s + (t.duration ?? 0), 0);
  const shares = tracks.length ? styleShares(tracks) : [];

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = tracks.map((t) => t.id);
    reorderPlaylist(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };

  const onDelete = () => {
    if (confirm(`Excluir a playlist "${playlist.name}"? Isso não pode ser desfeito.`)) deletePlaylist(playlist.id);
  };

  return (
    <section className="playlist">
      <div className="pl-head">
        <input
          className="pl-name"
          value={name}
          aria-label="Nome da playlist"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name !== playlist.name && renamePlaylist(playlist.id, name)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <select
          className="pl-select"
          aria-label="Trocar playlist"
          value={playlist.id}
          onChange={(e) => (e.target.value === '__new' ? createPlaylist() : setCurrentPlaylist(e.target.value))}
        >
          {all?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.trackIds.length})
            </option>
          ))}
          <option value="__new">+ Nova playlist</option>
        </select>
      </div>

      <p className="muted pl-summary">
        {tracks.length} {tracks.length === 1 ? 'música' : 'músicas'}
        {total > 0 && ` · ${formatDuration(total)}`}
      </p>

      {shares.length > 0 && (
        <>
          <div className="share-bar">
            {shares.map((s, i) => (
              <span key={s.label} style={{ width: `${s.pct}%`, background: BAR_COLORS[i % BAR_COLORS.length] }} />
            ))}
          </div>
          <div className="share-legend">
            {shares.map((s, i) => (
              <span key={s.label}>
                <i style={{ background: BAR_COLORS[i % BAR_COLORS.length] }} />
                {s.label} {Math.round(s.pct)}%
              </span>
            ))}
          </div>
        </>
      )}

      <div className="chips">
        <button className="chip small gen" onClick={() => setGenerating(true)}>
          ✨ Gerar mix
        </button>
        {tracks.length > 1 &&
          MIXES.map((m) => (
            <button key={m.mode} className="chip small" title={m.title} onClick={() => mixPlaylist(m.mode)}>
              {m.label}
            </button>
          ))}
      </div>

      {tracks.length === 0 ? (
        <p className="muted center hint">Use o + na busca ou ✨ Gerar mix para adicionar músicas.</p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={tracks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
            <ul className="pl-list">
              {tracks.map((t, i) => (
                <SortableRow key={t.id} track={t} index={i} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      <div className="pl-footer">
        <button className="chip ghost small" onClick={onDelete}>
          Excluir playlist
        </button>
        <button className="primary" disabled={tracks.length === 0} onClick={() => setExporting(true)}>
          Exportar ▶
        </button>
      </div>
      {playlist.export?.status === 'partial' && (
        <p className="warn small">Exportação incompleta: abra Exportar para continuar.</p>
      )}
      {exporting && <ExportFlow onClose={() => setExporting(false)} />}
      {generating && <MixGenerator onClose={() => setGenerating(false)} />}
    </section>
  );
}
