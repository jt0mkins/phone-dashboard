import { makeCard, guard } from '../card';
import { dayNumber, hm, duration } from '../time';
import { weather, dayIndex } from '../weatherStore';

export function mountSun(el: HTMLElement): () => void {
  const card = makeCard(el);

  return () =>
    guard(card, () => {
      const s = weather();
      card.status(s.fetchedAt, s.error, 24 * 60); // sun times stay valid all day
      const f = s.data;
      if (!f) return;

      const now = Date.now() / 1000;
      let d = dayIndex(f, dayNumber(), dayNumber);
      if (d < 0) throw new Error('no data for today');
      // After sunset, show tomorrow.
      const tomorrow = now > f.daily.sunset[d] && d + 1 < f.daily.time.length;
      if (tomorrow) d++;

      const rise = f.daily.sunrise[d];
      const set = f.daily.sunset[d];
      card.body.innerHTML = `
        <div class="label">${tomorrow ? 'Sun tomorrow' : 'Sun'}</div>
        <div class="big sun"><span>${hm(new Date(rise * 1000))}</span><span class="sep">–</span><span>${hm(new Date(set * 1000))}</span></div>
        <div class="sub">${duration(set - rise)} daylight</div>`;
    });
}
