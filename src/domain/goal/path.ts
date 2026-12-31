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

/** The same person at a lighter weight, for the limits on the way down. Null when that cannot be worked out. */
export type Lighter = (weightKg: number) => SafetyPerson | null;

/** A cut that has not landed after this many weeks of losing never will, as far as anybody can plan. */
const LONGEST = 5200;

/**
 * The way from today's weight to the landing weight of a cut, or null when there may be no cut.
 *
 * Without `lighter` the pace is limited once, by today's numbers. With it, the pace of every week is limited by what
 * the person burns at that week's weight, so the path slows down where the least food allows less, and no date comes
 * earlier than the food can make true. Then null also means that the landing weight is never reached that way.
 */
export function cutPath(person: SafetyPerson, plan: CutPlan, lighter?: Lighter): CutPath | null {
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
  /** The pace a week may have at this weight. 0 when nothing may be lost there. */
  const allowed = (pct: number, at: number) => {
    const then = lighter?.(at);
    if (!then) return lighter ? 0 : pct;
    return Math.min(pct, limitGoal(then, { direction: 'lose', landKg: null, pacePct: pct }).goal?.pacePct ?? 0);
  };
  /** The weeks of losing at this pace, and the weight after each whole one. Null when the landing weight is never reached. */
  const walk = (pct: number): { losing: number; after: number[] } | null => {
    const after = [weightKg];
    if (!lighter) {
      const losing = Math.log(landKg / weightKg) / Math.log(weekAt(pct));
      for (let lost = 1; lost < losing - SAME; lost++) after.push(weightKg * weekAt(pct) ** lost);
      return { losing, after };
    }
    for (let at = weightKg, lost = 0; lost < LONGEST; lost++) {
      const pace = allowed(pct, at);
      if (!(pace >= PACE_STEP - SAME)) return null;
      const next = at * weekAt(pace);
      if (next <= landKg + SAME) return { losing: lost + Math.log(landKg / at) / Math.log(weekAt(pace)), after };
      after.push((at = next));
    }
    return null;
  };
  const holdCount = (losing: number) => (plan.holds ? holdsIn(losing) : 0);
  const withHolds = (losing: number) => losing + HOLD_WEEKS * holdCount(losing);

  const [planned, early, late] = [walk(middle), walk(high), walk(Math.min(low, REAL_PART * middle))];
  if (!planned || !early || !late) return null;
  const { losing, after } = planned;
  const weeks = withHolds(losing);
  const holds = Array.from({ length: holdCount(losing) }, (_, i) => {
    const from = LOSING_BLOCK * (i + 1) + HOLD_WEEKS * i;
    return { from, to: from + HOLD_WEEKS };
  });

  // A point for each week, because the loss gets smaller as the weight does.
  const line: { week: number; weightKg: number }[] = [];
  for (let lost = 0; lost < losing - SAME && lost < after.length; lost++) {
    const at = after[lost]!;
    const held = Math.min(holds.length, Math.floor(lost / LOSING_BLOCK));
    const week = lost + HOLD_WEEKS * held;
    if (held > 0 && lost === held * LOSING_BLOCK) line.push({ week: week - HOLD_WEEKS, weightKg: at });
    line.push({ week, weightKg: at });
  }
  line.push({ week: weeks, weightKg: landKg });

  return {
    weeks,
    earlyWeeks: withHolds(early.losing),
    lateWeeks: withHolds(late.losing),
    holds,
    line,
  };
}
