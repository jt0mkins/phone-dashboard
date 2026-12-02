import { cfg } from '../config';
import { makeCard, guard, esc } from '../card';
import { dayNumber, hourLabel } from '../time';
import { weather, hourIndex, dayIndex, type Forecast } from '../weatherStore';

const r = (n: number | null | undefined) => Math.round(n ?? 0);

export interface WearAdvice {
  main: string;
  extras: string[];
  minFeels: number;
  maxFeels: number;
}

/** Simple rules over the next `wear.hours`: layers by "feels like", plus rain, wind and sun. */
export function wearAdvice(f: Forecast, i: number, includeNow = true): WearAdvice {
  const c = cfg();
  const w = c.wear;
  const h = f.hourly;
  const end = Math.min(h.time.length, i + 1 + w.hours);
  let minFeels = includeNow ? f.current.apparent_temperature : Infinity;
  let maxFeels = includeNow ? minFeels : -Infinity;
  let wet = false;
  let gust = includeNow ? f.current.wind_gusts_10m : 0;
  let uv = 0;
  for (let k = i; k < end; k++) {
    minFeels = Math.min(minFeels, h.apparent_temperature[k]);
    maxFeels = Math.max(maxFeels, h.apparent_temperature[k]);
    if ((h.precipitation_probability[k] ?? 0) >= c.weather.rainProbability || (h.precipitation[k] ?? 0) >= c.weather.rainMm) wet = true;
    gust = Math.max(gust, h.wind_gusts_10m[k] ?? 0);
    uv = Math.max(uv, h.uv_index[k] ?? 0);
  }

  const main = w.layers.find((l) => minFeels < l.belowFeels)?.item ?? w.layers[w.layers.length - 1]?.item ?? '—';
  const extras: string[] = [];
  if (maxFeels >= w.shortsAboveFeels) extras.push('Shorts');
  if (wet) extras.push(gust >= w.umbrellaMaxGustKmh ? 'Rain jacket (no umbrella: windy)' : 'Umbrella or rain jacket');
  else if (gust >= c.weather.gustKmh) extras.push('Windproof layer');
  if (uv >= w.sunglassesUv) extras.push('Sunglasses & sunscreen');
  if (maxFeels - minFeels >= 8) extras.push('Layers you can take off');
  return { main, extras, minFeels, maxFeels };
}

export function mountWear(el: HTMLElement): () => void {
  const card = makeCard(el);

  return () =>
    guard(card, () => {
      const s = weather();
      card.status(s.fetchedAt, s.error, cfg().weather.refreshMinutes * 2 + 5);
      const f = s.data;
      if (!f) return;
      // After sunset, dress for tomorrow's daylight instead of the night.
      let i = hourIndex(f);
      let when = `next ${cfg().wear.hours} h`;
      const d = dayIndex(f, dayNumber(), dayNumber);
      const tomorrow = d >= 0 && d + 1 < f.daily.time.length && Date.now() / 1000 > f.daily.sunset[d];
      if (tomorrow) {
        const rise = f.daily.sunrise[d + 1];
        const k = f.hourly.time.findIndex((t) => t + 3600 > rise);
        if (k >= 0) {
          i = k;
          when = 'tomorrow';
        }
      }
      const a = wearAdvice(f, i, when !== 'tomorrow');
      const range = r(a.minFeels) === r(a.maxFeels) ? `${r(a.minFeels)}°` : `${r(a.minFeels)}° to ${r(a.maxFeels)}°`;
      card.body.innerHTML = `
        <div class="label">What to wear${when === 'tomorrow' ? ' tomorrow' : ''}</div>
        <div class="wear-main">${esc(a.main)}</div>
        <ul class="wear-list">${a.extras.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        <div class="sub">Feels ${range} ${when === 'tomorrow' ? `from ${hourLabel(new Date(f.hourly.time[i] * 1000))}` : when}</div>`;
    });
}
