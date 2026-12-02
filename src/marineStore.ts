import { cfg } from './config';
import { createFetcher } from './fetcher';

// Open-Meteo Marine API (no key). Model grid is ~8 km near NZ, so a sheltered bay
// reports the nearby open-water cell: treat waves as a rough guide only.

export interface Marine {
  hourly: {
    time: number[];
    wave_height: (number | null)[];
    sea_surface_temperature: (number | null)[];
  };
}

const store = createFetcher<Marine>({
  cacheKey: 'dash.marine.v1',
  refreshMinutes: () => 60,
  check: (d) => {
    if (!d.hourly?.time?.length) throw new Error('bad response');
  },
  url: () => {
    const s = cfg().activities.swimSpot;
    const p = new URLSearchParams({
      latitude: String(s.latitude),
      longitude: String(s.longitude),
      hourly: 'wave_height,sea_surface_temperature',
      timezone: cfg().location.timezone,
      timeformat: 'unixtime',
      forecast_days: '3',
    });
    return `https://marine-api.open-meteo.com/v1/marine?${p}`;
  },
});

export const marine = () => store.get();

export function startMarine(changed: () => void): void {
  store.subscribe(changed);
  store.start();
}

/** Sea values for the hour starting at `t` (epoch seconds), or null. */
export function seaAt(m: Marine | null, t: number): { wave: number | null; sst: number | null } | null {
  if (!m) return null;
  const k = m.hourly.time.indexOf(t);
  if (k < 0) return null;
  return { wave: m.hourly.wave_height[k], sst: m.hourly.sea_surface_temperature[k] };
}
