import { cfg, type DashEvent } from '../config';
import { makeCard, guard, esc } from '../card';
import { dayNumber, isoDayNumber, isoDateLabel } from '../time';

/** The soonest event today or later. Past events drop off the day after. */
export function nextEvent(events: DashEvent[], today: number): { ev: DashEvent; days: number } | null {
  let best: { ev: DashEvent; days: number } | null = null;
  for (const ev of events) {
    const days = isoDayNumber(ev.date) - today;
    if (Number.isNaN(days) || days < 0) continue;
    if (!best || days < best.days) best = { ev, days };
  }
  return best;
}

export function mountCountdown(el: HTMLElement): () => void {
  const card = makeCard(el);

  return () =>
    guard(card, () => {
      const n = nextEvent(cfg().events, dayNumber());
      if (!n) {
        card.body.innerHTML = '<div class="label">Next event</div><div class="sub">None set · add one in config</div>';
        return;
      }
      const big =
        n.days === 0 ? 'Today' : n.days === 1 ? 'Tomorrow' : `${n.days}<span class="unit">days</span>`;
      card.body.innerHTML = `
        <div class="label">${esc(n.ev.name)}</div>
        <div class="big">${big}</div>
        <div class="sub">${isoDateLabel(n.ev.date)}</div>`;
    });
}
