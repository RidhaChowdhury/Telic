import { useMemo } from 'react';

import { secondCard, usualWorkoutMin, type Focus, type SecondCard } from '@/domain/context';
import { addDays, dayKey } from '@/domain/dates';
import { sumFood, type DayFood, type Profile, type RecoveryCheck, type WorkoutSession } from '@/domain/log';
import { daysWithoutOwnWorkouts } from '@/domain/lifting/summary';
import { foodTarget } from '@/domain/nutrition';
import { dailyPlan, skippedYesterday, type DailyPlan } from '@/domain/plan';
import { pendingQuestion, type CoachQuestion } from '@/domain/questions';
import type { DayKey, DayMetrics, RecoveryResult } from '@/domain/types';
import { sessionMinutes } from '@/domain/workout';

import { useHealth, type HealthExtras } from './HealthContext';
import { useLog } from './LogContext';
import { checkOn, foodOn, openSession, type LogState } from './logStore';

export interface Eaten extends DayFood {
  /** 'telic' when logged here; 'apple-health' when only other apps logged food that day. */
  readonly source: 'telic' | 'apple-health' | 'none';
}

export interface TodayView {
  readonly today: DayKey;
  readonly profile: Profile;
  readonly plan: DailyPlan;
  readonly result: RecoveryResult | null;
  readonly metrics: DayMetrics | null;
  readonly eaten: Eaten;
  readonly check: RecoveryCheck | null;
  readonly open: WorkoutSession | null;
  readonly trainedToday: boolean;
  readonly question: CoachQuestion | null;
  readonly card: SecondCard;
  readonly workoutMin: number | null;
}

/** Apple Health weight wins over the typed-in one: scales are more current than Settings. */
export function effectiveProfile(profile: Profile, extras: HealthExtras): Profile {
  return extras.latestWeight ? { ...profile, weightKg: Math.round(extras.latestWeight.kg * 10) / 10 } : profile;
}

export function eatenOn(log: LogState, extras: HealthExtras, day: DayKey): Eaten {
  const own = sumFood(foodOn(log, day));
  if (own.entries > 0) return { ...own, source: 'telic' };
  const kcal = extras.dietaryKcal.find((d) => d.day === day)?.value ?? 0;
  const protein = extras.dietaryProteinG.find((d) => d.day === day)?.value ?? 0;
  // Never add the two: someone logging in both apps would be counted twice.
  return kcal > 0
    ? { kcal, proteinG: protein, carbsG: 0, fatG: 0, entries: 0, source: 'apple-health' }
    : { ...own, source: 'none' };
}

function trainingMinutesOn(day: DayKey, history: readonly DayMetrics[], sessions: readonly WorkoutSession[]): number {
  const imported = history.find((d) => d.day === day)?.workoutMin ?? 0;
  const native = sessions.filter((s) => s.day === day && s.endedAt).reduce((a, s) => a + sessionMinutes(s), 0);
  return imported + native;
}

export function buildToday(args: {
  now: Date;
  focus: Focus;
  days: readonly DayMetrics[];
  results: readonly RecoveryResult[];
  extras: HealthExtras;
  log: LogState;
  sleepNeedMin: number;
}): TodayView {
  const { now, focus, results, extras, log, sleepNeedMin } = args;
  // A Telic workout and its Apple Health copy count once, here and in everything built from `days`.
  const days = daysWithoutOwnWorkouts(args.days, log.sessions);
  const today = dayKey(now);
  const yesterday = addDays(today, -1);
  const profile = effectiveProfile(log.profile, extras);

  const ate = eatenOn(log, extras, yesterday);
  const yTarget = foodTarget(profile, trainingMinutesOn(yesterday, days, log.sessions), now);
  const overYesterdayKcal = ate.source !== 'none' && yTarget ? Math.round(ate.kcal - yTarget.kcal) : null;

  const plan = dailyPlan({
    today,
    history: days,
    results,
    sessions: log.sessions,
    profile,
    prefs: log.prefs,
    sleepNeedMin,
    overYesterdayKcal,
    now,
  });
  const open = openSession(log);
  const metrics = days.find((d) => d.day === today) ?? null;
  const trainedToday =
    (metrics?.workouts.length ?? 0) > 0 || log.sessions.some((s) => s.day === today && s.endedAt !== null);
  const check = checkOn(log, today);
  // Imported workouts have no time of day, so the usual time comes from Health and Telic's own.
  const timed = log.sessions.filter((s) => !s.importKey);
  const workoutMin = usualWorkoutMin(profile.workoutTime, daysWithoutOwnWorkouts(args.days, timed), timed);

  return {
    today,
    profile,
    plan,
    result: results.find((r) => r.day === today) ?? null,
    metrics,
    eaten: eatenOn(log, extras, today),
    check,
    open,
    trainedToday,
    question: pendingQuestion({
      today,
      prefs: log.prefs,
      skippedYesterday: skippedYesterday(today, results, days, log.sessions),
      overYesterdayKcal,
    }),
    card: secondCard({ now, focus, atGym: false, openSession: open, trainedToday, plan, recovery: check, workoutMin }),
    workoutMin,
  };
}

export function useToday(focus: Focus, now: Date): TodayView {
  const { days, results, extras, settings } = useHealth();
  const { state } = useLog();
  return useMemo(
    () => buildToday({ now, focus, days, results, extras, log: state, sleepNeedMin: settings.sleepNeedMin }),
    [now, focus, days, results, extras, state, settings.sleepNeedMin],
  );
}
