# Configurar o Google Cloud (uma vez, ~10 min)

Objetivo: obter um **Client ID OAuth** para o app criar playlists na sua conta do YouTube. Gratuito.

1. Acesse https://console.cloud.google.com e crie um projeto (ex.: `Playlist Mixer`).
2. **APIs e serviços → Biblioteca** → procure **YouTube Data API v3** → **Ativar**.
3. **Google Auth Platform** (ou "Tela de permissão OAuth") → **Começar**:
   - Nome do app: `Playlist Mixer`; e-mail de suporte: o seu.
   - Público: **Externo**.
   - Em **Público-alvo → Usuários de teste**, adicione o seu Gmail.
   - Deixe o app em modo **Teste** (não precisa publicar nem pedir verificação).
4. **Clientes** (ou "Credenciais") → **Criar cliente** → tipo **Aplicativo da Web**:
   - **Origens JavaScript autorizadas**: `http://localhost:5173`
     (quando publicar o app, adicione também o endereço HTTPS, ex.: `https://seu-usuario.github.io`).
   - URIs de redirecionamento: deixe vazio.
5. Copie o **Client ID** (termina em `.apps.googleusercontent.com`). Não é segredo; o "Client secret" não é usado.
6. No app: **Ajustes → YouTube** → cole o Client ID → **Conectar conta Google**.
   - Vai aparecer "O Google não verificou este app": clique em **Avançado → Acessar Playlist Mixer**. É esperado para apps em modo Teste.

Alternativa ao passo 6: criar `.env.local` com `VITE_GOOGLE_CLIENT_ID=...` (não é versionado).

## Cota
- 10.000 unidades/dia por projeto, renova à meia-noite do Pacífico (~4h–5h em Brasília).
- Buscar vídeo = 100 · criar playlist = 50 · adicionar música = 50.
- O app só busca cada música uma vez (fica salvo) e retoma exportações interrompidas.

## Configuração atual (2026-12-07)
- Conta: Gmail pessoal · Projeto: `Playlist Mixer` (ID `vertical-realm-517101-q9`, sem organização)
- Tela de permissão: Externo, modo Teste, usuário de teste = Gmail pessoal
- Cliente OAuth "Playlist Mixer Web", origens `http://localhost:5173` e `https://atiliobraga7-crypto.github.io`; Client ID em `.env.local` e na variável `VITE_GOOGLE_CLIENT_ID` do repositório
