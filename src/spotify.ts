import { cfg } from './config';

// Spotify Web API, Authorization Code with PKCE (no client secret; the Client ID isn't secret).
// Tokens are kept only in this phone's localStorage.
// Docs checked 2026-11-29:
//  - dev-mode apps need the app OWNER to have Premium, max 5 allow-listed users
//  - redirect URI must be HTTPS (or http://127.0.0.1), exactly as registered
//  - refresh tokens last 6 months from authorisation; refreshing doesn't extend them

const AUTH = 'https://accounts.spotify.com/authorize';
const TOKEN = 'https://accounts.spotify.com/api/token';
const API = 'https://api.spotify.com/v1';
const SCOPES = 'user-read-playback-state user-modify-playback-state';

const K_TOKENS = 'dash.spotify.tokens.v1';
const K_CLIENT = 'dash.spotify.client.v1';
const K_PENDING = 'dash.spotify.pending.v1';

interface Tokens { access: string; refresh: string; expiresAt: number; connectedAt: number }

export class NeedsConnect extends Error {
  constructor(msg = 'not connected') {
    super(msg);
  }
}

export const redirectUri = () => location.origin + location.pathname;

export function clientId(): string {
  try {
    return localStorage.getItem(K_CLIENT) || cfg().spotify.clientId || '';
  } catch {
    return cfg().spotify.clientId || '';
  }
}

function tokens(): Tokens | null {
  try {
    const t = JSON.parse(localStorage.getItem(K_TOKENS) ?? 'null') as Tokens | null;
    return t?.access && t.refresh ? t : null;
  } catch {
    return null;
  }
}
const saveTokens = (t: Tokens) => localStorage.setItem(K_TOKENS, JSON.stringify(t));
export const isConnected = () => !!tokens();
export const connectedAt = () => tokens()?.connectedAt ?? null;

export function disconnect(): void {
  localStorage.removeItem(K_TOKENS);
}

// ---- PKCE ----

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function randomString(len: number): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const v = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(v, (x) => chars[x % chars.length]).join('');
}

/** base64url(SHA-256(verifier)), no padding (RFC 7636 S256). */
export async function pkceChallenge(verifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

/** Send the browser to Spotify's login/consent page. */
export async function connect(id: string): Promise<void> {
  if (!window.isSecureContext) throw new Error('needs HTTPS');
  id = id.trim();
  if (!/^[0-9a-f]{32}$/i.test(id)) throw new Error('Client ID should be 32 letters/numbers from your Spotify app');
  localStorage.setItem(K_CLIENT, id);
  const verifier = randomString(64);
  const state = randomString(16);
  const challenge = await pkceChallenge(verifier);
  localStorage.setItem(K_PENDING, JSON.stringify({ verifier, state }));
  const p = new URLSearchParams({
    response_type: 'code',
    client_id: id,
    scope: SCOPES,
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
  });
  location.assign(`${AUTH}?${p}`);
}

/**
 * Call once on startup. If we've just come back from Spotify, swap the code for tokens
 * and tidy the URL. Returns an error message to show, if any.
 */
export async function handleRedirect(): Promise<string | null> {
  const q = new URLSearchParams(location.search);
  const code = q.get('code');
  const err = q.get('error');
  const state = q.get('state');
  if (!code && !err) return null;
  history.replaceState(null, '', location.pathname); // drop ?code= from the address
  let pending: { verifier: string; state: string } | null = null;
  try {
    pending = JSON.parse(localStorage.getItem(K_PENDING) ?? 'null');
  } catch {
    /* ignore */
  }
  localStorage.removeItem(K_PENDING);
  if (err) return err === 'access_denied' ? 'Spotify access was declined' : `Spotify: ${err}`;
  if (!pending || state !== pending.state) return 'Spotify login didn’t match; try Connect again';
  try {
    const t = await tokenRequest({
      grant_type: 'authorization_code',
      code: code!,
      redirect_uri: redirectUri(),
      client_id: clientId(),
      code_verifier: pending.verifier,
    });
    saveTokens({ ...t, refresh: t.refresh!, connectedAt: Date.now() });
    return null;
  } catch (e) {
    return `Spotify login failed: ${e instanceof Error ? e.message : e}`;
  }
}

async function tokenRequest(body: Record<string, string>): Promise<{ access: string; refresh?: string; expiresAt: number }> {
  const res = await fetch(TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (j.error === 'invalid_grant') throw new NeedsConnect('login expired');
    throw new Error(j.error_description || j.error || `HTTP ${res.status}`);
  }
  return { access: j.access_token, refresh: j.refresh_token, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000 };
}

let refreshing: Promise<string> | null = null;

async function accessToken(force = false): Promise<string> {
  const t = tokens();
  if (!t) throw new NeedsConnect();
  if (!force && t.expiresAt - 60000 > Date.now()) return t.access;
  refreshing ??= (async () => {
    try {
      const n = await tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: clientId() });
      // A new refresh token isn't always returned: keep the old one then.
      saveTokens({ ...t, access: n.access, expiresAt: n.expiresAt, refresh: n.refresh ?? t.refresh });
      return n.access;
    } catch (e) {
      if (e instanceof NeedsConnect) disconnect();
      throw e;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Authorised API call; refreshes the token and retries once on 401. */
async function api(method: string, path: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(API + path, { method, headers: { Authorization: `Bearer ${await accessToken(attempt > 0)}` } });
    if (res.status === 401 && attempt === 0) continue;
    return res;
  }
}

async function failText(res: Response): Promise<string> {
  const j = await res.json().catch(() => ({}));
  const msg: string = j?.error?.message ?? '';
  if (res.status === 403) return /premium/i.test(msg) ? 'needs Spotify Premium' : 'not allowed: is your account on the app’s user list?';
  if (res.status === 429) return 'Spotify rate limit; slowing down';
  if (res.status === 404) return 'no active device: start playing on a phone or speaker';
  return msg || `HTTP ${res.status}`;
}

// ---- player ----

export interface Playback {
  playing: boolean;
  title: string;
  artist: string;
  art: string | null;
  progressMs: number;
  durationMs: number;
  device: string;
  at: number;
}

/** Current playback, or null when nothing is active (204). */
export async function playback(): Promise<Playback | null> {
  const res = await api('GET', '/me/player?additional_types=episode');
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(await failText(res));
  const j = await res.json();
  const it = j.item;
  const imgs: { url: string; width: number }[] = it?.album?.images ?? it?.images ?? it?.show?.images ?? [];
  const smallest = [...imgs].sort((a, b) => (a.width ?? 0) - (b.width ?? 0))[0];
  return {
    playing: !!j.is_playing,
    title: it?.name ?? (j.currently_playing_type === 'ad' ? 'Advert' : 'Playing'),
    artist: it?.artists?.map((a: { name: string }) => a.name).join(', ') ?? it?.show?.name ?? '',
    art: smallest?.url ?? null,
    progressMs: j.progress_ms ?? 0,
    durationMs: it?.duration_ms ?? 0,
    device: j.device?.name ?? '',
    at: Date.now(),
  };
}

export async function control(action: 'play' | 'pause' | 'next' | 'previous'): Promise<void> {
  const res = await api(action === 'play' || action === 'pause' ? 'PUT' : 'POST', `/me/player/${action}`);
  if (!res.ok) throw new Error(await failText(res));
}
