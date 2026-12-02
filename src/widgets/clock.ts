import { clockTime, longDate } from '../time';

export function mountClock(el: HTMLElement): () => void {
  el.innerHTML = '<div class="clock-time"></div><div class="clock-date"></div>';
  const timeEl = el.firstElementChild as HTMLElement;
  const dateEl = el.lastElementChild as HTMLElement;
  let last = '';

  return () => {
    const now = new Date();
    const t = clockTime(now);
    if (t === last) return; // only touch the DOM when the minute changes
    last = t;
    timeEl.textContent = t;
    dateEl.textContent = longDate(now);
  };
}
