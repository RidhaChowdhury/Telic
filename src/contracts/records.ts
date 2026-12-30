import type { z } from 'zod';

import type { Release } from './common';
import type { ConsentKind } from './consent';
import { CoachMemory, CoachMessage, CoachPrefs, CoachSummary, PlanChange } from './entities/coach';
import { Bottle, FoodEntry, OwnFood, WaterEntry } from './entities/food';
import { Medicine, MedicineLog, ProgressPhoto, Route } from './entities/later';
import { Gym } from './entities/places';
import { FigureLook, LearnedPrefs, Profile, SettingValue, SportList } from './entities/profile';
import {
  BodyMeasure,
  DaySummary,
  FoodTarget,
  GoalRecord,
  HealthWorkout,
  Night,
  RecoveryCheck,
  Reminder,
  Situation,
} from './entities/recovery';
import {
  DayChoice,
  Exercise,
  LiftingSettings,
  PlannedSession,
  Program,
  Routine,
  SessionRecord,
  SetRecord,
  WeekPattern,
} from './entities/training';

/**
 * Every record Telic keeps, on the phone and on the server. One table on each side holds them all
 * (see db/), so adding a kind is one line here and no migration.
 */
export interface RecordKind {
  readonly schema: z.ZodType;
  /** The prefix of its criteria in acceptance.json. */
  readonly feature: string;
  readonly release: Release;
  /** The yes it needs before it may leave the phone. */
  readonly consent: ConsentKind;
  /** May a coach tool return it? `false` is enforced by a test over every tool. */
  readonly coach: boolean;
  /** Fields copied into columns so lists can be found without reading JSON. */
  readonly day?: string;
  readonly at?: string;
  readonly parent?: string;
  /** Only one per person: its id is the kind itself. */
  readonly single?: true;
  /** In use by the installed app, so its name and old shape must keep working. */
  readonly inUse?: true;
}

const k = <T extends Record<string, RecordKind>>(kinds: T) => kinds;

