import { addDays } from './dates';
import type { CoachPrefs, Profile, WorkoutKind, WorkoutSession } from './log';
import { bodyOn, foodTarget, noFoodTargetReason, safeKcal, type FoodTarget, type NoFoodTarget } from './nutrition';
import type { TodayInput } from './today';
import type { Band, DayKey, DayMetrics, RecoveryResult, Workout } from './types';

/**
 * The Daily Call's prescription: one training session and one food target,
 * with the reasons that drove them. Deterministic and rule-based, so every
 * line can be checked against its numbers (the Pro coach later layers an LLM
 * on top of this, it does not replace it).
 */

export interface PlannedSession {
  readonly kind: WorkoutKind | 'walk';
  readonly title: string;
  readonly detail: string;
  readonly minutes: number;
  /** For mobility sessions: which built-in routine to open. */
  readonly routineId: string | null;
}

export interface Reason {
  readonly id: string;
  readonly label: string;
  readonly tone: 'good' | 'neutral' | 'watch';
}

export interface DailyPlan {
  readonly day: DayKey;
  readonly band: Band | null;
  readonly session: PlannedSession;
  readonly food: FoodTarget | null;
  /** Why there is no food target. Only means something when `food` is null. */
  readonly noFood: NoFoodTarget;
  readonly reasons: readonly Reason[];
  /** A one-line note about something the coach adjusted, if any. */
  readonly note: string | null;
}

export function workoutKindOf(activity: string): WorkoutKind | null {
  const a = activity.toLowerCase();
  if (a.includes('run')) return 'run';
  if (a.includes('strength') || a.includes('weight') || a.includes('lift')) return 'lift';
  if (a.includes('yoga') || a.includes('flexibility') || a.includes('stretch') || a.includes('mobility')) return 'mobility';
  return null;
}

interface Trained {
  readonly day: DayKey;
  readonly kind: WorkoutKind | null;
}

/** Imported and native training merged into one list, newest last. */
function trainingLog(history: readonly DayMetrics[], sessions: readonly WorkoutSession[]): Trained[] {
  const imported: Trained[] = history.flatMap((d) =>
    d.workouts.map((w: Workout) => ({ day: d.day, kind: workoutKindOf(w.activity) })),
  );
  const native: Trained[] = sessions.filter((s) => s.endedAt !== null).map((s) => ({ day: s.day, kind: s.kind }));
  return [...imported, ...native].sort((a, b) => a.day.localeCompare(b.day));
}

function hybridNext(log: readonly Trained[]): 'lift' | 'run' {
  const last = [...log].reverse().find((t) => t.kind === 'lift' || t.kind === 'run');
  return last?.kind === 'lift' ? 'run' : 'lift';
}

/** A low day gets the session it would have had. The lighter version is an offer, never the plan. */
function sessionFor(band: Band | null, profile: Profile, log: readonly Trained[]): PlannedSession {
  const focus = profile.focus === 'hybrid' ? hybridNext(log) : profile.focus;
  const push = band === 'push';
  switch (focus) {
    case 'lifting':
    case 'lift':
      return push
        ? {
            kind: 'lift',
            title: 'Heavy lift',
            detail: 'Main lifts at working weight. Add a little where last session felt easy.',
            minutes: 60,
            routineId: null,
          }
        : {
            kind: 'lift',
            title: 'Steady lift',
            detail: 'Repeat last session’s weights. Stop each set with two reps left.',
            minutes: 45,
            routineId: null,
          };
    case 'running':
    case 'run':
      return push
        ? {
            kind: 'run',
            title: 'Quality run',
            detail: 'Intervals or tempo. Warm up 10 minutes first.',
            minutes: 45,
            routineId: null,
          }
        : {
            kind: 'run',
            title: 'Easy run, 30 minutes',
            detail: 'Conversational pace the whole way.',
            minutes: 30,
            routineId: null,
          };
    case 'general':
    default:
      return push
        ? {
            kind: 'walk',
            title: 'Brisk walk, 45 minutes',
            detail: 'Or an easy run if you enjoy it.',
            minutes: 45,
            routineId: null,
          }
        : { kind: 'walk', title: 'Walk, 30 minutes', detail: 'Any pace. Steps count.', minutes: 30, routineId: 'morning-flow' };
  }
}

