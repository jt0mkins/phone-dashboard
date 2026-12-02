import { cfg, type Thresholds } from '../config';
import { makeCard, guard, esc } from '../card';
import { dayNumber, hourLabel, hm } from '../time';
import { weather, hourIndex, dayIndex, type Forecast } from '../weatherStore';
import { marine, seaAt, type Marine } from '../marineStore';

const r = (n: number | null | undefined) => Math.round(n ?? 0);
const needsSea = (t: Thresholds) => t.minWaterC != null || t.maxWaveM != null;

/** Reasons hour k fails the thresholds (empty = good). */
export function hourFails(f: Forecast, k: number, t: Thresholds, m: Marine | null): string[] {
  const h = f.hourly;
  const feels = h.apparent_temperature[k];
  const rain = h.precipitation_probability[k] ?? 0;
  const mm = h.precipitation[k] ?? 0;
  const wind = h.wind_speed_10m[k] ?? 0;
  const gust = h.wind_gusts_10m[k] ?? 0;
  const out: string[] = [];
  if (t.maxRainProb != null && rain > t.maxRainProb) out.push(`rain ${r(rain)}%`);
  else if (t.maxRainMm != null && mm > t.maxRainMm) out.push(`rain ${mm} mm`);
  if (t.maxGustKmh != null && gust > t.maxGustKmh) out.push(`gusts ${r(gust)} km/h`);
  else if (t.maxWindKmh != null && wind > t.maxWindKmh) out.push(`wind ${r(wind)} km/h`);
  if (t.minFeelsC != null && feels < t.minFeelsC) out.push(`feels ${r(feels)}°`);
  if (t.maxFeelsC != null && feels > t.maxFeelsC) out.push(`hot, feels ${r(feels)}°`);
  if (needsSea(t)) {
    const sea = seaAt(m, h.time[k]);
    if (!sea || (t.minWaterC != null && sea.sst == null) || (t.maxWaveM != null && sea.wave == null)) out.push('no sea data');
    else {
      if (t.minWaterC != null && sea.sst! < t.minWaterC) out.push(`sea ${sea.sst!.toFixed(1)}°`);
      if (t.maxWaveM != null && sea.wave! > t.maxWaveM) out.push(`waves ${sea.wave!.toFixed(1)} m`);
    }
  }
  return out;
}

/** Short summary of conditions at hour k, shown as the reason when it's good. */
function conditions(f: Forecast, k: number, t: Thresholds, m: Marine | null): string {
  const h = f.hourly;
  if (needsSea(t)) {
    const sea = seaAt(m, h.time[k]);
    const parts = [`air ${r(h.apparent_temperature[k])}°`];
    if (sea?.sst != null) parts.push(`sea ${sea.sst.toFixed(1)}°`);
    if (sea?.wave != null) parts.push(`waves ${sea.wave.toFixed(1)} m`);
    return parts.join(' · ');
  }
  return `${r(h.apparent_temperature[k])}° · wind ${r(h.wind_speed_10m[k])}/${r(h.wind_gusts_10m[k])} · ${r(h.precipitation_probability[k])}% rain`;
}

export interface Verdict {
  state: 'now' | 'later' | 'no';
  text: string;
  reason: string;
}

/**
 * Looks at the daylight hours left today (or tomorrow, once today's daylight is
 * nearly gone) and finds the first run of good hours.
 */
export function verdict(f: Forecast, t: Thresholds, m: Marine | null, now = Date.now() / 1000): Verdict {
  const h = f.hourly;
  const minH = Math.max(1, cfg().activities.minHours);
  const i = hourIndex(f, now);
  let d = dayIndex(f, dayNumber(), dayNumber);
  if (d < 0) throw new Error('no data for today');

  const daylight = (day: number, from: number) => {
    const ks: number[] = [];
    for (let k = from; k < h.time.length; k++) {
      if (h.time[k] + 3600 <= f.daily.sunrise[day]) continue;
      if (h.time[k] >= f.daily.sunset[day]) break;
      ks.push(k);
    }
    return ks;
  };

  let ks = daylight(d, i);
  let prefix = '';
  if (ks.length < minH && d + 1 < f.daily.time.length) {
    d++;
    prefix = 'Tomorrow ';
    ks = daylight(d, i + 1);
  }
  if (!ks.length) return { state: 'no', text: 'No data', reason: '' };

  const fails = ks.map((k) => hourFails(f, k, t, m));
  for (let a = 0; a < ks.length; a++) {
    if (fails[a].length) continue;
    let b = a;
    while (b + 1 < ks.length && !fails[b + 1].length) b++;
    if (b - a + 1 >= minH) {
      const endT = Math.min(h.time[ks[b]] + 3600, f.daily.sunset[d]);
      const until = hourLabel(new Date(endT * 1000));
      const reason = conditions(f, ks[a], t, m);
      if (!prefix && a === 0) return { state: 'now', text: `Good now · till ${until}`, reason };
      const from = hm(new Date(Math.max(h.time[ks[a]], f.daily.sunrise[d]) * 1000));
      return { state: 'later', text: `${prefix}${from}–${until}`, reason };
    }
    a = b;
  }

  // No good window: report the most common problem.
  const count = new Map<string, number>();
  for (const fs of fails) for (const x of fs) {
    const key = x.replace(/[\d.]+/g, '#');
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  const top = [...count.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
  const example = fails.flat().find((x) => x.replace(/[\d.]+/g, '#') === top) ?? '';
  return { state: 'no', text: prefix ? 'Not tomorrow' : 'Not today', reason: example };
}

const KINDS = [
  { key: 'ride', name: 'Ride' },
  { key: 'run', name: 'Run' },
  { key: 'swim', name: 'Swim' },
] as const;

export function mountActivity(el: HTMLElement): () => void {
  const card = makeCard(el);

  return () =>
    guard(card, () => {
      const s = weather();
      const ms = marine();
      const f = s.data;
      if (!f) {
        card.status(s.fetchedAt, s.error, cfg().weather.refreshMinutes * 2 + 5);
        return;
      }
      // Stale if either source is; show the older of the two.
      const marineStale = !!ms.error || !ms.fetchedAt || Date.now() - ms.fetchedAt > 3 * 3600e3;
      card.status(s.fetchedAt, s.error, cfg().weather.refreshMinutes * 2 + 5, marineStale ? 'sea data offline' : 'swim: not a safety check');

      const rows = KINDS.map(({ key, name }) => {
        let v: Verdict;
        try {
          v = verdict(f, cfg().activities[key], ms.data);
        } catch (e) {
          console.error('activity', key, e);
          v = { state: 'no', text: 'Unavailable', reason: '' };
        }
        return `<div class="act-row">
          <div class="act-name">${name}</div>
          <div class="act-v ${v.state}">${esc(v.text)}</div>
          <div class="act-why">${esc(v.reason)}</div>
        </div>`;
      }).join('');
      card.body.innerHTML = `<div class="label">Good day for…</div>${rows}`;
    });
}
