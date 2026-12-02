import { draw } from '../pixel';
import { onAnnounce } from '../events';

// A small pixel huntaway (NZ's big black-and-tan barking sheepdog) living on the main screen.
// Wanders along the top of the bottom panels, sits and wags, naps, sleeps at night, and barks
// when something's up (next event, rain, quake, aurora, Pomodoro done). Tap it for a woof.
// Cheap on an old phone: frames are pre-drawn SVGs toggled a few times a second, only by day.

// K coat, H ear/shade, T tan, N nose, E eye, C white chest, R tongue. Facing right, 20x20:
// a tall, rangy huntaway with tan points, floppy ears and a white chest blaze.
const SIT_A = [
  '....................',
  '............KKK.....',
  '...........KKKKK....',
  '..........KKKTKKK...',
  '..........KHKKEKKK..',
  '..........KHKKKKKKKN',
  '..........KHHKKTTTTT',
  '...........HHKTTTTR.',
  '............KKKTT...',
  '...........KKKKCC...',
  '..........KKKKKCC...',
  '.........KKKKKKKC...',
  '........KKKKKKKKT...',
  '.......KKKKKKKKKT...',
  '......KKKKKKKKKKT...',
  '.....KKKKKKKKK.KT...',
  '.K..KKKKKKKKKK.KT...',
  '.KK.KKKKKKKKK..KT...',
  '..KKKKKKKKKKK..KT...',
  '...TTTTTTTTT..TTTT..',
];
const SIT_B = [ // tail wag
  ...SIT_A.slice(0, 13),
  '.K.....KKKKKKKKKT...',
  '.K....KKKKKKKKKKT...',
  '..K..KKKKKKKKK.KT...',
  '..KKKKKKKKKKKK.KT...',
  '....KKKKKKKKK..KT...',
  '....KKKKKKKKK..KT...',
  '...TTTTTTTTT..TTTT..',
];
const STAND_TOP = [
  '....................',
  '..............KKK...',
  '.............KKKKK..',
  '............KKKTKKK.',
  '............KHKKEKKK',
  '............KHKKKKKN',
  '............KHHKTTTT',
  '.............HHKTTTR',
  'K...........KKKTT...',
  '.K.........KKKKCC...',
  '.KKKKKKKKKKKKKKCC...',
  '..KKKKKKKKKKKKKKT...',
  '..KKKKKKKKKKKKKKT...',
  '..KKKKKKKKKKKKKK....',
];
const WALK_A = [
  ...STAND_TOP,
  '..KKK........KKK....',
  '..KK.........KK.....',
  '..KK.........KK.....',
  '..KT.........KT.....',
  '..KT.........KT.....',
  '.TTT........TTT.....',
];
const WALK_B = [
  ...STAND_TOP,
  '..KKKK......KKKK....',
  '.KK..KK....KK..KK...',
  '.KK..KK....KK..KK...',
  'KT....KT..KT....KT..',
  'KT....KT..KT....KT..',
  'TT....TT..TT....TT..',
];
const SLEEP = [
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '............KKK.....',
  '...........KKKKK....',
  '..KKKKKKKKKKHKKKK...',
  '.KKKKKKKKKKKHKTTKKN.',
  'KKKKKKKKKKKKKKKTTTT.',
  'KKKKKKKKKKKKKKKKKK..',
  '.TTTTKKKKKKKKKTTTTT.',
];

