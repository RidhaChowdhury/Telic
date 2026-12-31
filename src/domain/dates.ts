import type { DayKey } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

/** Local-time calendar day of a Date. */
export function dayKey(d: Date): DayKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight at the start of the day. */
export function startOfDay(key: DayKey): Date {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

export function addDays(key: DayKey, n: number): DayKey {
  const d = startOfDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

// Made once: a formatter for each bar of a chart froze Progress. In UTC, so a phone that travels still names the right day.
const SHORT_DAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

/** "Wed, Dec 16" */
export function shortDay(key: DayKey): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return SHORT_DAY.format(Date.UTC(y, m - 1, d));
}

/** Inclusive list of days from `from` to `to`. */
export function daysBetween(from: DayKey, to: DayKey): DayKey[] {
  const out: DayKey[] = [];
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(k);
  return out;
}

/**
 * Sleep belongs to the day you wake up on. Anything that starts at or after
 * 18:00 counts toward the next day; shifting by 6 hours does that cleanly.
 */
export function nightKeyFor(start: Date): DayKey {
  return dayKey(new Date(start.getTime() + 6 * 3600_000));
}

export function minutesBetween(a: Date, b: Date): number {
  return (b.getTime() - a.getTime()) / 60_000;
}

/** "7h 05m" */
export function formatDuration(min: number): string {
  const total = Math.round(min);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}h ${pad(m)}m`;
}

/** "22:45" in local time. */
export function formatClock(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
