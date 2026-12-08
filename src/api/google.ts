// Google sign-in for the browser (Google Identity Services, token model): no backend needed.
// The access token lives only in memory and lasts ~1 h; a new one is requested when needed.

const GIS_SRC = 'https://accounts.google.com/gsi/client';
const SCOPE = 'https://www.googleapis.com/auth/youtube';
const CLIENT_ID_KEY = 'googleClientId';

let token: { value: string; expiresAt: number } | undefined;
let gisLoading: Promise<void> | undefined;

export function getClientId(): string {
  return import.meta.env.VITE_GOOGLE_CLIENT_ID || localStorage.getItem(CLIENT_ID_KEY) || '';
}

export function setClientId(id: string) {
  localStorage.setItem(CLIENT_ID_KEY, id.trim());
  token = undefined;
}

export const isSignedIn = () => !!token && token.expiresAt > Date.now();

function loadGis(): Promise<void> {
  gisLoading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GIS_SRC;
    s.onload = () => resolve();
    s.onerror = () => {
      gisLoading = undefined;
      reject(new Error('Não foi possível carregar o login do Google.'));
    };
    document.head.appendChild(s);
  });
  return gisLoading;
}

/** Returns a valid access token, opening the Google consent popup if needed. */
export async function getAccessToken(): Promise<string> {
  if (token && token.expiresAt > Date.now() + 60_000) return token.value;
  const clientId = getClientId();
  if (!clientId) throw new Error('Configure o Client ID do Google em Ajustes.');
  await loadGis();
  const google = (window as any).google;
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (res: any) => {
        if (res.error) return reject(new Error(`Login do Google recusado (${res.error}).`));
        token = { value: res.access_token, expiresAt: Date.now() + Number(res.expires_in) * 1000 };
        resolve(token.value);
      },
      error_callback: (err: any) =>
        reject(new Error(err?.type === 'popup_closed' ? 'Login cancelado.' : 'Falha no login do Google.')),
    });
    client.requestAccessToken({ prompt: '' });
  });
}

export async function signOut() {
  const google = (window as any).google;
  if (token && google?.accounts?.oauth2) google.accounts.oauth2.revoke(token.value, () => {});
  token = undefined;
}

/** Drops a token the API rejected so the next call asks for a fresh one. */
export function invalidateToken() {
  token = undefined;
}
