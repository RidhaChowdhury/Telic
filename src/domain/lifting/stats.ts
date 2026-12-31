import type { LiftSet, WorkoutSession } from '../log';
import type { DayKey } from '../types';
import { workSets } from './progression';
import { pastFor, sameExercise } from './session';

/** How a best estimate is worked out: the setting `lift.log.formula`. */
export type Formula = 'epley' | 'brzycki';

/** Brzycki divides by 37 less the reps. From 37 reps on that has no answer, so more reps count as this many. */
const BRZYCKI_MOST = 36;

/** The estimated one-rep max. One rep is its own max. */
export function e1rmKg(weightKg: number, reps: number, formula: Formula = 'epley'): number {
  if (reps <= 1) return weightKg * Math.max(0, reps);
  return formula === 'brzycki' ? (weightKg * 36) / (37 - Math.min(reps, BRZYCKI_MOST)) : weightKg * (1 + reps / 30);
}

const scored = (sets: readonly LiftSet[]) =>
  workSets(sets).filter((s): s is LiftSet & { weightKg: number; reps: number } => s.done && !!s.weightKg && !!s.reps);

export interface SetStats {
  readonly e1rmKg: number;
  readonly heaviestKg: number;
  readonly volumeKg: number;
  /** The set with the best estimated one-rep max. */
  readonly best: { readonly weightKg: number; readonly reps: number } | null;
}

export function setStats(sets: readonly LiftSet[], formula: Formula = 'epley'): SetStats {
  let best: SetStats['best'] = null;
  let e1rm = 0;
  let heaviest = 0;
  let volume = 0;
  for (const s of scored(sets)) {
    const e = e1rmKg(s.weightKg, s.reps, formula);
    if (e > e1rm) {
      e1rm = e;
      best = { weightKg: s.weightKg, reps: s.reps };
    }
    heaviest = Math.max(heaviest, s.weightKg);
    volume += s.weightKg * s.reps + (s.drop?.weightKg ?? 0) * (s.drop?.reps ?? 0);
  }
  return { e1rmKg: e1rm, heaviestKg: heaviest, volumeKg: volume, best };
}

export type PrKind = 'e1rm' | 'heaviest';

export interface HistoryRow extends SetStats {
  readonly sessionId: string;
  readonly day: DayKey;
  readonly startedAt: string;
  /** Done work sets only. */
  readonly sets: readonly LiftSet[];
  /** Records set in this session. The first session is a starting point, not a record. */
  readonly prs: readonly PrKind[];
}

const EPS = 1e-6;

/** Every finished session of a lift, newest first, with the records it set at the time. Warm-ups never count. */
export function exerciseHistory(
  sessions: readonly WorkoutSession[],
  ref: { exerciseId?: string; name: string },
  formula: Formula = 'epley',
): HistoryRow[] {
  const rows: HistoryRow[] = [];
  let e1rm = 0;
  let heaviest = 0;
  for (const { session, exercise } of pastFor(sessions, ref, { includeDeloads: true }).reverse()) {
    const st = setStats(exercise.sets, formula);
    const prs: PrKind[] = [];
    if (e1rm > 0 && st.e1rmKg > e1rm + EPS) prs.push('e1rm');
    if (heaviest > 0 && st.heaviestKg > heaviest + EPS) prs.push('heaviest');
    e1rm = Math.max(e1rm, st.e1rmKg);
    heaviest = Math.max(heaviest, st.heaviestKg);
    rows.push({
      ...st,
      sessionId: session.id,
      day: session.day,
      startedAt: session.startedAt,
      sets: workSets(exercise.sets).filter((s) => s.done),
      prs,
    });
  }
  return rows.reverse();
}

export interface SessionPr {
  readonly name: string;
  readonly exerciseId?: string;
  readonly kinds: readonly PrKind[];
  readonly best: { readonly weightKg: number; readonly reps: number };
}

/** Records set in one session, one row per lift. */
export function sessionPrs(
  sessions: readonly WorkoutSession[],
  session: WorkoutSession,
  formula: Formula = 'epley',
): SessionPr[] {
  return session.exercises.flatMap((e, i) => {
    if (session.exercises.findIndex((x) => sameExercise(x, e)) !== i) return [];
    const row = exerciseHistory(sessions, e, formula).find((r) => r.sessionId === session.id);
    return row && row.prs.length && row.best ? [{ name: e.name, exerciseId: e.exerciseId, kinds: row.prs, best: row.best }] : [];
  });
}

/** Compendium of Physical Activities value for multi-exercise resistance training. */
const LIFTING_MET = 3.5;

/** Estimated energy for a lifting session. Null without a body weight. */
export function liftingKcal(minutes: number, bodyKg: number | null): number | null {
  if (!bodyKg || minutes <= 0) return null;
  return Math.round((LIFTING_MET * 3.5 * bodyKg * minutes) / 200);
}
