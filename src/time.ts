import { cfg } from './config';

// All display is in the configured timezone, whatever the phone itself is set to.

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(opts: Intl.DateTimeFormatOptions, tz = cfg().location.timezone): Intl.DateTimeFormat {
  const key = tz + JSON.stringify(opts);
  let f = cache.get(key);
  if (!f) cache.set(key, (f = new Intl.DateTimeFormat('en-NZ', { timeZone: tz, ...opts })));
  return f;
}

function parts(d: Date, opts: Intl.DateTimeFormatOptions, tz?: string): Record<string, string> {
  const p: Record<string, string> = {};
  for (const x of fmt(opts, tz).formatToParts(d)) p[x.type] = x.value;
  return p;
}

export interface Zoned { y: number; m: number; d: number; h: number; min: number }

export function zoned(d: Date): Zoned {
  const p = parts(d, { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, min: +p.minute };
}

export const pad = (n: number) => String(n).padStart(2, '0');

/** Days since epoch for the local calendar date: subtract two to get whole days between dates. */
export function dayNumber(d: Date = new Date()): number {
  const z = zoned(d);
  return Date.UTC(z.y, z.m - 1, z.d) / 864e5;
}

/** "2026-12-13" -> day number (same scale as dayNumber). */
export function isoDayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 864e5;
}

export function minutesOfDay(d: Date = new Date()): number {
  const z = zoned(d);
  return z.h * 60 + z.min;
}

/** "22:00" -> 1320 */
export const parseHM = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + (m || 0);
};

/** Clock face: "07:42" (24h) or "7:42" (12h). */
export function clockTime(d: Date): string {
  const z = zoned(d);
  return cfg().clock24h ? `${pad(z.h)}:${pad(z.min)}` : `${z.h % 12 || 12}:${pad(z.min)}`;
}

/** Short time for labels: "05:46" or "5:46am". */
export function hm(d: Date): string {
  const z = zoned(d);
  if (cfg().clock24h) return `${pad(z.h)}:${pad(z.min)}`;
  return `${z.h % 12 || 12}:${pad(z.min)}${z.h < 12 ? 'am' : 'pm'}`;
}

/** Hour label: "15:00" or "3pm". */
export function hourLabel(d: Date): string {
  const z = zoned(d);
  return cfg().clock24h ? `${pad(z.h)}:00` : `${z.h % 12 || 12}${z.h < 12 ? 'am' : 'pm'}`;
}

/** "Sunday 29 November" */
export function longDate(d: Date): string {
  const p = parts(d, { weekday: 'long', day: 'numeric', month: 'long' });
  return `${p.weekday} ${p.day} ${p.month}`;
}

/** Short weekday in local time: "Sat" */
export const weekdayShort = (d: Date) => parts(d, { weekday: 'short' }).weekday;

/** "2026-12-13" -> "Sun 13 Dec" (a calendar date, so formatted in UTC to avoid shifting). */
export function isoDateLabel(iso: string): string {
  const p = parts(new Date(isoDayNumber(iso) * 864e5), { weekday: 'short', day: 'numeric', month: 'short' }, 'UTC');
  return `${p.weekday} ${p.day} ${p.month}`;
}

/** 53700s -> "14h 55m" */
export function duration(seconds: number): string {
  const m = Math.round(seconds / 60);
  return `${Math.floor(m / 60)}h ${pad(m % 60)}m`;
}

/** Day number -> "Today", "Tomorrow", "Fri" (within a week) or "Fri 12 Dec". */
export function dayLabel(dn: number, today = dayNumber()): string {
  const diff = dn - today;
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  const p = parts(new Date(dn * 864e5), { weekday: 'short', day: 'numeric', month: 'short' }, 'UTC');
  return diff > 1 && diff < 7 ? p.weekday : `${p.weekday} ${p.day} ${p.month}`;
}
