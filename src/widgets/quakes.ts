import { cfg } from '../config';
import { makeCard, guard, esc } from '../card';
import { createFetcher } from '../fetcher';
import { coords } from '../location';
import { announce } from '../events';
import { setAlert } from '../alerts';

// GeoNet (GNS Science / Toka Tū Ake): felt quakes (MMI 3+), newest first, CORS-open, no key.

interface Feature {
  geometry: { coordinates: [number, number, number?] };
  properties: { publicID: string; time: string; depth: number; magnitude: number; mmi: number; locality: string };
}
interface Feed { features: Feature[] }

const store = createFetcher<Feed>({
  cacheKey: 'dash.quakes.v1',
  refreshMinutes: () => 5,
  check: (d) => {
    if (!Array.isArray(d.features)) throw new Error('bad response');
  },
  load: async (signal) => {
    const res = await fetch('https://api.geonet.org.nz/quake?MMI=3', {
      headers: { Accept: 'application/vnd.geo+json;version=2' },
      signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  },
});

const MMI = ['', 'unnoticeable', 'unnoticeable', 'weak', 'light', 'moderate', 'strong', 'very strong', 'severe', 'extreme', 'extreme', 'extreme', 'extreme'];

export function km(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

export function ago(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} d`;
}

const mmiClass = (mmi: number) => (mmi >= 6 ? 'q-strong' : mmi >= 5 ? 'q-mod' : mmi >= 4 ? 'q-light' : 'q-weak');

export function mountQuakes(el: HTMLElement): () => void {
  const card = makeCard(el);

  const render = () =>
    guard(card, () => {
      const s = store.get();
      card.status(s.fetchedAt, s.error, 20, 'GeoNet');
      if (!s.data) return;
      const { radiusKm, days } = cfg().quakes;
      const here = coords();
      const now = Date.now();
      const all = s.data.features.map((f) => {
        const [lon, lat] = f.geometry.coordinates;
        const p = f.properties;
        return { id: p.publicID, t: Date.parse(p.time), mag: p.magnitude, mmi: p.mmi, depth: p.depth, where: p.locality, km: km(here.latitude, here.longitude, lat, lon) };
      }).filter((q) => now - q.t <= days * 864e5);
      const near = all.filter((q) => q.km <= radiusKm);

      // Fresh and significant: main-screen line + a bark.
      const fresh = all.find((q) => now - q.t <= 30 * 60000 && ((q.km <= radiusKm && q.mmi >= 4) || q.mag >= 5));
      if (fresh) {
        const txt = `Quake M${fresh.mag.toFixed(1)} ${fresh.where} · ${ago(now - fresh.t)} ago`;
        setAlert('quake', txt);
        announce(`quake-${fresh.id}`, `Quake M${fresh.mag.toFixed(1)}!`);
        if (now - fresh.t < 10 * 60000) document.body.classList.add('shake'), setTimeout(() => document.body.classList.remove('shake'), 1600);
      } else setAlert('quake', null);

      const row = (q: (typeof all)[number]) => `<div class="q-row">
          <span class="q-mag ${mmiClass(q.mmi)}">M${q.mag.toFixed(1)}</span>
          <span class="q-where">${esc(q.where)}<span class="q-meta">${MMI[q.mmi] ?? ''} · ${Math.round(q.km)} km away · ${Math.round(q.depth)} km deep</span></span>
          <span class="q-ago">${ago(now - q.t)}</span>
        </div>`;
      const biggest = [...all].sort((a, b) => b.mag - a.mag)[0];
      card.body.innerHTML = `
        <div class="label-row"><div class="label">Quakes felt · ${days} days</div></div>
        ${near.length ? near.slice(0, 5).map(row).join('') : `<div class="sub">None felt within ${radiusKm} km</div>`}
        ${biggest && !near.slice(0, 5).includes(biggest) ? `<div class="label minor">Biggest in NZ</div>${row(biggest)}` : ''}`;
    });

  store.subscribe(render);
  store.start();
  return render; // once a minute: "x min ago" ticks on
}
