import { z } from 'zod';

import { ClockTime, DayKey, Sex, ShortText, SportId, WeightUnit, list } from '../common';

/** In the app today (src/domain/log.ts). Key names cannot change: phones and backups hold them. */
export const Intensity = z.enum(['gentle', 'steady', 'push']);

export const Profile = z
  .object({
    sex: Sex.nullable(),
    birthYear: z.number().int().min(1900).max(2100).nullable(),
    heightCm: z.number().min(50).max(260).nullable(),
    weightKg: z.number().min(20).max(400).nullable(),
    targetWeightKg: z.number().min(20).max(400).nullable(),
    goal: z.enum(['lose', 'maintain', 'gain']),
    intensity: Intensity,
    /** Superseded by the `sports` record. Kept so old records load. */
    focus: z.enum(['lifting', 'running', 'hybrid', 'general']),
    activity: z.enum(['low', 'moderate', 'high']),
    weightUnit: WeightUnit,
    workoutTime: ClockTime.nullable(),
    notificationsPerDay: z.number().int().min(0).max(3),
    waterTargetMl: z.number().min(0).max(10000),
    /** Under 18 or pregnant: weight and calorie targets stay off everywhere, the coach included. */
    noLossTargets: z.boolean(),
    // The full birth date stays in the phone's kv table. Only the year is in this record.
  })
  .meta({ id: 'Profile' });

/** What to get better at in one sport. */
export const SportAim = z
  .object({
    kind: z.enum(['grade', 'often', 'far', 'fast', 'minutes', 'date', 'strong', 'muscle', 'support', 'fun']),
    value: z.number().nullable(),
    unit: z.string().max(20).nullable(),
    by: DayKey.nullable(),
  })
  .meta({ id: 'SportAim' });

/** Your sports, main one first. One record, because its order is the point. From sports/SPEC.md. */
export const SportList = z
  .object({
    sports: list(
      z.object({
        id: SportId,
        name: z.string().min(1).max(24),
        aim: SportAim.nullable(),
        /** 0 Monday to 6 Sunday: days the plan never moves */ fixedDays: list(z.number().int().min(0).max(6), 7),
      }),
      12,
    ),
  })
  .meta({ id: 'SportList' });

/** What the rule-based coach learned by asking. The AI coach has its own CoachPrefs. */
export const LearnedPrefs = z
  .object({
    onSkippedWorkout: z.enum(['push', 'adjust']).nullable(),
    onMissedFood: z.enum(['tighten', 'let-go']).nullable(),
    snoozed: z.record(z.string().max(60), DayKey).readonly(),
  })
  .meta({ id: 'LearnedPrefs' });

/** One changed setting. The keys, types and defaults are in settings.ts. */
export const SettingValue = z
  .object({
    value: z.union([z.string().max(500), z.number(), z.boolean(), list(z.union([z.string().max(200), z.number()]), 100)]),
  })
  .meta({ id: 'SettingValue' });

/**
 * How the figure looks. Release 1.2. Skin and headwear can suggest ethnicity or religion, so this is
 * never logged, never given to the coach, and only friends the person chose see it.
 */
export const FigureLook = z
  .object({
    build: z.enum(['male', 'female', 'neutral']),
    /** plain = a standard shape for the height. Forced when weight is hidden or in pregnancy. */
    shape: z.enum(['mine', 'plain']),
    withFriends: z.boolean(),
    look: z.partialRecord(
      z.enum([
        'skin',
        'hair',
        'hairColor',
        'beard',
        'cover',
        'glasses',
        'top',
        'topColor',
        'bottom',
        'bottomColor',
        'shoes',
        'shoeColor',
        'aid',
        'eyes',
      ]),
      ShortText.nullable(),
    ),
  })
  .meta({ id: 'FigureLook' });
