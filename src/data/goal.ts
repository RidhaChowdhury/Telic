import AsyncStorage from '@react-native-async-storage/async-storage';
import type { z } from 'zod';

import { SportList } from '@/contracts/entities/profile';
import { FoodTarget, GoalRecord } from '@/contracts/entities/recovery';
import { WeekPattern } from '@/contracts/entities/training';

import type { LogState } from './logModel';

/**
 * The goal and what is set with it, as records of the log: the goal itself, the day's food target, the usual week and the
 * list of sports. And the goal setup somebody left half way, which is kept beside the log until it is set.
 */
export type Goal = Readonly<z.infer<typeof GoalRecord>>;
export type Target = Readonly<z.infer<typeof FoodTarget>>;
export type Week = Readonly<z.infer<typeof WeekPattern>>;
export type Sports = Readonly<z.infer<typeof SportList>>;

type Records = Pick<LogState, 'loose'>;

/** A record that does not have the shape it should is treated as not there, so a damaged one cannot set a target. */
const read = <T>(schema: z.ZodType<T>, body: unknown): T | null => {
  const parsed = schema.safeParse(body);
  return parsed.success ? parsed.data : null;
};

/** Every goal that has not ended, the newest first. More than one is a fault that the next goal set here mends. */
export function openGoals({ loose }: Records): Goal[] {
  return Object.keys(loose)
    .filter((id) => id.startsWith('goal:'))
    .flatMap((id) => read(GoalRecord, loose[id]) ?? [])
    .filter((g) => g.endedOn === null)
    .sort((a, b) => (a.startedOn === b.startedOn ? (a.id < b.id ? 1 : -1) : a.startedOn < b.startedOn ? 1 : -1));
}
export const goalInForce = (log: Records): Goal | null => openGoals(log)[0] ?? null;
export const targetInForce = ({ loose }: Records): Target | null => read(FoodTarget, loose.target);
export const usualWeek = ({ loose }: Records): Week | null => read(WeekPattern, loose.week);
export const sportList = ({ loose }: Records): Sports | null => read(SportList, loose.sports);

/**
 * What to put in the log for a new goal: every other goal ends that day, so one is in force. A part that is `undefined`
 * stays as it is, a target or a week that is null goes.
 */
export function goalRecords(
  log: Records,
  next: { goal: Goal | null; target?: Target | null; week?: Week | null; sports?: Sports },
  today: string,
): Record<string, unknown> {
  const bodies: Record<string, unknown> = {};
  for (const open of openGoals(log)) bodies[`goal:${open.id}`] = { ...open, endedOn: today };
  if (next.goal) bodies[`goal:${next.goal.id}`] = next.goal;
  if (next.target !== undefined) bodies.target = next.target ?? undefined;
  if (next.week !== undefined) bodies.week = next.week ?? undefined;
  if (next.sports !== undefined) bodies.sports = next.sports;
  return bodies;
}

/** Whether a goal, a target and a week have the shape the log and the server take. Anything else is not stored. */
export const fitsRecords = (r: { goal: unknown; target?: unknown; week?: unknown; sports?: unknown }) =>
  GoalRecord.safeParse(r.goal).success &&
  (r.target == null || FoodTarget.safeParse(r.target).success) &&
  (r.week == null || WeekPattern.safeParse(r.week).success) &&
  (r.sports == null || SportList.safeParse(r.sports).success);

const DRAFT_KEY = 'telic.goal.setup.v1';

/** The setup left half way, as it was saved, or null. What it holds is checked by the one who reads it. */
export async function loadSetup(): Promise<unknown> {
  try {
    const raw = await AsyncStorage.getItem(DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    // A setup that cannot be read is started again. Nothing of the log is in it.
    return null;
  }
}
export const saveSetup = (setup: unknown) =>
  (setup === null ? AsyncStorage.removeItem(DRAFT_KEY) : AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(setup))).catch(() => {});
