import { cfg } from '../config';
import { locationLabel } from '../location';
import { sprite, weatherSprite } from '../pixel';
import { announce } from '../events';
import { makeCard, guard } from '../card';
import { dayNumber, hourLabel } from '../time';
import { weather, hourIndex, dayIndex, type Forecast } from '../weatherStore';

const WMO: Record<number, string> = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast',
  45: 'Fog', 48: 'Freezing fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
  71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains',
  80: 'Light showers', 81: 'Showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Snow showers',
  95: 'Thunderstorm', 96: 'Thunder & hail', 99: 'Thunder & hail',
};
const isWetCode = (c: number) => c >= 51;

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const compass = (deg: number) => COMPASS[Math.round(deg / 45) % 8];

const r = (n: number | null | undefined) => Math.round(n ?? 0);

interface Alert { text: string; cls: 'rain' | 'warn' | 'calm' }

/** Rain and wind flags over the look-ahead window. Exported for testing. */
export function alerts(f: Forecast, i: number): Alert[] {
  const w = cfg().weather;
  const h = f.hourly;
  const end = Math.min(h.time.length, i + 1 + w.lookaheadHours);
  const wetAt = (k: number) => (h.precipitation_probability[k] ?? 0) >= w.rainProbability || (h.precipitation[k] ?? 0) >= w.rainMm;
  const at = (k: number) => hourLabel(new Date(h.time[k] * 1000));
  const out: Alert[] = [];

  const rainingNow = f.current.precipitation > 0 || isWetCode(f.current.weather_code);
  if (rainingNow) {
    let k = i + 1;
    while (k < end && wetAt(k)) k++;
    out.push({ text: k < end ? `Raining · easing by ${at(k)}` : 'Raining', cls: 'rain' });
  } else {
    for (let k = i + 1; k < end; k++) {
      if (wetAt(k)) {
        if (k === i + 1) announce(`rain-${h.time[k]}`, `Rain by ${at(k)}`);
        out.push({ text: `Rain likely from ${at(k)} · ${r(h.precipitation_probability[k])}%`, cls: 'rain' });
        break;
      }
    }
  }

  let gk = -1;
  for (let k = i; k < end; k++) if ((h.wind_gusts_10m[k] ?? 0) > (h.wind_gusts_10m[gk] ?? -1)) gk = k;
  const peak = Math.max(f.current.wind_gusts_10m, h.wind_gusts_10m[gk] ?? 0);
  if (peak >= w.gustKmh) {
    const when = f.current.wind_gusts_10m >= (h.wind_gusts_10m[gk] ?? 0) ? 'now' : `at ${at(gk)}`;
    out.push({ text: `Gusts to ${r(peak)} km/h ${when}`, cls: 'warn' });
  }

  if (!out.length) out.push({ text: `Dry next ${w.lookaheadHours} h`, cls: 'calm' });
  return out;
}

export function mountWeather(el: HTMLElement): () => void {
  const card = makeCard(el);
  el.classList.add('weather');

  return () =>
    guard(card, () => {
      const s = weather();
      card.status(s.fetchedAt, s.error, cfg().weather.refreshMinutes * 2 + 5, `Open-Meteo · ${locationLabel()}`);
      const f = s.data;
      if (!f) {
        card.body.innerHTML = '';
        return;
      }
      const c = f.current;
      const i = hourIndex(f);
      const d = dayIndex(f, dayNumber(), dayNumber);
      const hiLo = d >= 0 ? `${r(f.daily.temperature_2m_max[d])}°/${r(f.daily.temperature_2m_min[d])}° · ` : '';

      const h = f.hourly;
      let hours = '';
      for (let k = i + 1; k <= i + 6 && k < h.time.length; k++) {
        const p = r(h.precipitation_probability[k]);
        const wet = p >= cfg().weather.rainProbability || (h.precipitation[k] ?? 0) >= cfg().weather.rainMm;
        hours += `<div><span class="t">${hourLabel(new Date(h.time[k] * 1000))}</span>`
          + sprite(weatherSprite(h.weather_code[k], h.is_day[k] === 1), 'sprite sm')
          + `<span class="v">${r(h.temperature_2m[k])}°</span>`
          + `<span class="p${wet ? ' wet' : ''}">${p}%</span></div>`;
      }

      card.body.innerHTML = `
        <div class="wx-now">
          ${sprite(weatherSprite(c.weather_code, c.is_day === 1), 'sprite wx-icon')}
          <div class="wx-temp">${r(c.temperature_2m)}°</div>
          <div>
            <div class="wx-desc">${WMO[c.weather_code] ?? '—'}</div>
            <div class="wx-feel">feels ${r(c.apparent_temperature)}°</div>
          </div>
        </div>
        <div class="wx-wind">${hiLo}${compass(c.wind_direction_10m)} ${r(c.wind_speed_10m)} km/h · gusts ${r(c.wind_gusts_10m)}</div>
        <div class="wx-hours">${hours}</div>
        ${alerts(f, i).map((a) => `<div class="wx-alert ${a.cls}">${a.text}</div>`).join('')}`;
    });
}
