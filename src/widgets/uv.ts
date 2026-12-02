import { makeCard, guard } from '../card';
import { dayNumber, hourLabel } from '../time';
import { weather, hourIndex, dayIndex, type Forecast } from '../weatherStore';

/** NZ / WHO UV categories. */
export function uvLevel(uv: number): { name: string; cls: string } {
  if (uv < 3) return { name: 'Low', cls: 'uv-low' };
  if (uv < 6) return { name: 'Moderate', cls: 'uv-mod' };
  if (uv < 8) return { name: 'High', cls: 'uv-high' };
  if (uv < 11) return { name: 'Very high', cls: 'uv-vhigh' };
  return { name: 'Extreme', cls: 'uv-ext' };
}

/** Peak hour and the sun-protection window (UV >= 3) for one local day. */
function dayProfile(f: Forecast, dayNum: number) {
  const h = f.hourly;
  let peakK = -1, first = -1, last = -1;
  for (let k = 0; k < h.time.length; k++) {
    if (dayNumber(new Date(h.time[k] * 1000)) !== dayNum) continue;
    const uv = h.uv_index[k] ?? 0;
    if (peakK < 0 || uv > (h.uv_index[peakK] ?? 0)) peakK = k;
    if (uv >= 3) {
      if (first < 0) first = k;
      last = k;
    }
  }
  const label = (k: number, offset = 0) => hourLabel(new Date((h.time[k] + offset) * 1000));
  return {
    peakAt: peakK >= 0 ? label(peakK) : null,
    // uv_index is the mean over the preceding hour, so the window starts an hour earlier.
    protect: first >= 0 ? `${label(first, -3600)}–${label(last)}` : null,
  };
}

export function mountUv(el: HTMLElement): () => void {
  const card = makeCard(el);

  return () =>
    guard(card, () => {
      const s = weather();
      card.status(s.fetchedAt, s.error, 3 * 60);
      const f = s.data;
      if (!f) return;

      const today = dayNumber();
      const d = dayIndex(f, today, dayNumber);
      if (d < 0) throw new Error('no data for today');
      const afterSunset = Date.now() / 1000 > f.daily.sunset[d];

      if (afterSunset && d + 1 < f.daily.time.length) {
        const max = Math.round(f.daily.uv_index_max[d + 1] ?? 0);
        const lv = uvLevel(max);
        const p = dayProfile(f, today + 1);
        card.body.innerHTML = `
          <div class="label">UV tomorrow</div>
          <div class="big ${lv.cls}">${max}<span class="unit">${lv.name}</span></div>
          <div class="sub">${p.protect ? `Sunscreen ${p.protect}` : 'No sunscreen needed'}</div>`;
        return;
      }

      const now = Math.round(f.hourly.uv_index[hourIndex(f)] ?? 0);
      const max = Math.round(f.daily.uv_index_max[d] ?? 0);
      const lv = uvLevel(now);
      const p = dayProfile(f, today);
      card.body.innerHTML = `
        <div class="label">UV now</div>
        <div class="big ${lv.cls}">${now}<span class="unit">${lv.name}</span></div>
        <div class="sub">${p.protect ? `Max ${max} · cover ${p.protect}` : `Max ${max}${p.peakAt ? ` at ${p.peakAt}` : ''}`}</div>`;
    });
}
