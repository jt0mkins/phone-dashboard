import { cfg } from '../config';
import { makeCard, guard } from '../card';
import { createFetcher } from '../fetcher';
import { dayNumber, dayLabel, hourLabel } from '../time';
import { weather, type Forecast } from '../weatherStore';
import { announce } from '../events';
import { setAlert } from '../alerts';

// Aurora australis: NOAA SWPC planetary Kp (CORS-open, no key) + our cloud forecast + darkness.
// Kp is global, so this is a rough guide: the thresholds in config set what's visible from here.

interface KpData {
  now: { kp: number; at: number };
  forecast: { t: number; kp: number; kind: string }[]; // 3-hour bins starting at t (ms)
}

const SWPC = 'https://services.swpc.noaa.gov';
const utc = (tag: string) => Date.parse(tag.endsWith('Z') ? tag : tag + 'Z');

const store = createFetcher<KpData>({
  cacheKey: 'dash.aurora.v1',
  refreshMinutes: () => 15,
  check: (d) => {
    if (!d.forecast?.length || typeof d.now?.kp !== 'number') throw new Error('bad response');
  },
  load: async (signal) => {
    const get = async (path: string) => {
      const r = await fetch(SWPC + path, { signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    };
    const [m1, fc] = await Promise.all([
      get('/json/planetary_k_index_1m.json') as Promise<{ time_tag: string; estimated_kp: number }[]>,
      get('/products/noaa-planetary-k-index-forecast.json') as Promise<{ time_tag: string; kp: number; observed: string }[]>,
    ]);
    const last = m1[m1.length - 1];
    return {
      now: { kp: last.estimated_kp, at: utc(last.time_tag) },
      forecast: fc.map((x) => ({ t: utc(x.time_tag), kp: Number(x.kp), kind: x.observed })),
    };
  },
});

const DARK_PAD = 90 * 60; // seconds after sunset / before sunrise before it's properly dark

/** The current or next dark period, in epoch seconds. */
function darkWindow(f: Forecast, now: number): { start: number; end: number } | null {
  const d = f.daily;
  for (let k = 0; k < d.time.length; k++) {
    const dawn = d.sunrise[k] - DARK_PAD;
    if (now < dawn) {
      const dusk = k > 0 ? d.sunset[k - 1] + DARK_PAD : now;
      return { start: Math.max(now, dusk), end: dawn };
    }
    if (k + 1 < d.time.length && now < d.sunrise[k + 1] - DARK_PAD) {
      return { start: Math.max(now, d.sunset[k] + DARK_PAD), end: d.sunrise[k + 1] - DARK_PAD };
    }
  }
  return null;
}

const kpClass = (kp: number) => (kp >= 7 ? 'kp-red' : kp >= 6 ? 'kp-orange' : kp >= 5 ? 'kp-yellow' : kp >= 4 ? 'kp-green' : 'kp-quiet');

export function mountAurora(el: HTMLElement): () => void {
  const card = makeCard(el);

  const render = () =>
    guard(card, () => {
      const s = store.get();
      card.status(s.fetchedAt, s.error, 45, 'NOAA SWPC');
      if (!s.data) return;
      const { cameraKp, eyeKp, maxCloud } = cfg().aurora;
      const kpNow = s.data.now.kp;
      const nowS = Date.now() / 1000;

      // Tonight: darkness, forecast Kp and cloud.
      const f = weather().data;
      const win = f ? darkWindow(f, nowS) : null;
      let tonightMax = 0, tonightAt = 0, cloud: number | null = null, clearFrom = 0;
      const darkNow = !!win && nowS >= win.start && nowS < win.end;
      if (win) {
        for (const b of s.data.forecast) {
          const bs = b.t / 1000;
          if (bs + 3 * 3600 > win.start && bs < win.end && b.kp > tonightMax) {
            tonightMax = b.kp;
            tonightAt = Math.max(bs, win.start);
          }
        }
        if (f) {
          const hs = f.hourly.time.map((t, k) => ({ t, c: f.hourly.cloud_cover?.[k] })).filter((h) => h.t >= win.start - 3600 && h.t < win.end && h.c != null);
          if (hs.length) {
            cloud = Math.round(hs.reduce((a, h) => a + h.c!, 0) / hs.length);
            clearFrom = hs.find((h) => h.c! < maxCloud)?.t ?? 0;
          }
        }
      }
      const cloudy = cloud != null && cloud >= maxCloud;

      let status: string, cls: string;
      if (darkNow && kpNow >= eyeKp) [status, cls] = ['Likely now! Look south', 'kp-red'];
      else if (darkNow && kpNow >= cameraKp) [status, cls] = ['Possible now: try a phone camera, look south', 'kp-yellow'];
      else if (tonightMax >= cameraKp) [status, cls] = [`Possible tonight from ${hourLabel(new Date(tonightAt * 1000))}`, 'kp-yellow'];
      else [status, cls] = ['Quiet', 'kp-quiet'];
      const active = cls !== 'kp-quiet';

      // Main screen + dog, only when there's a real chance of seeing it.
      if (active && !cloudy) {
        const peak = darkNow ? kpNow : tonightMax;
        setAlert('aurora', `Aurora ${peak >= eyeKp ? 'likely' : 'possible'} ${darkNow ? 'now' : 'tonight'} · Kp ${peak.toFixed(1)}`);
        if (darkNow) announce(`aurora-${dayNumber()}`, 'Aurora! Look south');
      } else setAlert('aurora', null);

      // Next few days: max predicted Kp per local day.
      const byDay = new Map<number, number>();
      for (const b of s.data.forecast) {
        if (b.kind !== 'predicted') continue;
        const dn = dayNumber(new Date(b.t));
        byDay.set(dn, Math.max(byDay.get(dn) ?? 0, b.kp));
      }
      const today = dayNumber();
      const days = [...byDay].filter(([dn]) => dn >= today).slice(0, 3)
        .map(([dn, kp]) => `<span class="${kpClass(kp)}">${dayLabel(dn, today).replace('Tomorrow', 'Tmrw')} ${kp.toFixed(0)}</span>`).join(' · ');

      const blocks = Array.from({ length: 9 }, (_, i) => `<i class="${i < Math.round(kpNow) ? kpClass(i + 1) : ''}"></i>`).join('');
      const cloudTxt = cloud == null ? '' : cloudy
        ? ` · cloud ${cloud}%${clearFrom ? `, clearer ${hourLabel(new Date(clearFrom * 1000))}` : ''}`
        : ` · cloud ${cloud}%`;
      card.body.innerHTML = `
        <div class="label-row"><div class="label">Aurora</div></div>
        <div class="big ${kpClass(kpNow)}">Kp ${kpNow.toFixed(1)}</div>
        <div class="kp-meter">${blocks}</div>
        <div class="aurora-status ${cls}">${status}</div>
        ${win ? `<div class="sub">Tonight max Kp ${tonightMax.toFixed(1)}${cloudTxt}</div>` : ''}
        ${days ? `<div class="sub">${days}</div>` : ''}
        <div class="sub faint">Here: camera Kp ${cameraKp}+, eye ${eyeKp}+</div>`;
    });

  store.subscribe(render);
  store.start();
  return render; // also call when weather (clouds, sun times) updates, and once a minute
}
