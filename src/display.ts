import { cfg } from './config';
import { minutesOfDay, parseHM } from './time';

declare global {
  interface Window {
    /** Fully Kiosk Browser JS interface (Settings → Advanced Web Settings → Enable JavaScript Interface). */
    fully?: { setScreenBrightness?: (level: number) => void };
  }
}

const body = document.body;
let night = false;
let peekTimer: number | undefined;

/** ?night=1 or ?night=0 forces the mode, for testing during the day. */
const forced = new URLSearchParams(location.search).get('night');

function setBrightness(isNight: boolean) {
  const b = cfg().night.brightness;
  if (!b || !window.fully?.setScreenBrightness) return;
  try {
    window.fully.setScreenBrightness(isNight ? b.night : b.day);
  } catch (e) {
    console.warn('brightness', e);
  }
}

export function isNightNow(): boolean {
  if (forced === '1') return true;
  if (forced === '0') return false;
  const m = minutesOfDay();
  const s = parseHM(cfg().night.start);
  const e = parseHM(cfg().night.end);
  return s <= e ? m >= s && m < e : m >= s || m < e; // window may wrap midnight
}

/** Call once a minute. */
export function updateNight(): void {
  const on = isNightNow();
  if (on === night) return;
  night = on;
  body.classList.toggle('night', on);
  if (!on) body.classList.remove('peek');
  setBrightness(on);
  shift();
}

export function setupDisplay(): void {
  // At night a tap shows the full dashboard briefly.
  document.addEventListener(
    'pointerdown',
    () => {
      if (!night) return;
      body.classList.add('peek');
      setBrightness(false);
      clearTimeout(peekTimer);
      peekTimer = window.setTimeout(() => {
        body.classList.remove('peek');
        setBrightness(night);
      }, cfg().night.peekSeconds * 1000);
    },
    { capture: true },
  );

  // Burn-in: move everything a few pixels every 3 minutes (further at night,
  // when only the clock is lit).
  shift();
  setInterval(shift, 3 * 60000);

  // Keep the screen on when running as a PWA. Fully Kiosk does this itself.
  const lock = () => navigator.wakeLock?.request('screen').catch(() => {});
  void lock();
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void lock());
}

function shift() {
  const range = night ? 24 : 6;
  const rnd = () => `${Math.round((Math.random() * 2 - 1) * range)}px`;
  const app = document.getElementById('app')!;
  app.style.setProperty('--sx', rnd());
  app.style.setProperty('--sy', rnd());
}

/** Swipe between screens; snap back to the main one after a quiet spell. */
export function setupScreens(): void {
  const screens = document.getElementById('screens')!;
  const dots = document.getElementById('dots')!;
  const n = screens.children.length;
  if (n < 2) return;
  dots.innerHTML = '<i></i>'.repeat(n);
  let back: number | undefined;
  const goHome = () => {
    // Never yank the screen away mid-edit.
    if (body.classList.contains('editing')) return arm();
    screens.scrollTo({ left: 0, behavior: 'smooth' });
  };
  const arm = () => {
    clearTimeout(back);
    const i = Math.round(screens.scrollLeft / screens.clientWidth);
    if (i > 0) back = window.setTimeout(goHome, cfg().returnToMainSeconds * 1000);
  };
  const mark = () => {
    const i = Math.round(screens.scrollLeft / screens.clientWidth);
    [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i));
    arm();
  };
  // ?screen=2 opens on that screen (1-based), for testing.
  const start = Number(new URLSearchParams(location.search).get('screen'));
  if (start > 1) screens.scrollLeft = (start - 1) * screens.clientWidth;
  screens.addEventListener('scroll', mark, { passive: true });
  document.addEventListener('pointerdown', arm, { passive: true }); // taps count as activity too
  mark();
}
