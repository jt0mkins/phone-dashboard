import { cfg } from './config';
import { createFetcher, type FetchState } from './fetcher';
import { coords } from './location';

// One Open-Meteo request feeds the weather, sun, UV, wear and activity widgets.
// timeformat=unixtime: Open-Meteo's ISO strings use one fixed UTC offset for the whole
// response and ignore DST changes; epoch seconds are converted locally instead.

export interface Forecast {
  current: {
    time: number;
    temperature_2m: number;
    apparent_temperature: number;
    weather_code: number;
    wind_speed_10m: number;
    wind_gusts_10m: number;
    wind_direction_10m: number;
    precipitation: number;
    is_day: number;
  };
  hourly: {
    time: number[]; // start of hour; precipitation/uv are preceding-hour values
    temperature_2m: number[];
    apparent_temperature: number[];
    precipitation_probability: (number | null)[];
    precipitation: (number | null)[];
    weather_code: number[];
    uv_index: (number | null)[];
    wind_speed_10m: (number | null)[];
    wind_gusts_10m: (number | null)[];
    is_day: number[];
    cloud_cover: (number | null)[];
  };
  daily: {
    time: number[];
    sunrise: number[];
    sunset: number[];
    uv_index_max: (number | null)[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
  };
}

export type WeatherState = FetchState<Forecast>;

const store = createFetcher<Forecast>({
  cacheKey: 'dash.weather.v3',
  refreshMinutes: () => cfg().weather.refreshMinutes,
  check: (d) => {
    if (!d.current || !d.hourly?.time?.length || !d.daily?.time?.length) throw new Error('bad response');
  },
  url: () => {
    const c = cfg();
    const at = coords();
    const p = new URLSearchParams({
      latitude: String(at.latitude),
      longitude: String(at.longitude),
      current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,is_day',
      hourly: 'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,uv_index,wind_speed_10m,wind_gusts_10m,is_day,cloud_cover',
      daily: 'sunrise,sunset,uv_index_max,temperature_2m_max,temperature_2m_min',
      timezone: c.location.timezone,
      timeformat: 'unixtime',
      wind_speed_unit: 'kmh',
      forecast_days: '3',
    });
    return `https://api.open-meteo.com/v1/forecast?${p}`;
  },
});

export const weather = () => store.get();
export const refreshWeather = () => void store.refresh();

export function startWeather(changed: () => void): void {
  store.subscribe(changed);
  store.start();
}

// ---- helpers shared by widgets ----

/** Index of the hourly slot containing `now` (last slot starting at or before it). */
export function hourIndex(f: Forecast, now = Date.now() / 1000): number {
  const t = f.hourly.time;
  let i = -1;
  for (let k = 0; k < t.length && t[k] <= now; k++) i = k;
  if (i < 0 || now - t[i] > 3600) throw new Error('forecast out of range');
  return i;
}

/** Index into daily arrays for the local date of `when`, or -1. */
export function dayIndex(f: Forecast, dayNum: number, toDayNum: (d: Date) => number): number {
  return f.daily.time.findIndex((t) => toDayNum(new Date(t * 1000)) === dayNum);
}
