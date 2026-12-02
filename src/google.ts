import { createFetcher } from './fetcher';

// Two separate Apps Script web apps (see apps-script/README.md):
//   private  — calendar + email headers, read-only, key known only to this phone
//   shopping — the shared list, its own key, no access to calendar or email
// URLs and keys are entered on the phone and kept only in its localStorage:
// never in config (served publicly) or the code.

export interface Connection { privateUrl: string; privateKey: string; shopUrl: string; shopKey: string }

const KEY = 'dash.connect.v1';
const empty: Connection = { privateUrl: '', privateKey: '', shopUrl: '', shopKey: '' };

export function connection(): Connection {
  try {
    return { ...empty, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Connection>) };
  } catch {
    return empty;
  }
}

export function saveConnection(c: Connection): void {
  const before = connection();
  localStorage.setItem(KEY, JSON.stringify(c));
  if (c.privateUrl !== before.privateUrl || c.privateKey !== before.privateKey) {
    privateStore.clear();
    if (c.privateUrl) void privateStore.refresh();
  }
  if (c.shopUrl !== before.shopUrl || c.shopKey !== before.shopKey) {
    shopStore.clear();
    if (c.shopUrl) void shopStore.refresh();
  }
}

const SCRIPT_URL = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
export const validScriptUrl = (u: string) => SCRIPT_URL.test(u.trim());

export class NotSetUp extends Error {
  constructor() {
    super('not set up');
  }
}

/**
 * POST JSON as text/plain: a "simple" request, so the browser sends no CORS preflight
 * (Apps Script can't answer one). The key goes in the body, never the URL.
 */
async function post<T>(url: string, key: string, body: object, signal?: AbortSignal): Promise<T> {
  if (!url || !key) throw new NotSetUp();
  const res = await fetch(url, { method: 'POST', body: JSON.stringify({ ...body, key }), redirect: 'follow', signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let out: { ok: boolean; error?: string } & T;
  try {
    out = await res.json();
  } catch {
    throw new Error('not JSON: check the deployment is "Anyone"');
  }
  if (!out.ok) throw new Error(out.error ?? 'failed');
  return out;
}

// ---- calendar + email ----

export interface CalEvent { title: string; allDay: boolean; start: number | string; end: number | string }
export interface EmailItem { from: string; subject: string; at: number }
export interface PrivateData {
  calendar: CalEvent[];
  email: { unread: number; important: boolean; items: EmailItem[] };
}

export const privateStore = createFetcher<PrivateData>({
  cacheKey: 'dash.private.v1',
  refreshMinutes: () => 5,
  check: (d) => {
    if (!Array.isArray(d.calendar) || !d.email) throw new Error('bad response');
  },
  load: (signal) => {
    const c = connection();
    return post<PrivateData>(c.privateUrl, c.privateKey, { action: 'dash' }, signal);
  },
});

// ---- shopping ----

export interface ShopItem { id: string; item: string; done: boolean; added: number | null }

export const shopStore = createFetcher<ShopItem[]>({
  cacheKey: 'dash.shop.v1',
  refreshMinutes: () => 1,
  check: (d) => {
    if (!Array.isArray(d)) throw new Error('bad response');
  },
  load: async (signal) => {
    const c = connection();
    return (await post<{ items: ShopItem[] }>(c.shopUrl, c.shopKey, { action: 'list' }, signal)).items;
  },
});

/** Send an edit; the reply is the whole updated list. */
export async function shopAction(body: { action: 'add'; item: string } | { action: 'tick'; id: string; done: boolean } | { action: 'clear' }): Promise<void> {
  const c = connection();
  const res = await post<{ items: ShopItem[] }>(c.shopUrl, c.shopKey, body);
  shopStore.set(res.items);
}