const FRAMES = { sitA: SIT_A, sitB: SIT_B, walkA: WALK_A, walkB: WALK_B, sleep: SLEEP } as const;
type Frame = keyof typeof FRAMES;
type Mode = 'sit' | 'walk' | 'run' | 'nap' | 'night';

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function mountDog(host: HTMLElement, isNight: () => boolean): () => void {
  const el = document.createElement('div');
  el.className = 'dog';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Pixel huntaway');
  el.innerHTML =
    Object.entries(FRAMES).map(([k, rows]) => draw(`dog-${k}`, rows, `sprite dog-f f-${k}`)).join('') +
    '<div class="dog-z">z</div><div class="dog-bubble" hidden></div>';
  host.append(el);
  const bubble = el.querySelector<HTMLElement>('.dog-bubble')!;

  let mode: Mode = 'sit';
  let x = 0.15; // 0..1 across the screen
  let legs = 0; // stops left on the current wander
  let facing = 1;
  let frame: Frame = 'sitA';
  let anim: number | undefined;
  let next: number | undefined;
  let bubbleTimer: number | undefined;

  const show = (f: Frame) => {
    if (f === frame) return;
    el.classList.remove(`on-${frame}`);
    frame = f;
    el.classList.add(`on-${frame}`);
  };
  el.classList.add(`on-${frame}`);

  // Moves with transform (GPU), not left/top, so walking stays smooth on an old phone.
  const span = () => Math.max(0, host.clientWidth - el.offsetWidth);
  const place = () => {
    el.style.transform = `translateX(${Math.round(x * span())}px)`;
    el.style.setProperty('--face', String(facing));
    el.classList.toggle('right-half', x > 0.5); // speech bubble opens towards the middle
  };
  window.addEventListener('resize', () => {
    el.style.transition = 'none';
    place();
    void el.offsetWidth;
    el.style.transition = '';
  });

  const animate = (a: Frame, b: Frame, ms: number) => {
    clearInterval(anim);
    let flip = false;
    show(a);
    anim = window.setInterval(() => show((flip = !flip) ? b : a), ms);
  };

  function become(m: Mode) {
    clearTimeout(next);
    clearInterval(anim);
    mode = m;
    el.dataset.mode = m;
    if (m === 'night' || m === 'nap') {
      show('sleep');
      if (m === 'nap') next = window.setTimeout(() => become('sit'), rand(60, 150) * 1000);
      return;
    }
    if (m === 'sit') {
      // Mostly still (easy on the phone), with bursts of wagging.
      show('sitA');
      const wag = () => {
        animate('sitA', 'sitB', 220);
        window.setTimeout(() => mode === 'sit' && (clearInterval(anim), show('sitA')), rand(1.5, 3) * 1000);
      };
      wag();
      const wagLoop = window.setInterval(() => (mode === 'sit' ? Math.random() < 0.3 && wag() : clearInterval(wagLoop)), 8000);
      next = window.setTimeout(() => {
        clearInterval(wagLoop);
        const r = Math.random();
        legs = 1 + Math.floor(Math.random() * 3); // wander to 1-3 spots before sitting again
        become(r < 0.06 ? 'nap' : r < 0.18 ? 'run' : 'walk');
      }, rand(5, 18) * 1000);
      return;
    }
    // walk (or zoom) to a new spot, a decent distance away
    let target = Math.random();
    if (Math.abs(target - x) < 0.2) target = x > 0.5 ? rand(0, x - 0.2) : rand(x + 0.2, 1);
    facing = target >= x ? 1 : -1;
    const run = m === 'run';
    const px = Math.abs(target - x) * span();
    const speed = (run ? 0.55 : 0.16) * window.innerHeight; // px per second
    const secs = Math.max(0.8, px / speed);
    el.style.setProperty('--walk', `${secs}s`);
    animate('walkA', 'walkB', run ? 90 : 180);
    x = target;
    place();
    next = window.setTimeout(() => {
      legs--;
      if (legs > 0 && !run) become('walk');
      else if (run && Math.random() < 0.5) become('run'); // zoomies go back and forth
      else become('sit');
    }, secs * 1000 + 150);
  }

  function bark(msg: string) {
    if (mode === 'night' && !document.body.classList.contains('peek')) return;
    bubble.textContent = msg ? `WOOF! ${msg}` : 'WOOF!';
    bubble.hidden = false;
    el.classList.remove('hop');
    void el.offsetWidth; // restart the hop animation
    el.classList.add('hop');
    clearTimeout(bubbleTimer);
    bubbleTimer = window.setTimeout(() => (bubble.hidden = true), msg ? 9000 : 2500);
    if (mode === 'nap') become('sit');
  }

  el.addEventListener('click', () => bark(''));
  onAnnounce(bark);
  place();
  become(isNight() ? 'night' : 'sit');

  // Call once a minute: follow night mode.
  return () => {
    const n = isNight();
    if (n && mode !== 'night') {
      bubble.hidden = true;
      become('night');
    } else if (!n && mode === 'night') become('sit');
  };
}
