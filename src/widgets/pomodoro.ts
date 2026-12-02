import { cfg } from '../config';
import { makeCard, guard } from '../card';
import { dayNumber, pad } from '../time';
import { announce } from '../events';

// Focus / break timer. State is saved with an end time, so a reload keeps counting.

type Phase = 'focus' | 'short' | 'long';
interface State {
  phase: Phase;
  running: boolean;
  endsAt: number | null; // when running
  leftMs: number; // when paused
  sessions: number; // focus sessions finished today
  cycle: number; // focus sessions since the last long break
  day: number;
}

const KEY = 'dash.pomodoro.v1';
const NAMES: Record<Phase, string> = { focus: 'Focus', short: 'Short break', long: 'Long break' };

function phaseMs(p: Phase): number {
  const c = cfg().pomodoro;
  return 60000 * (p === 'focus' ? c.focusMin : p === 'short' ? c.shortBreakMin : c.longBreakMin);
}

function fresh(): State {
  return { phase: 'focus', running: false, endsAt: null, leftMs: phaseMs('focus'), sessions: 0, cycle: 0, day: dayNumber() };
}

function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '') as State;
    if (s && s.phase in NAMES) return s;
  } catch {
    /* empty or bad */
  }
  return fresh();
}

// ---- sound: needs a tap first (Start counts) ----
let audio: AudioContext | undefined;
function unlockAudio() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    /* no audio */
  }
}
function chime() {
  navigator.vibrate?.([200, 100, 200]);
  if (!cfg().pomodoro.sound || !audio) return;
  const t0 = audio.currentTime;
  for (const dt of [0, 0.35, 0.7]) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, t0 + dt);
    g.gain.exponentialRampToValueAtTime(0.4, t0 + dt + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.3);
    o.connect(g).connect(audio.destination);
    o.start(t0 + dt);
    o.stop(t0 + dt + 0.32);
  }
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
};

/** Returns a tick to call every second. `chip` is a small readout on the main screen. */
export function mountPomodoro(el: HTMLElement, chip: HTMLElement): () => void {
  const card = makeCard(el);
  el.classList.add('pomo');
  let s = load();

  card.body.innerHTML = `
    <div class="label pomo-phase"></div>
    <div class="pomo-time"></div>
    <div class="pomo-bar"><i></i></div>
    <div class="pomo-btns">
      <button class="btn primary" data-p="toggle"></button>
      <button class="btn" data-p="skip">Skip</button>
      <button class="btn" data-p="reset">Reset</button>
    </div>`;
  const phaseEl = card.body.querySelector<HTMLElement>('.pomo-phase')!;
  const timeEl = card.body.querySelector<HTMLElement>('.pomo-time')!;
  const barEl = card.body.querySelector<HTMLElement>('.pomo-bar i')!;
  const toggleBtn = card.body.querySelector<HTMLButtonElement>('[data-p=toggle]')!;

  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* ignore */
    }
  };
  const left = () => (s.running && s.endsAt ? s.endsAt - Date.now() : s.leftMs);

  function next(finished: boolean) {
    if (s.phase === 'focus') {
      if (finished) s.sessions++;
      s.cycle++;
      s.phase = s.cycle % Math.max(1, cfg().pomodoro.longEvery) === 0 ? 'long' : 'short';
    } else {
      if (s.phase === 'long') s.cycle = 0;
      s.phase = 'focus';
    }
    s.leftMs = phaseMs(s.phase);
    s.running = finished && cfg().pomodoro.autoStart;
    s.endsAt = s.running ? Date.now() + s.leftMs : null;
  }

  card.body.addEventListener('click', (e) => {
    const p = (e.target as HTMLElement).closest<HTMLElement>('[data-p]')?.dataset.p;
    if (!p) return;
    unlockAudio();
    if (p === 'toggle') {
      if (s.running) {
        s.leftMs = left();
        s.running = false;
        s.endsAt = null;
      } else {
        s.running = true;
        s.endsAt = Date.now() + s.leftMs;
      }
    } else if (p === 'skip') next(false);
    else if (p === 'reset') s = { ...fresh(), sessions: s.sessions };
    save();
    tick();
  });

  let lastPaint = '';
  function tick() {
    guard(card, () => {
      if (s.day !== dayNumber()) {
        s.day = dayNumber();
        s.sessions = 0;
        save();
      }
      if (s.running && left() <= 0) {
        next(true);
        save();
        chime();
        announce(`pomo-${Date.now()}`, s.phase === 'focus' ? 'Back to work!' : 'Break time!');
        document.body.classList.add('pomo-flash');
        setTimeout(() => document.body.classList.remove('pomo-flash'), 4000);
      }
      const ms = left();
      const total = phaseMs(s.phase);
      const t = mmss(ms);
      const paint = `${s.phase}|${s.running}|${t}|${s.sessions}`;
      if (paint === lastPaint) return; // only touch the DOM when something changed
      lastPaint = paint;

      phaseEl.textContent = NAMES[s.phase] + (!s.running && ms < total ? ' · paused' : '');
      timeEl.textContent = t;
      timeEl.classList.toggle('brk', s.phase !== 'focus');
      barEl.style.transform = `scaleX(${Math.min(1, Math.max(0, 1 - ms / total))})`;
      toggleBtn.textContent = s.running ? 'Pause' : ms < total ? 'Resume' : 'Start';
      card.note(`${s.sessions} focus session${s.sessions === 1 ? '' : 's'} today · ${cfg().pomodoro.focusMin}/${cfg().pomodoro.shortBreakMin} min`);

      // Main-screen readout while a session is in progress.
      const active = s.running || ms < total;
      chip.hidden = !active;
      if (active) chip.textContent = `${s.phase === 'focus' ? 'Focus' : 'Break'} ${t}${s.running ? '' : ' ⏸'}`;
    });
  }

  tick();
  return tick;
}
