import { limitGoal, type SafetyPerson } from '../safety';

/** The slow and the fast end of a pace, in percent of body weight a week. */
export interface Pace {
  readonly low: number;
  readonly high: number;
}

/** Steps of the pace ruler in one percent, as in ../safety. */
const STEPS = 20;
/** One step, and so also the slowest pace. */
export const PACE_STEP = 1 / STEPS;
const NEW_CUT: Pace = { low: 0.4, high: 0.6 };
/** How far apart the two ends stay where a limit slows the cut. */
const NARROWEST = 0.1;

/** The largest gap of a recomp or a maingain: a percent of the energy burned, and calories. */
const MAX_GAP_PCT = 10;
const MAX_GAP_KCAL = 300;

/** The pace a new cut starts with, or null when there may be no cut. */
export function cutPace(person: SafetyPerson): Pace | null {
  const high = limitGoal(person, { direction: 'lose', landKg: null, pacePct: NEW_CUT.high }).goal?.pacePct ?? null;
  if (high === null) return null;
  const slower = Math.round((high - NARROWEST) * STEPS) / STEPS;
  return { low: Math.min(high, Math.max(PACE_STEP, Math.min(NEW_CUT.low, slower))), high };
}

/**
 * The nearest food gap that is allowed. `pct` is a percent of the energy burned. `kcal` is how much a recomp takes off or a
 * maingain adds, so it is never negative. Null when there may be none, or when what is burned is not known.
 */
export function foodGap(
  person: SafetyPerson,
  direction: 'recomp' | 'maingain',
  pct: number,
): { readonly pct: number; readonly kcal: number } | null {
  const { burnKcal } = person;
  if (burnKcal === null || !Number.isFinite(pct)) return null;
  // Down to a step, so the calories shown never pass the limit.
  const most = Math.floor(Math.min(MAX_GAP_PCT, (MAX_GAP_KCAL / burnKcal) * 100) * STEPS) / STEPS;
  const { goal } = limitGoal(person, { direction, landKg: null, pacePct: Math.min(Math.max(0, pct), most) });
  if (goal === null || goal.pacePct === null) return null;
  return { pct: goal.pacePct, kcal: Math.floor((goal.pacePct / 100) * burnKcal) };
}
