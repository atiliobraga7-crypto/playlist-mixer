import { db } from './db';

const APP_ID = 'playlist-mixer';
const VERSION = 1;
// apiCache and artists are rebuilt from Deezer on demand, so they stay out of the backup.
const TABLES = ['tracks', 'playlists', 'events', 'settings'] as const;

export async function exportBackup(): Promise<void> {
  const tables: Record<string, unknown[]> = {};
  for (const name of TABLES) tables[name] = await db.table(name).toArray();
  const data = { app: APP_ID, version: VERSION, exportedAt: new Date().toISOString(), tables };

  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mixer-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Replaces all personal data with the backup content. Throws if the file is not a valid backup. */
export async function importBackup(file: File): Promise<void> {
  let data: any;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('O arquivo não é um JSON válido.');
  }
  if (data?.app !== APP_ID || !data.tables) throw new Error('Este arquivo não é um backup do Mixer.');
  if (data.version > VERSION) throw new Error('Backup feito por uma versão mais nova do app.');

  await db.transaction('rw', TABLES.map((n) => db.table(n)), async () => {
    for (const name of TABLES) {
      const rows = data.tables[name];
      if (!Array.isArray(rows)) throw new Error(`Backup incompleto: falta "${name}".`);
      await db.table(name).clear();
      await db.table(name).bulkPut(rows);
    }
  });
}

export const clearApiCache = () => Promise.all([db.apiCache.clear(), db.artists.clear()]);

export async function dataCounts() {
  const [playlists, tracks, favorites, events, cache] = await Promise.all([
    db.playlists.count(),
    db.tracks.count(),
    db.tracks.where('weight').above(0).count(),
    db.events.count(),
    db.apiCache.count(),
  ]);
  return { playlists, tracks, favorites, events, cache };
}
