import '@fontsource/press-start-2p/latin-400.css';
import '@fontsource/vt323/latin-400.css';
import './styles.css';
import { loadConfig } from './config';
import { startWeather, refreshWeather } from './weatherStore';
import { startLocation } from './location';
import { setupDisplay, setupScreens, updateNight } from './display';
import { mountClock } from './widgets/clock';
import { mountWeather } from './widgets/weather';
import { mountSun } from './widgets/sun';
import { mountUv } from './widgets/uv';
import { mountCountdown } from './widgets/countdown';
import { mountWear } from './widgets/wear';
import { mountActivity } from './widgets/activity';
import { mountTodo } from './widgets/todo';
import { mountPomodoro } from './widgets/pomodoro';
import { startMarine } from './marineStore';
import { mountHome } from './widgets/home';
import { mountCafe } from './widgets/cafe';
import { mountToday } from './widgets/today';
import { mountMusic } from './widgets/music';
import { mountQuakes } from './widgets/quakes';
import { mountAurora } from './widgets/aurora';
import { mountDog } from './widgets/dog';
import { mountAlerts } from './alerts';
import { isNightNow } from './display';
import { zoned } from './time';

// Installable app + starts offline. Only in the built site: in dev it would cache stale code.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('service worker', e));
}

await loadConfig();

const $ = (id: string) => document.getElementById(id)!;

const clock = mountClock($('clock'));
const countdown = mountCountdown($('countdown'));
const activity = mountActivity($('activity'));
const weatherWidgets: (() => void)[] = [mountWeather($('weather')), mountSun($('sun')), mountUv($('uv')), mountWear($('wear')), activity];
const todo = mountTodo($('todo'));
const chip = document.createElement('div');
chip.className = 'focus-chip';
chip.hidden = true;
$('clock').append(chip);
const pomodoro = mountPomodoro($('pomodoro'), chip);
const due = document.createElement('div');
due.className = 'due';
due.hidden = true;
$('clock').append(due);
const home = mountHome($('reminders'), $('birthdays'), due);
const next = document.createElement('div');
next.className = 'next-up';
next.hidden = true;
$('clock').append(next);
const today = mountToday($('calendar'), $('email'), $('shopping'), next);
const nowPlaying = document.createElement('div');
nowPlaying.className = 'now-playing';
nowPlaying.hidden = true;
$('clock').append(nowPlaying);
const music = mountMusic($('music'), nowPlaying);
const alertLine = document.createElement('div');
alertLine.className = 'alert-line';
alertLine.hidden = true;
$('clock').append(alertLine);
mountAlerts(alertLine);
const quakes = mountQuakes($('quakes'));
const aurora = mountAurora($('aurora'));

// The dog walks along the top of the bottom row of panels on the main screen.
const mainScreen = document.querySelector<HTMLElement>('.screen-main')!;
const bottomRow = document.querySelector<HTMLElement>('.screen-main .bottom')!;
const dogLine = () => mainScreen.style.setProperty('--dog-y', `${bottomRow.offsetTop}px`);
dogLine();
window.addEventListener('resize', dogLine);
const dog = mountDog(mainScreen, isNightNow);
const cafe = mountCafe($('cafe'));

const renderWeather = () => weatherWidgets.forEach((w) => w());
const everyMinute = () => {
  updateNight();
  countdown();
  todo();
  home();
  today();
  quakes();
  dog();
  dogLine();
  cafe();
  renderWeather(); // "now" moves through the hourly data even without a new fetch
};

setupDisplay();
setupScreens();
clock();
everyMinute();
startLocation(refreshWeather); // before weather, so the first fetch uses the saved position
weatherWidgets.push(aurora); // clouds and sun times
startWeather(renderWeather);
startMarine(activity);

let lastMinute = -1;
setInterval(() => {
  clock();
  pomodoro();
  music();
  const m = zoned(new Date()).min;
  if (m !== lastMinute) {
    lastMinute = m;
    everyMinute();
  }
}, 1000);
