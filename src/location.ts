import { cfg } from './config';

// Weather location: the phone's own position when allowed, else config.location.
// Rounded to 2 decimals (~1 km): plenty for weather, and less precise if it leaks.
// Kept only in this phone's localStorage, never in config or git.

export interface Coords {
  latitude: number;
  longitude: number;
  source: 'device' | 'config';
  at: number | null;
  /** Why the device position isn't being used, if it isn't. */
  problem?: string;
}

const KEY = 'dash.location.v1';
const REFRESH_MS = 3 * 3600e3;
const MOVE_KM = 2; // re-fetch weather only after moving this far

let current: Coords | null = null;
let problem: string | undefined;
const listeners: (() => void)[] = [];

const round = (n: number) => Math.round(n * 100) / 100;

function fromConfig(): Coords {
  const l = cfg().location;
  return { latitude: l.latitude, longitude: l.longitude, source: 'config', at: null, problem };
}

export function coords(): Coords {
  return current ?? fromConfig();
}

function km(a: Coords, b: Coords): number {
  const rad = Math.PI / 180;
  const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad);
  const y = (b.latitude - a.latitude) * rad;
  return Math.sqrt(x * x + y * y) * 6371;
}

function locate(): void {
  if (!window.isSecureContext) {
    problem = 'location needs HTTPS';
    return;
  }
  if (!navigator.geolocation) {
    problem = 'no location on this device';
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      problem = undefined;
      const next: Coords = {
        latitude: round(pos.coords.latitude),
        longitude: round(pos.coords.longitude),
        source: 'device',
        at: Date.now(),
      };
      const before = coords();
      current = next;
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      if (before.source !== 'device' || km(before, next) >= MOVE_KM) listeners.forEach((fn) => fn());
    },
    (err) => {
      problem = err.code === err.PERMISSION_DENIED ? 'location blocked' : 'location unavailable';
      if (current) current = { ...current, problem };
      console.warn('geolocation', err.message);
    },
    { enableHighAccuracy: false, maximumAge: REFRESH_MS, timeout: 30000 },
  );
}

/** `moved` runs when the weather location changes enough to re-fetch. */
export function startLocation(moved: () => void): void {
  if (!cfg().location.useDevice) return;
  listeners.push(moved);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '') as Coords;
    if (typeof saved.latitude === 'number' && typeof saved.longitude === 'number') current = saved;
  } catch {
    /* none yet */
  }
  locate();
  setInterval(locate, REFRESH_MS);
}

/** Short label for status lines. */
export function locationLabel(): string {
  const c = coords();
  if (c.source === 'device') return c.problem ? `last phone location · ${c.problem}` : 'phone location';
  return problem ? `${cfg().location.name} · ${problem}` : cfg().location.name;
}
