import { cfg } from '../config';
import { makeCard, guard, esc } from '../card';
import { dayNumber } from '../time';

/** Weeks run Monday to Sunday. Day 0 (1 Jan 1970) was a Thursday. */
export const weekNumber = (dn: number) => Math.floor((dn + 3) / 7);

export function mountCafe(el: HTMLElement): () => void {
  const card = makeCard(el);
  let shown = '';

  return () =>
    guard(card, () => {
      const cafes = cfg().cafes;
      const today = dayNumber();
      const week = weekNumber(today);
      const key = `${week}|${cafes.length}`;
      if (key === shown) return;
      shown = key;
      if (!cafes.length) {
        card.body.innerHTML = '<div class="label">Cafe of the week</div><div class="sub">Add "cafes" to config</div>';
        card.note('from config');
        return;
      }
      const i = ((week % cafes.length) + cafes.length) % cafes.length;
      const c = cafes[i];
      card.body.innerHTML = `
        <div class="label">Cafe of the week</div>
        <div class="cafe-name">${esc(c.name)}</div>
        ${c.area ? `<div class="sub">${esc(c.area)}</div>` : ''}
        ${c.note ? `<div class="cafe-note">${esc(c.note)}</div>` : ''}`;
      card.note(`${i + 1} of ${cafes.length} · changes Monday`);
    });
}