const signed = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x * 100))}%`;
const hm = (min: number) => `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, '0')}m`;

function reasonsFor(r: RecoveryResult | undefined, today: DayMetrics | undefined, sleepNeedMin: number): Reason[] {
  const out: Reason[] = [];
  if (!r) return out;
  const { hrv, restingHr } = r.components;
  if (hrv.state === 'ok' && hrv.deltaPct !== null)
    out.push({
      id: 'hrv',
      label: `HRV ${signed(hrv.deltaPct)}`,
      tone: hrv.deltaPct <= -0.1 ? 'watch' : hrv.deltaPct >= 0.05 ? 'good' : 'neutral',
    });
  if (restingHr.state === 'ok' && restingHr.value !== null && restingHr.baseline !== null) {
    const d = Math.round(restingHr.value - restingHr.baseline);
    out.push({
      id: 'rhr',
      label: `Resting HR ${d >= 0 ? '+' : '−'}${Math.abs(d)}`,
      tone: d >= 4 ? 'watch' : d <= -2 ? 'good' : 'neutral',
    });
  }
  if (today?.sleep) {
    const short = sleepNeedMin - today.sleep.asleepMin;
    out.push({
      id: 'sleep',
      label: `Sleep ${hm(today.sleep.asleepMin)}`,
      tone: short >= 45 ? 'watch' : short <= 0 ? 'good' : 'neutral',
    });
  }
  if (r.confidence === 'calibrating') out.push({ id: 'cal', label: 'Still learning your baseline', tone: 'neutral' });
  return out;
}

/**
 * Did the plan call for training yesterday, with nothing logged? The planned sessions say so, and one that was skipped on
 * purpose does not count. Without them the daily call does, on every day that had one. On a low day that call is "Rest day."
 * (`coach.ts`), and nobody is asked why they rested then.
 */
export function skippedYesterday(
  today: DayKey,
  results: readonly RecoveryResult[],
  history: readonly DayMetrics[],
  sessions: readonly WorkoutSession[],
  plan: Pick<TodayInput, 'planned' | 'choices'> | null = null,
): boolean {
  const y = addDays(today, -1);
  if (trainingLog(history, sessions).some((t) => t.day === y)) return false;
  const band = results.find((x) => x.day === y)?.band ?? null;
  if (!plan) return band !== null && band !== 'recover';
  const skipped = (id: string) => plan.choices.filter((c) => c.day === y && c.plannedId === id).at(-1)?.skipped ?? false;
  return plan.planned.some((p) => p.day === y && p.status === 'planned' && !skipped(p.id));
}

export function dailyPlan(args: {
  today: DayKey;
  history: readonly DayMetrics[];
  results: readonly RecoveryResult[];
  sessions: readonly WorkoutSession[];
  profile: Profile;
  prefs: CoachPrefs;
  sleepNeedMin: number;
  /** Calories over yesterday's target, if food was logged. */
  overYesterdayKcal?: number | null;
  now: Date;
}): DailyPlan {
  const { today, history, results, sessions, profile, prefs, sleepNeedMin, now } = args;
  const r = results.find((x) => x.day === today);
  const metrics = history.find((d) => d.day === today);
  const log = trainingLog(history, sessions);
  let session = sessionFor(r?.band ?? null, profile, log);
  let note: string | null = null;

  if (skippedYesterday(today, results, history, sessions)) {
    if (prefs.onSkippedWorkout === 'push') note = 'Yesterday’s session moves to today.';
    if (prefs.onSkippedWorkout === 'adjust') {
      note = 'Yesterday was skipped, so today stays moderate and the week picks up from here.';
      if (r?.band === 'push') session = sessionFor('maintain', profile, log);
    }
  }

  let food = foodTarget(profile, session.minutes, now);
  const over = args.overYesterdayKcal ?? 0;
  const body = bodyOn(profile, session.minutes, now);
  if (food && body && prefs.onMissedFood === 'tighten' && over >= 300) {
    // Trim at most 200 kcal, and never past a safety limit.
    const kcal = safeKcal(body, food.kcal - Math.min(200, over / 2))?.kcal ?? food.kcal;
    if (kcal < food.kcal) {
      food = { ...food, kcal, reason: `${food.reason}. Trimmed ${food.kcal - kcal} kcal after yesterday` };
    }
  }
  return {
    day: today,
    band: r?.band ?? null,
    session,
    food,
    noFood: noFoodTargetReason(profile),
    reasons: reasonsFor(r, metrics, sleepNeedMin),
    note,
  };
}
