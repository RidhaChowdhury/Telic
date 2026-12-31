import { startOfDay } from '../dates';
import type { WorkoutSession } from '../log';
import type { DayKey } from '../types';
import { workSets } from './progression';
import { normalName } from './session';

/** "2026-11" */
export type MonthKey = string;

export const monthOf = (day: DayKey): MonthKey => day.slice(0, 7);

export function shiftMonth(month: MonthKey, by: number): MonthKey {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const at = y * 12 + (m - 1) + by;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`;
}

// In UTC, so a phone that travels still names the right month and day.
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const LONG_DAY = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
/** "November 2026" */
export const monthName = (month: MonthKey): string => MONTH.format(Date.parse(`${month}-01T00:00:00Z`));
/** "Friday, November 14" */
export const longDay = (day: DayKey): string => LONG_DAY.format(Date.parse(`${day}T00:00:00Z`));

/** Finished lifting workouts, the newest first. */
export const liftWorkouts = (sessions: readonly WorkoutSession[]): WorkoutSession[] =>
  sessions
    .filter((s) => s.kind === 'lift' && s.endedAt !== null)
    .sort((a, b) => b.day.localeCompare(a.day) || b.startedAt.localeCompare(a.startedAt));

export interface MonthDay {
  readonly day: DayKey;
  /** The newest first. */
  readonly workouts: readonly WorkoutSession[];
}

/** Monday to Sunday, a week in a row. Null: the day belongs to another month. */
export function monthWeeks(workouts: readonly WorkoutSession[], month: MonthKey): (MonthDay | null)[][] {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const days = new Date(y, m, 0).getDate();
  const before = (startOfDay(`${month}-01`).getDay() + 6) % 7;
  const cells: (MonthDay | null)[] = Array.from({ length: Math.ceil((before + days) / 7) * 7 }, (_, i) => {
    const n = i - before + 1;
    if (n < 1 || n > days) return null;
    const day = `${month}-${String(n).padStart(2, '0')}`;
    return { day, workouts: workouts.filter((s) => s.day === day) };
  });
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** Where History opens: this month, or the last one with a workout, so it never opens on an empty page. */
export function openingMonth(workouts: readonly WorkoutSession[], today: DayKey): MonthKey {
  const days = workouts.map((s) => s.day).filter((d) => d <= today);
  return monthOf(days.reduce((a, b) => (a > b ? a : b), days[0] ?? today));
}

export interface LiftDone {
  readonly name: string;
  readonly exerciseId?: string;
  /** Workouts it was done in. */
  readonly times: number;
  readonly last: DayKey;
}

/** Every lift with a done set, the one done last first. A lift from before it had an id is the one of the same name. */
export function liftsDone(workouts: readonly WorkoutSession[]): LiftDone[] {
  const out: { name: string; exerciseId?: string; times: number; last: DayKey; seen: string }[] = [];
  const known = new Map<string, (typeof out)[number]>();
  for (const s of liftWorkouts(workouts)) {
    for (const e of s.exercises) {
      if (!workSets(e.sets).some((x) => x.done)) continue;
      const name = `name:${normalName(e.name)}`;
      const byName = known.get(name);
      const both = byName?.exerciseId && e.exerciseId && byName.exerciseId !== e.exerciseId;
      const found = (e.exerciseId ? known.get(`id:${e.exerciseId}`) : undefined) ?? (both ? undefined : byName);
      const lift = found ?? { name: e.name, exerciseId: e.exerciseId, times: 0, last: s.day, seen: '' };
      if (!found) out.push(lift);
      lift.exerciseId ??= e.exerciseId;
      if (lift.seen !== s.id) lift.times++;
      lift.seen = s.id;
      if (lift.exerciseId) known.set(`id:${lift.exerciseId}`, lift);
      if (!byName) known.set(name, lift);
    }
  }
  return out.map(({ seen: _, ...lift }) => lift);
}
