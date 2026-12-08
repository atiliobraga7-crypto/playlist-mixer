# MAPA — Playlist Mixer (PWA)

Stack: Vite + React + TypeScript, Dexie (IndexedDB), vite-plugin-pwa. Sem backend.

| Caminho | Papel |
|---|---|
| `src/api/deezer.ts` | Cliente Deezer (API pública, sem chave, via JSONP): fila com prioridade (alta = busca, baixa = gêneros por linha), ≤50 req/5 s, cache 30 dias em `apiCache`, gênero do artista em `artists` |
| `src/api/search.ts` | Combina filtros (texto, artista, estilo, parecidos) → lista de músicas |
| `src/data/db.ts` | Schema Dexie (tracks, artists, playlists, events, apiCache, settings) e `trackId()` |
| `src/data/styles.ts` | Gêneros do Deezer (id → rótulo) usados como estilos |
| `src/data/playlist.ts` | Playlist atual (em `settings`), adicionar/remover, favoritos (♡→♥→♥♥), reordenar, misturar; registra `events` (add/fav/fav2) |
| `src/data/mix.ts` | Mistura: aleatório, intercalar estilos (rodízio pelo estilo principal), sem repetir artista |
| `src/screens/PlaylistPanel.tsx` | Painel da playlist: nome, troca/nova/excluir, barra de estilos, arrastar (dnd-kit), botões de mistura |
| `src/data/ranking.ts` | Ranking calculado dos `events` por período; pesos: adicionar 1 · exportar 2 · ♥ 3 · ♥♥ 5; estilo = estilo principal |
| `src/data/backup.ts` | Backup/restauração JSON (tracks, playlists, events, settings; cache fora) e limpar cache |
| `src/screens/Ranking.tsx` | Abas Músicas/Artistas/Estilos, período; clique abre a Busca filtrada |
| `src/screens/Settings.tsx` | Ajustes: contagens, backup, restaurar, limpar cache |
| `src/api/google.ts` | Login Google no navegador (Google Identity Services, token em memória ~1 h); Client ID via `VITE_GOOGLE_CLIENT_ID` ou Ajustes |
| `src/api/youtube.ts` | YouTube Data API v3: busca de vídeo, criar playlist, adicionar item; estimativa local de cota (dia do Pacífico) |
| `src/data/exporter.ts` | Pontuação de candidatos (canal "Artista - Topic", título, penaliza ao vivo/cover…), busca 1× por música (`Track.yt`), exportação retomável (`Playlist.export.exportedTrackIds`) |
| `src/screens/ExportFlow.tsx` | Folha de exportação: nova/atualizar, visibilidade, custo × cota, revisão (selos, trocar vídeo, colar link), progresso |
| `src/data/mixGenerator.ts` | Gerador de mix: até 3 sementes (artista/estilo) com peso → cotas; artista = top + parecidos, estilo = chart do gênero; ≤4 por artista; intercala sementes |
| `src/screens/MixGenerator.tsx` | Folha do gerador: busca de artista/estilo, atalhos do ranking, pesos, tamanho 20/30/50, adicionar/substituir |
| `src/data/taste.ts` | Preferências em `settings` (hook `useSetting`), buscas recentes, músicas que já tem, pulos do modo cartões, perfil de gosto (estilos/artistas do ranking) |
| `src/data/discover.ts` | Descoberta: prateleiras por nível Familiar/Meio/Novo (estilo atual, parecidos 1 ou 2 passos, estilos nunca usados), Surpreenda-me, lote do modo cartões, Ponte entre estilos (artistas parecidos cruzando os dois charts) |
| `src/screens/Discover.tsx` | Tela inicial da Busca vazia: controle Familiar↔Novo, prateleiras com cartões, atalhos |
| `src/screens/CardMode.tsx` | Descobrir uma a uma: ✓/✗/♥, arrastar, setas do teclado; pulos tiram música/artista das sugestões |
| `src/screens/Bridge.tsx` | Ponte entre dois estilos |
| `src/screens/Search.tsx` | Tela Buscar: input com debounce, chips de filtro, faixa "Parecidos"; aceita `intent` externo (clique no ranking); lembra a última busca, mostra recentes e "só novidades"; vazia mostra a Descoberta |
| `src/components/TrackRow.tsx` | Linha de música; carrega o gênero do álbum sob demanda |
| `src/App.tsx` | Shell: abas (mobile) / 2 colunas (desktop ≥900px) |

Estilo = gênero do álbum (Deezer); estilo do artista = gênero do álbum da sua música mais popular.
Configuração do Google: ver GOOGLE-CLOUD.md
Publicado: https://atiliobraga7-crypto.github.io/playlist-mixer/ (GitHub Pages; deploy a cada push em `master` via `.github/workflows/deploy.yml`; Client ID na variável `VITE_GOOGLE_CLIENT_ID` do repositório)
Dev: `npm run dev` · Build: `npm run build`
