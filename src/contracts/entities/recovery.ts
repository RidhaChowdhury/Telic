import { z } from 'zod';

import { ClockTime, Count, DayKey, Grams, IsoTime, Kcal, RecordId, ShortText, list } from '../common';

export const RecoveryCheck = z
  .object({
    day: DayKey,
    viewedAt: IsoTime.nullable(),
    /** 1 rough to 5 great. */
    feel: z.number().int().min(1).max(5).nullable(),
    /** Superseded by WaterEntry; the phone migration turns it into one entry. */
    waterMl: z.number().min(0).max(20000),
  })
  .meta({ id: 'RecoveryCheck' });

/** What a day came to, worked out on the phone. The coach reads this, never readings. */
export const DaySummary = z
  .object({
    day: DayKey,
    score: z.number().min(0).max(100).nullable(),
    band: z.enum(['push', 'maintain', 'recover']).nullable(),
    confidence: z.enum(['full', 'partial', 'calibrating', 'none']),
    hrvMs: z.number().min(0).max(500).nullable(),
    /** The two are never compared with each other. */
    hrvKind: z.enum(['sdnn', 'rmssd']).nullable(),
    restingHr: z.number().min(20).max(200).nullable(),
    steps: Count.nullable(),
    activeKcal: Kcal.nullable(),
    trainedMin: z.number().min(0).max(1440),
    /** Sum of minutes x effort over the day's sessions. */
    load: z.number().min(0).nullable(),
    kcal: Kcal.nullable(),
    proteinG: Grams.nullable(),
    waterMl: z.number().min(0).nullable(),
  })
  .meta({ id: 'DaySummary' });

/** One night. Stages are minutes after `start`, so a night is a few hundred bytes. */
export const Night = z
  .object({
    day: DayKey,
    start: IsoTime,
    end: IsoTime,
    asleepMin: z.number().min(0).max(1440),
    inBedMin: z.number().min(0).max(1440),
    source: ShortText,
    stages: list(z.object({ at: Count, min: Count, stage: z.enum(['inBed', 'asleep', 'awake', 'core', 'deep', 'rem']) }), 400),
  })
  .meta({ id: 'Night' });

/** A workout another app or a Watch put in Apple Health. */
export const HealthWorkout = z
  .object({
    id: RecordId,
    day: DayKey,
    start: IsoTime,
    end: IsoTime,
    /** Apple's workout type name, e.g. "climbing". */
    activity: ShortText,
    minutes: z.number().min(0).max(1440),
    kcal: Kcal.nullable(),
    distanceKm: z.number().min(0).nullable(),
    avgHr: z.number().min(20).max(260).nullable(),
    source: ShortText,
  })
  .meta({ id: 'HealthWorkout' });

export const BodyMeasure = z
  .object({
    id: RecordId,
    kind: z.enum(['weight', 'body-fat', 'waist', 'neck', 'shoulders', 'chest', 'hips', 'thigh', 'calf', 'arm']),
    day: DayKey,
    at: IsoTime,
    /** kg, cm or percent, by kind. */
    value: z.number().positive().max(700),
    source: z.enum(['typed', 'apple-health']),
  })
  .meta({ id: 'BodyMeasure' });

const Range = z.object({ low: z.number().min(0).max(400), high: z.number().min(0).max(400) });

export const GoalRecord = z
  .object({
    id: RecordId,
    direction: z.enum(['lose', 'recomp', 'maintain', 'maingain', 'gain', 'dirty']),
    startedOn: DayKey,
    /** Null = the goal in force. Only one may be open. */
    endedOn: DayKey.nullable(),
    startWeightKg: z.number().min(20).max(400).nullable(),
    /** Where to land. Null for recomp and maingain, or when the person would rather not say. */
    landKg: Range.nullable(),
    /** lose, gain, dirty: percent of body weight a week. recomp, maingain: percent of energy use. */
    pace: Range.nullable(),
    watch: list(z.enum(['strength', 'waist', 'weight', 'photo']), 4),
    /** A two-week hold after every 8 weeks of a longer cut. */
    holds: z.boolean(),
    /** One line per sport, main sport first. */
    better: list(z.object({ sportId: z.string().max(40), text: ShortText, by: DayKey.nullable() }), 20),
  })
  .refine((g) => !g.landKg || g.landKg.low <= g.landKg.high, { message: 'low is above high', path: ['landKg'] })
  .refine((g) => !(g.direction === 'lose' && g.pace && g.pace.high > 1), { message: 'never more than 1% a week', path: ['pace'] })
  .meta({ id: 'GoalRecord' });

/** The highest of resting energy, 1,500 kcal for men and 1,200 for women. Sex unknown: the higher one. */
export const leastKcal = (b: { sex: 'male' | 'female' | null; restingKcal: number | null }) =>
  Math.max(b.sex === 'female' ? 1200 : 1500, b.restingKcal ?? 0);

/**
 * The day's food target. It carries what its floor was worked out from, so the phone and the server
 * can both refuse one that is too low without knowing anything else about the person.
 */
export const FoodTarget = z
  .object({
    from: DayKey,
    kcal: Kcal,
    proteinG: Grams,
    carbsG: Grams,
    fatG: Grams,
    /** Added to or taken off the goal's number by Monday check-ins, 100 at a time. */
    adjustKcal: z.number().int().min(-1000).max(1000),
    basis: z.object({ sex: z.enum(['male', 'female']).nullable(), restingKcal: Kcal.nullable() }),
  })
  .refine((t) => t.kcal >= leastKcal(t.basis), { message: 'under the calorie floor', path: ['kcal'] })
  .meta({ id: 'FoodTarget' });

/** Something the plan has to work around. Free on every plan. */
export const Situation = z
  .object({
    id: RecordId,
    kind: z.enum(['hurting', 'sick', 'travel', 'short-on-time']),
    from: DayKey,
    until: DayKey.nullable(),
    /** hurting: body part ids. travel: "hotel" or "none". */
    detail: list(ShortText, 10),
    minutes: z.number().int().min(5).max(180).nullable(),
  })
  .meta({ id: 'Situation' });

/** A reminder the person asked for. It is one of the day's three notifications. */
export const Reminder = z
  .object({
    id: RecordId,
    text: z.string().min(1).max(60),
    day: DayKey,
    time: ClockTime,
    state: z.enum(['set', 'sent', 'cancelled']),
  })
  .meta({ id: 'Reminder' });
