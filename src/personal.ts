import { dayNumber, isoDayNumber } from './time';

// Reminders and birthdays are personal, so they live only in this phone's localStorage
// (never in config, which is served publicly, and never in git). Edited on the phone.

export type Unit = 'day' | 'week' | 'month' | 'year';

export interface Reminder {
  name: string;
  /** First (or only) date, YYYY-MM-DD. Repeats count from here. */
  start: string;
  every?: number;
  /** Leave out for a one-off. */
  unit?: Unit;
  /** Show on the main screen this many days ahead (default 1). */
  leadDays?: number;
  /** Optional short extra, e.g. "$420". */
  note?: string;
}

export interface Birthday {
  name: string;
  /** "MM-DD", or "YYYY-MM-DD" to show the age they turn. */
  date: string;
}

export interface Personal {
  reminders: Reminder[];
  birthdays: Birthday[];
  savedAt?: number;
}

const KEY = 'dash.personal.v1';
const listeners: (() => void)[] = [];
let data: Personal = load();

function load(): Personal {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '') as Personal;
    if (Array.isArray(p.reminders) && Array.isArray(p.birthdays)) return p;
  } catch {
    /* none yet */
  }
  return { reminders: [], birthdays: [] };
}

export const personal = () => data;
export const onPersonal = (fn: () => void) => listeners.push(fn);

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const validIso = (s: string) => ISO.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s);

/** Parse and check pasted JSON. Throws a readable message on the first problem. */
export function parsePersonal(text: string): Personal {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new Error(`Not valid JSON: ${e instanceof Error ? e.message : e}`);
  }
  const o = raw as Partial<Personal>;
  const reminders = o.reminders ?? [];
  const birthdays = o.birthdays ?? [];
  if (!Array.isArray(reminders) || !Array.isArray(birthdays)) throw new Error('"reminders" and "birthdays" must be lists [ ... ]');
  reminders.forEach((r, i) => {
    const at = `Reminder ${i + 1}`;
    if (!r || typeof r.name !== 'string' || !r.name.trim()) throw new Error(`${at}: needs a "name"`);
    if (typeof r.start !== 'string' || !validIso(r.start)) throw new Error(`${at} (${r.name}): "start" must be a date like 2026-12-01`);
    if (r.unit != null && !['day', 'week', 'month', 'year'].includes(r.unit)) throw new Error(`${at} (${r.name}): "unit" must be day, week, month or year`);
    if (r.every != null && !(Number.isInteger(r.every) && r.every >= 1)) throw new Error(`${at} (${r.name}): "every" must be a whole number, 1 or more`);
    if (r.leadDays != null && !(Number.isInteger(r.leadDays) && r.leadDays >= 0)) throw new Error(`${at} (${r.name}): "leadDays" must be 0 or more`);
  });
  birthdays.forEach((b, i) => {
    const at = `Birthday ${i + 1}`;
    if (!b || typeof b.name !== 'string' || !b.name.trim()) throw new Error(`${at}: needs a "name"`);
    const full = typeof b.date === 'string' && b.date.length === 10 ? b.date : `2000-${b.date}`; // 2000 is a leap year
    if (typeof b.date !== 'string' || !validIso(full)) throw new Error(`${at} (${b.name}): "date" must be like 03-21 or 1990-03-21`);
  });
  return { reminders, birthdays };
}

export function savePersonal(p: Personal): void {
  data = { ...p, savedAt: Date.now() };
  localStorage.setItem(KEY, JSON.stringify(data)); // let it throw: the editor shows the error
  listeners.forEach((fn) => fn());
}

// ---- dates ----

const ymd = (dn: number) => {
  const d = new Date(dn * 864e5);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
};
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** Day number of y-m-day, clamping day to the month's length (31st → 30th, 29 Feb → 28th). */
const clamped = (y: number, m: number, day: number) => Date.UTC(y, m - 1, Math.min(day, daysIn(y, m))) / 864e5;

/** Day number of the next occurrence on or after `today`, or null if it's over. */
export function nextReminder(r: Reminder, today = dayNumber()): number | null {
  const start = isoDayNumber(r.start);
  if (start >= today) return start;
  if (!r.unit) return null;
  const every = r.every ?? 1;
  if (r.unit === 'day' || r.unit === 'week') {
    const step = every * (r.unit === 'week' ? 7 : 1);
    return start + Math.ceil((today - start) / step) * step;
  }
  const stepM = every * (r.unit === 'year' ? 12 : 1);
  const s = ymd(start);
  const t = ymd(today);
  let n = Math.max(0, Math.floor(((t.y - s.y) * 12 + (t.m - s.m)) / stepM));
  for (;;) {
    const total = s.m - 1 + n * stepM;
    const dn = clamped(s.y + Math.floor(total / 12), (total % 12) + 1, s.d);
    if (dn >= today) return dn;
    n++;
  }
}

/** Next birthday on or after today, and the age turned if the year is known. */
export function nextBirthday(b: Birthday, today = dayNumber()): { day: number; age: number | null } {
  const parts = b.date.split('-').map(Number);
  const [by, m, d] = parts.length === 3 ? parts : [null, parts[0], parts[1]];
  const y = ymd(today).y;
  let day = clamped(y, m, d);
  if (day < today) day = clamped(y + 1, m, d);
  return { day, age: by ? ymd(day).y - by : null };
}
