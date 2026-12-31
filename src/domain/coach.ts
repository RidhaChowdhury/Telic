import { median } from './baseline';
import { formatClock, formatDuration, startOfDay } from './dates';
import type { DayMetrics, RecoveryResult, Settings } from './types';

/**
 * Coaching is deterministic and rule-based on purpose: every line cites the
 * number that triggered it, so you can check it and argue with it. The voice
 * is direct: tell you what to do, give the reason in one clause, no padding.
 */

export type Priority = 'critical' | 'warn' | 'info';

export interface CoachLine {
  readonly id: string;
  readonly priority: Priority;
  readonly text: string;
}

export interface Directive {
  /** One-line call for the day. */
  readonly call: string;
  /** What the call means for training, concretely. */
  readonly training: string;
  readonly lines: readonly CoachLine[];
}

const pct = (x: number) => `${Math.abs(Math.round(x * 100))}%`;
const PRIORITY_ORDER: Record<Priority, number> = { critical: 0, warn: 1, info: 2 };
const MAX_LINES = 4;

/** Acute (7-day) vs chronic (28-day weekly average) workout minutes. */
export function loadRatio(history: readonly DayMetrics[]): { acuteMin: number; chronicWeeklyMin: number; ratio: number | null } {
  const last28 = history.slice(-28);
  const acuteMin = history.slice(-7).reduce((a, d) => a + d.workoutMin, 0);
  const chronicWeeklyMin = (last28.reduce((a, d) => a + d.workoutMin, 0) / Math.max(1, last28.length)) * 7;
  // Below ~1 hour a week of training the ratio is noise.
  const ratio = chronicWeeklyMin >= 60 ? acuteMin / chronicWeeklyMin : null;
  return { acuteMin, chronicWeeklyMin, ratio };
}

/**
 * Bedtime that hits the sleep target given your usual wake time, with 20 min
 * to fall asleep. Uses the median wake time of the last 14 nights.
 */
export function targetBedtime(history: readonly DayMetrics[], settings: Settings): Date | null {
  const wakes = history.slice(-14).flatMap((d) => (d.sleep ? [d.sleep.end.getHours() * 60 + d.sleep.end.getMinutes()] : []));
  if (wakes.length < 3) return null;
  const wakeMin = median(wakes);
  let bedMin = wakeMin - settings.sleepNeedMin - 20;
  bedMin = ((bedMin % 1440) + 1440) % 1440;
  // Only the time of day is read, so any day does: the latest one known.
  const d = startOfDay(history.at(-1)!.day);
  d.setHours(Math.floor(bedMin / 60), Math.round(bedMin % 60), 0, 0);
  return d;
}

function callFor(r: RecoveryResult): Pick<Directive, 'call' | 'training'> {
  if (r.score === null) {
    return r.confidence === 'calibrating'
      ? { call: 'Calibrating.', training: 'Need 7 nights of data to set your baseline. Wear your watch to bed.' }
      : { call: 'No data for last night.', training: 'Nothing to score. Check that your watch synced to Apple Health.' };
  }
  switch (r.band) {
    case 'push':
      return { call: 'Go hard today.', training: 'You are recovered. Good day for the hardest session of your week.' };
    case 'maintain':
      return { call: 'Train, but cap it.', training: 'Zone 2 or technique work, 60 minutes max. No intervals, no max lifts.' };
    case 'recover':
    default:
      return {
        call: 'Rest day.',
        training: 'No hard training. A 20-30 minute walk is the ceiling. Sleep is the priority tonight.',
      };
  }
}

