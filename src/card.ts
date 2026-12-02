import { hm, weekdayShort } from './time';

/** A widget's frame: a body plus a small status line. Each widget fails on its own. */
export interface Card {
  body: HTMLElement;
  /** Show freshness. Data counts as stale if the last fetch failed or it is older than maxAgeMin. */
  status(fetchedAt: number | null, error: string | null, maxAgeMin: number, suffix?: string): void;
  fail(err: unknown): void;
  /** Plain status text, for widgets with no fetched data. */
  note(text: string): void;
}

export function makeCard(el: HTMLElement): Card {
  el.classList.add('card');
  const body = document.createElement('div');
  body.className = 'card-body';
  const meta = document.createElement('div');
  meta.className = 'card-meta';
  el.append(body, meta);

  return {
    body,
    status(fetchedAt, error, maxAgeMin, suffix = '') {
      const tail = suffix ? ` · ${suffix}` : '';
      if (fetchedAt == null) {
        meta.textContent = (error ? 'offline · no data yet' : 'loading…') + tail;
        meta.classList.toggle('warn', !!error);
        return;
      }
      const when = new Date(fetchedAt);
      const ageMin = (Date.now() - fetchedAt) / 60000;
      const stale = !!error || ageMin > maxAgeMin;
      const t = ageMin > 12 * 60 ? `${weekdayShort(when)} ${hm(when)}` : hm(when);
      meta.textContent = (stale ? `offline · last ${t}` : `updated ${t}`) + tail;
      meta.classList.toggle('warn', stale);
    },
    note(text) {
      meta.textContent = text;
      meta.classList.remove('warn');
    },
    fail(err) {
      console.error(el.id, err);
      body.innerHTML = '<div class="card-error">Unavailable</div>';
      meta.textContent = 'error';
      meta.classList.add('warn');
    },
  };
}

/** Run a render, turning any exception into this card's error state only. */
export function guard(card: Card, fn: () => void): void {
  try {
    fn();
  } catch (e) {
    card.fail(e);
  }
}

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
