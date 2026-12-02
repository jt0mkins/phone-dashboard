export interface DashEvent {
  name: string;
  /** Local calendar date, YYYY-MM-DD. Shown until the end of that day. */
  date: string;
}

export interface Config {
  /** Fallback location. With useDevice, weather follows the phone's own position. */
  location: { name: string; latitude: number; longitude: number; timezone: string; useDevice: boolean };
  clock24h: boolean;
  night: {
    start: string; // "HH:MM"
    end: string;
    peekSeconds: number;
    /** Real backlight level (0-255) via Fully Kiosk's JS interface, if enabled. */
    brightness?: { day: number; night: number };
  };
  weather: {
    refreshMinutes: number;
    lookaheadHours: number;
    rainProbability: number; // % at or above which rain is flagged
    rainMm: number; // mm/h at or above which rain is flagged
    gustKmh: number; // gusts at or above which wind is flagged
  };
  events: DashEvent[];
  returnToMainSeconds: number;
  wear: {
    /** Hours ahead to dress for. */
    hours: number;
    /** First layer whose `belowFeels` is above the coldest "feels like" temperature wins. */
    layers: { belowFeels: number; item: string }[];
    shortsAboveFeels: number;
    /** Gusts at or above this make an umbrella pointless. */
    umbrellaMaxGustKmh: number;
    sunglassesUv: number;
  };
  activities: {
    /** Shortest good window worth reporting, in hours. */
    minHours: number;
    swimSpot: { name: string; latitude: number; longitude: number };
    ride: Thresholds;
    run: Thresholds;
    swim: Thresholds;
  };
  pomodoro: {
    focusMin: number;
    shortBreakMin: number;
    longBreakMin: number;
    longEvery: number;
    autoStart: boolean;
    sound: boolean;
  };
  todo: { maxItems: number };
  reminders: { showDays: number };
  birthdays: { showDays: number; leadDays: number };
  /** Cafe of the week: rotates every Monday through this list. */
  cafes: { name: string; area?: string; note?: string }[];
  /** Client ID of your Spotify app (not a secret; can also be entered on the phone). */
  spotify: { clientId: string };
  quakes: { radiusKm: number; days: number };
  /** Kp needed to see aurora from your location. Defaults suit Canterbury; lower them further south. */
  aurora: { cameraKp: number; eyeKp: number; maxCloud: number };
}

/** Any threshold left out is not checked. */
export interface Thresholds {
  minFeelsC?: number;
  maxFeelsC?: number;
  maxRainProb?: number;
  maxRainMm?: number;
  maxWindKmh?: number;
  maxGustKmh?: number;
  minWaterC?: number;
  maxWaveM?: number;
}

const defaults: Config = {
  location: { name: 'Christchurch', latitude: -43.5321, longitude: 172.6362, timezone: 'Pacific/Auckland', useDevice: true },
  clock24h: true,
  night: { start: '22:00', end: '06:30', peekSeconds: 30 },
  weather: { refreshMinutes: 15, lookaheadHours: 12, rainProbability: 50, rainMm: 0.5, gustKmh: 60 },
  events: [],
  returnToMainSeconds: 60,
  wear: {
    hours: 10,
    layers: [
      { belowFeels: 7, item: 'Warm coat' },
      { belowFeels: 12, item: 'Jacket' },
      { belowFeels: 16, item: 'Jumper' },
      { belowFeels: 99, item: 'T-shirt' },
    ],
    shortsAboveFeels: 20,
    umbrellaMaxGustKmh: 40,
    sunglassesUv: 6,
  },
  activities: {
    minHours: 1,
    swimSpot: { name: 'Oriental Bay', latitude: -41.2905, longitude: 174.793 },
    ride: { minFeelsC: 4, maxFeelsC: 30, maxRainProb: 40, maxWindKmh: 35, maxGustKmh: 50 },
    run: { minFeelsC: 0, maxFeelsC: 25, maxRainProb: 60, maxGustKmh: 70 },
    swim: { minFeelsC: 14, maxRainProb: 50, maxGustKmh: 40, minWaterC: 15, maxWaveM: 1.0 },
  },
  pomodoro: { focusMin: 25, shortBreakMin: 5, longBreakMin: 15, longEvery: 4, autoStart: true, sound: true },
  todo: { maxItems: 3 },
  reminders: { showDays: 14 },
  birthdays: { showDays: 60, leadDays: 1 },
  cafes: [],
  spotify: { clientId: '' },
  quakes: { radiusKm: 300, days: 7 },
  aurora: { cameraKp: 5, eyeKp: 6.5, maxCloud: 70 },
};

let current: Config = defaults;
export const cfg = (): Config => current;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function merge<T>(base: T, over: unknown): T {
  if (!isObj(base) || !isObj(over)) return (over === undefined ? base : over) as T;
  const out: Obj = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = k in out ? merge(out[k], v) : v;
  return out as T;
}

/** Loads config.json, falling back to config.example.json, then built-in defaults. */
export async function loadConfig(): Promise<void> {
  for (const file of ['config.json', 'config.example.json']) {
    try {
      const res = await fetch(file, { cache: 'no-store' });
      if (!res.ok) continue;
      const raw = await res.json(); // throws on the dev server's HTML fallback
      current = merge(defaults, raw);
      // Thresholds replace the defaults whole, so leaving one out really switches it off.
      for (const k of ['ride', 'run', 'swim'] as const) {
        const t = raw?.activities?.[k];
        if (isObj(t)) current.activities[k] = t as Thresholds;
      }
      return;
    } catch {
      /* try next */
    }
  }
  console.warn('No config file found; using built-in defaults');
}
