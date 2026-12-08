import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getClientId, getAccessToken, isSignedIn, setClientId, signOut } from '../api/google';
import { DAILY_QUOTA, quotaUsedToday } from '../api/youtube';
import { clearApiCache, dataCounts, exportBackup, importBackup } from '../data/backup';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function Settings() {
  const counts = useLiveQuery(dataCounts);
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [clientId, setClientIdInput] = useState(getClientId);
  const [signedIn, setSignedIn] = useState(isSignedIn);
  const used = useLiveQuery(quotaUsedToday) ?? 0;

  const connect = async () => {
    setClientId(clientId);
    try {
      await getAccessToken();
      setSignedIn(true);
      setMsg({ ok: true, text: 'Conta Google conectada.' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Falha no login.' });
    }
  };

  const onImport = async (file?: File) => {
    if (!file) return;
    if (!confirm('Restaurar este backup? Playlists, favoritos e ranking atuais serão substituídos.')) return;
    try {
      await importBackup(file);
      setMsg({ ok: true, text: 'Backup restaurado.' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Falha ao restaurar.' });
    }
  };

  return (
    <section className="settings">
      <h2>Seus dados</h2>
      <p className="muted">
        Tudo fica salvo só neste aparelho
        {counts && (
          <>
            : {plural(counts.playlists, 'playlist', 'playlists')}, {plural(counts.tracks, 'música', 'músicas')},{' '}
            {plural(counts.favorites, 'favorita', 'favoritas')}, {plural(counts.events, 'ação', 'ações')} no ranking
          </>
        )}
        .
      </p>
      <div className="settings-actions">
        <button className="primary" onClick={() => exportBackup()}>
          Baixar backup
        </button>
        <button className="chip" onClick={() => fileRef.current?.click()}>
          Restaurar backup
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            onImport(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      <p className="muted small">Use o backup para levar seus dados do computador para o celular (ou vice-versa).</p>
      {msg && <p className={msg.ok ? 'ok' : 'error'}>{msg.text}</p>}

      <h2>Cache</h2>
      <p className="muted">
        Resultados do Deezer ficam guardados por 30 dias para a busca ser rápida
        {counts && ` (${counts.cache} itens)`}.
      </p>
      <button className="chip" onClick={() => clearApiCache().then(() => setMsg({ ok: true, text: 'Cache limpo.' }))}>
        Limpar cache
      </button>

      <h2>YouTube</h2>
      <p className="muted">
        Cota usada hoje (estimativa): {used.toLocaleString('pt-BR')} de {DAILY_QUOTA.toLocaleString('pt-BR')} unidades.
      </p>
      <label className="muted small" htmlFor="client-id">
        Client ID do Google (OAuth)
      </label>
      <div className="settings-actions">
        <input
          id="client-id"
          className="search-input"
          placeholder="xxxxxxxx.apps.googleusercontent.com"
          value={clientId}
          onChange={(e) => setClientIdInput(e.target.value)}
        />
      </div>
      <div className="settings-actions">
        {signedIn ? (
          <button className="chip" onClick={() => signOut().then(() => setSignedIn(false))}>
            Desconectar conta Google
          </button>
        ) : (
          <button className="primary" onClick={connect} disabled={!clientId.trim()}>
            Conectar conta Google
          </button>
        )}
      </div>
    </section>
  );
}