export function coach(history: readonly DayMetrics[], results: readonly RecoveryResult[], settings: Settings): Directive {
  const today = history[history.length - 1];
  const r = results[results.length - 1];
  if (!today || !r) return { call: 'No data.', training: 'Connect Apple Health in Settings.', lines: [] };

  const lines: CoachLine[] = [];
  const { hrv, restingHr } = r.components;

  // Why the score is what it is: the biggest drags first.
  if (hrv.state === 'ok' && hrv.deltaPct !== null && hrv.deltaPct <= -0.15) {
    lines.push({
      id: 'hrv-low',
      priority: 'critical',
      text: `HRV ${Math.round(hrv.value!)} ms, ${pct(hrv.deltaPct)} under your baseline of ${Math.round(hrv.baseline!)}. Your nervous system has not recovered.`,
    });
  }
  if (
    restingHr.state === 'ok' &&
    restingHr.value !== null &&
    restingHr.baseline !== null &&
    restingHr.value - restingHr.baseline >= 4
  ) {
    lines.push({
      id: 'rhr-high',
      priority: 'critical',
      text: `Resting HR ${Math.round(restingHr.value)} bpm, ${Math.round(restingHr.value - restingHr.baseline)} above baseline. Usual causes: alcohol, late meal, illness, overreaching.`,
    });
  }

  const shortBy = today.sleep ? settings.sleepNeedMin - today.sleep.asleepMin : null;
  const bed = targetBedtime(history, settings);
  if (shortBy !== null && shortBy >= 45) {
    lines.push({
      id: 'sleep-short',
      priority: shortBy >= 90 ? 'critical' : 'warn',
      text: `Slept ${formatDuration(today.sleep!.asleepMin)} against a ${formatDuration(settings.sleepNeedMin)} target.${bed ? ` Lights out by ${formatClock(bed)} tonight.` : ''}`,
    });
  }

  const weekDebt = history
    .slice(-7)
    .reduce((a, d) => a + (d.sleep ? Math.max(0, settings.sleepNeedMin - d.sleep.asleepMin) : 0), 0);
  if (weekDebt >= 5 * 60) {
    lines.push({
      id: 'sleep-debt',
      priority: 'warn',
      text: `7-night sleep debt: ${formatDuration(weekDebt)}. One long night will not clear it. Add 30-45 minutes every night this week.`,
    });
  }

  // Patterns across days.
  const lastThree = results.slice(-3);
  if (lastThree.length === 3 && lastThree.every((x) => x.band === 'recover')) {
    lines.push({
      id: 'streak-low',
      priority: 'critical',
      text: 'Third low day in a row. One poor night is normal, three are a trend. Cut training volume in half until you are out of Recover.',
    });
  }

  const load = loadRatio(history);
  if (load.ratio !== null && load.ratio >= 1.5) {
    lines.push({
      id: 'load-spike',
      priority: 'warn',
      text: `Training load this week is ${load.ratio.toFixed(1)}x your 4-week average (${Math.round(load.acuteMin)} min vs ${Math.round(load.chronicWeeklyMin)}). That is a big jump. Keep the next few days easy.`,
    });
  } else if (r.band === 'push' && history.slice(-4, -1).every((d) => d.workoutMin === 0) && history.length >= 4) {
    lines.push({
      id: 'idle',
      priority: 'info',
      text: 'No workouts in 3 days and you are fully recovered. Good day to get one in.',
    });
  }

  const yesterday = history[history.length - 2];
  if (yesterday?.steps !== null && yesterday?.steps !== undefined && yesterday.steps < 5000) {
    lines.push({
      id: 'steps-low',
      priority: 'info',
      text: `Yesterday: ${yesterday.steps.toLocaleString('en-US')} steps. Get 7,000 minimum, rest days included.`,
    });
  }

  if (hrv.state === 'missing' && r.score !== null) {
    lines.push({
      id: 'no-hrv',
      priority: 'info',
      text: 'No overnight HRV, so this score uses resting HR and sleep only. Fitbit HRV comes from Google Health: check it under You, Account. With an Apple Watch, wear it to bed.',
    });
  }
  if (restingHr.state === 'ok' && today.restingHrCarried) {
    lines.push({ id: 'rhr-carried', priority: 'info', text: "Today's resting HR is not in yet, so yesterday's is used." });
  }

  lines.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
  return { ...callFor(r), lines: lines.slice(0, MAX_LINES) };
}
