import { limitGoal, type SafetyPerson } from '../safety';
import { PACE_STEP, type Pace } from './pace';

/** People lose this part of what the simple sum says. */
const REAL_PART = 0.73;
/** With holds on, 2 weeks of holding follow every 8 weeks of losing, while more than 3 weeks of losing are left. */
const LOSING_BLOCK = 8;
const HOLD_WEEKS = 2;
const LEFT_AFTER_HOLD = 3;
/** Under this part of a week or a percent, two numbers are the same. */
const SAME = 1e-6;

export interface CutPlan {
  readonly landKg: number;
  readonly pace: Pace;
  readonly holds: boolean;
}

/** Every number of weeks counts from today and has the holds in it. */
export interface CutPath {
  readonly weeks: number;
  readonly earlyWeeks: number;
  readonly lateWeeks: number;
  readonly holds: readonly { readonly from: number; readonly to: number }[];
  /** The plan that is drawn, straight between its points. */
  readonly line: readonly { readonly week: number; readonly weightKg: number }[];
}

/** What is left of the weight after a week at this pace. */
const weekAt = (pct: number) => 1 - pct / 100;
const holdsIn = (losingWeeks: number) => Math.max(0, Math.ceil((losingWeeks - LEFT_AFTER_HOLD) / LOSING_BLOCK) - 1);

/**
 * The way from today's weight to the landing weight of a cut, or null when there may be no cut.
 *
 * The pace is limited once, by today's numbers. Close to the landing weight the least food can allow less than that, and then
 * even the late date comes too early. Whether the path should slow down there waits for the owner (docs/build/BLOCKED.md).
 */
export function cutPath(person: SafetyPerson, plan: CutPlan): CutPath | null {
  const { weightKg } = person;
  if (weightKg === null || !Number.isFinite(plan.landKg)) return null;
  const { goal } = limitGoal(person, { direction: 'lose', landKg: plan.landKg, pacePct: plan.pace.high });
  if (goal === null || goal.landKg === null || goal.pacePct === null) return null;
  const landKg = goal.landKg;
  const high = goal.pacePct;
  const low = Math.min(plan.pace.low, high);
  // Slower than the ruler goes, a cut would have no end.
  if (!(landKg < weightKg) || !(low >= PACE_STEP - SAME)) return null;

  const middle = (low + high) / 2;
  const losingAt = (pct: number) => Math.log(landKg / weightKg) / Math.log(weekAt(pct));
  const holdCount = (losing: number) => (plan.holds ? holdsIn(losing) : 0);
  const withHolds = (losing: number) => losing + HOLD_WEEKS * holdCount(losing);

  const losing = losingAt(middle);
  const weeks = withHolds(losing);
  const holds = Array.from({ length: holdCount(losing) }, (_, i) => {
    const from = LOSING_BLOCK * (i + 1) + HOLD_WEEKS * i;
    return { from, to: from + HOLD_WEEKS };
  });

  // A point for each week, because the loss gets smaller as the weight does.
  const line: { week: number; weightKg: number }[] = [];
  for (let lost = 0; lost < losing - SAME; lost++) {
    const at = weightKg * weekAt(middle) ** lost;
    const held = Math.min(holds.length, Math.floor(lost / LOSING_BLOCK));
    const week = lost + HOLD_WEEKS * held;
    if (held > 0 && lost === held * LOSING_BLOCK) line.push({ week: week - HOLD_WEEKS, weightKg: at });
    line.push({ week, weightKg: at });
  }
  line.push({ week: weeks, weightKg: landKg });

  return {
    weeks,
    earlyWeeks: withHolds(losingAt(high)),
    lateWeeks: withHolds(losingAt(Math.min(low, REAL_PART * middle))),
    holds,
    line,
  };
}