export const RECORDS = k({
  profile: { schema: Profile, feature: 'ONB', release: 'R1', consent: 'body', coach: true, single: true, inUse: true },
  prefs: { schema: LearnedPrefs, feature: 'TODAY', release: 'R1', consent: 'training', coach: true, single: true, inUse: true },
  lifting: {
    schema: LiftingSettings,
    feature: 'LIFT',
    release: 'R1',
    consent: 'training',
    coach: true,
    single: true,
    inUse: true,
  },
  sports: { schema: SportList, feature: 'SPORT', release: 'R1', consent: 'training', coach: true, single: true },
  setting: { schema: SettingValue, feature: 'SET', release: 'R1', consent: 'training', coach: true },

  session: {
    schema: SessionRecord,
    feature: 'LIFT',
    release: 'R1',
    consent: 'training',
    coach: true,
    day: 'day',
    at: 'startedAt',
    inUse: true,
  },
  set: { schema: SetRecord, feature: 'LIFT', release: 'R1', consent: 'training', coach: true, parent: 'sessionId' },
  routine: { schema: Routine, feature: 'PLAN', release: 'R1', consent: 'training', coach: true, inUse: true },
  program: { schema: Program, feature: 'PLAN', release: 'R1', consent: 'training', coach: true, inUse: true },
  exercise: { schema: Exercise, feature: 'LIFT', release: 'R1', consent: 'training', coach: true, inUse: true },
  week: { schema: WeekPattern, feature: 'PLAN', release: 'R1', consent: 'training', coach: true, single: true },
  planned: { schema: PlannedSession, feature: 'PLAN', release: 'R1', consent: 'training', coach: true, day: 'day' },
  day_choice: { schema: DayChoice, feature: 'TODAY', release: 'R1', consent: 'training', coach: true, day: 'day' },
  reminder: { schema: Reminder, feature: 'COACH', release: 'R1', consent: 'training', coach: true, day: 'day' },
  situation: { schema: Situation, feature: 'COACH', release: 'R1', consent: 'training', coach: true, day: 'from' },
  change: { schema: PlanChange, feature: 'COACH', release: 'R1', consent: 'training', coach: true, at: 'at' },
  health_workout: {
    schema: HealthWorkout,
    feature: 'SPORT',
    release: 'R1',
    consent: 'training',
    coach: true,
    day: 'day',
    at: 'start',
  },

  food: { schema: FoodEntry, feature: 'FOOD', release: 'R1', consent: 'food', coach: true, day: 'day', at: 'at', inUse: true },
  own_food: { schema: OwnFood, feature: 'FOOD', release: 'R1', consent: 'food', coach: true },
  target: { schema: FoodTarget, feature: 'GOAL', release: 'R1', consent: 'food', coach: true, single: true, day: 'from' },
  water: { schema: WaterEntry, feature: 'WATER', release: 'R1', consent: 'food', coach: true, day: 'day', at: 'at' },
  bottle: { schema: Bottle, feature: 'WATER', release: 'R1', consent: 'food', coach: false },

  check: { schema: RecoveryCheck, feature: 'REC', release: 'R1', consent: 'recovery', coach: true, day: 'day', inUse: true },
  day: { schema: DaySummary, feature: 'REC', release: 'R1', consent: 'recovery', coach: true, day: 'day' },
  night: { schema: Night, feature: 'REC', release: 'R1', consent: 'recovery', coach: true, day: 'day', at: 'start' },
  measure: { schema: BodyMeasure, feature: 'WATER', release: 'R1', consent: 'body', coach: true, day: 'day', at: 'at' },
  goal: { schema: GoalRecord, feature: 'GOAL', release: 'R1', consent: 'body', coach: true, day: 'startedOn' },

  coach_prefs: { schema: CoachPrefs, feature: 'COACH', release: 'R1', consent: 'training', coach: true, single: true },
  coach_memory: { schema: CoachMemory, feature: 'COACH', release: 'R1', consent: 'training', coach: true, at: 'createdAt' },
  coach_summary: { schema: CoachSummary, feature: 'COACH', release: 'R1', consent: 'training', coach: true, single: true },
  coach_message: { schema: CoachMessage, feature: 'COACH', release: 'R1', consent: 'training', coach: true, at: 'at' },

  gym: { schema: Gym, feature: 'GYM', release: 'R1', consent: 'places', coach: true },
  figure: { schema: FigureLook, feature: 'AVA', release: 'R1.2', consent: 'body', coach: false, single: true },
  route: { schema: Route, feature: 'RUN', release: 'R1.2', consent: 'location', coach: false },
  photo: { schema: ProgressPhoto, feature: 'PROG', release: 'LATER', consent: 'photos', coach: false, day: 'day', at: 'at' },
  medicine: { schema: Medicine, feature: 'GLP', release: 'HELD', consent: 'medicine', coach: false },
  medicine_log: {
    schema: MedicineLog,
    feature: 'GLP',
    release: 'HELD',
    consent: 'medicine',
    coach: false,
    day: 'day',
    at: 'at',
    parent: 'medicineId',
  },
});

export type Kind = keyof typeof RECORDS;
export const KINDS = Object.keys(RECORDS) as [Kind, ...Kind[]];
export type BodyOf<K extends Kind> = z.infer<(typeof RECORDS)[K]['schema']>;

export const isKind = (x: string): x is Kind => Object.hasOwn(RECORDS, x);

/** The id on the wire: "food:mjr1k2", or just "profile" for a kind there is one of. */
export const syncId = (kind: Kind, id: string) => (kind === id ? kind : `${kind}:${id}`);

/** Splits at the first colon only, so an id may contain one. Null for a kind this version does not know. */
export function readSyncId(s: string): { kind: Kind; id: string } | null {
  const i = s.indexOf(':');
  const kind = i < 0 ? s : s.slice(0, i);
  const id = i < 0 ? s : s.slice(i + 1);
  return isKind(kind) && id.length > 0 ? { kind, id } : null;
}

/**
 * Checks a body without changing it. Bodies are stored as they came, so a field written by a newer
 * app is kept, not stripped. Returns the path of the first problem, never the value.
 */
export function checkBody(kind: Kind, body: unknown): { ok: true } | { ok: false; field: string } {
  const r = (RECORDS[kind].schema as z.ZodType).safeParse(body);
  return r.success ? { ok: true } : { ok: false, field: r.error.issues[0]?.path.map(String).join('.') || '(body)' };
}
