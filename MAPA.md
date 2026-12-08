# MAPA — Playlist Mixer (PWA)

Stack: Vite + React + TypeScript, Dexie (IndexedDB), vite-plugin-pwa. Sem backend.

| Caminho | Papel |
|---|---|
| `src/api/deezer.ts` | Cliente Deezer (API pública, sem chave, via JSONP): fila com prioridade (alta = busca, baixa = gêneros por linha), ≤50 req/5 s, cache 30 dias em `apiCache`, gênero do artista em `artists` |
| `src/api/search.ts` | Combina filtros (texto, artista, estilo, parecidos) → lista de músicas |
| `src/data/db.ts` | Schema Dexie (tracks, artists, playlists, events, apiCache, settings) e `trackId()` |
| `src/data/styles.ts` | Gêneros do Deezer (id → rótulo) usados como estilos |
| `src/screens/Search.tsx` | Tela Buscar: input com debounce, chips de filtro, faixa "Parecidos" |
| `src/components/TrackRow.tsx` | Linha de música; carrega o gênero do álbum sob demanda |
| `src/App.tsx` | Shell: abas (mobile) / 2 colunas (desktop ≥900px) |

Estilo = gênero do álbum (Deezer); estilo do artista = gênero do álbum da sua música mais popular.
Dev: `npm run dev` · Build: `npm run build`
