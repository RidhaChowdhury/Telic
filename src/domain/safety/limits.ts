import { leastKcal } from '@/contracts/entities/recovery';

/**
 * The one gate for every calorie, weight and pace target (docs/GUARDRAILS.md, section 5). Today's target, goal setup, the
 * Monday check-in and the coach's tools all ask it, so nothing can set one around it.
 */

/** The energy in a kilogram of body weight. */
export const KCAL_PER_KG = 7700;
/** The fastest loss, as a part of body weight a week. */
export const MAX_LOSS_RATE = 0.01;
const ADULT_AGE = 18;
/** The lightest body mass index a goal may end at. */
const LOWEST_BMI = 18.5;
/** Steps of the pace ruler, in one percent, and of a landing weight, in one kilogram. */
const PACE_STEPS = 20;
const WEIGHT_STEPS = 10;
/** Keeps a pace that lies on a step from falling to the one below, because 0.55 * 20 is not quite 11. */
const ROUNDING = 1e-9;

/** What the limits need to know about someone. Null is not known. */
export interface SafetyPerson {
  readonly sex: 'male' | 'female' | null;
  /** At least this old. */
  readonly ageYears: number | null;
  readonly heightCm: number | null;
  readonly weightKg: number | null;
  /** What the body burns at rest in a day, and in all. */
  readonly restingKcal: number | null;
  readonly burnKcal: number | null;
  /** Pregnant, or marked under 18. */
  readonly noLossTargets: boolean;
}

/** Which rule set the limit. The coach says it when it refuses. */
export type SafetyReason = 'under_18' | 'no_loss' | 'under_weight' | 'too_fast' | 'under_floor';

/** The fields of the coach's propose_goal. `pacePct` is a percent of body weight a week, for a recomp a percent of the burn. */
export interface SafetyGoal {
  readonly direction: 'lose' | 'recomp' | 'maintain' | 'maingain' | 'gain';
  readonly landKg: number | null;
  readonly pacePct: number | null;
}

export const lightestKg = (heightCm: number) => LOWEST_BMI * (heightCm / 100) ** 2;
const isMinor = (p: SafetyPerson) => p.ageYears !== null && p.ageYears < ADULT_AGE;
const fastestADay = (weightKg: number) => (MAX_LOSS_RATE * weightKg * KCAL_PER_KG) / 7;

/**
 * Why this person may not lose weight at all, or null. Someone already as light as a goal may end has nothing to lose
 * safely, and without a height or a weight nobody can tell.
 */
export function noLossReason(p: SafetyPerson): SafetyReason | null {
  if (isMinor(p)) return 'under_18';
  if (p.noLossTargets) return 'no_loss';
  if (p.heightCm === null || p.weightKg === null || !(p.weightKg > lightestKg(p.heightCm))) return 'under_weight';
  return null;
}

/** The nearest safe number of calories, or null when none may be given. `why` is null when nothing had to change. */
export function limitFoodTarget(p: SafetyPerson, kcal: number): { kcal: number | null; why: SafetyReason | null } {
  if (isMinor(p)) return { kcal: null, why: 'under_18' };
  // A floor nobody can work out is a floor nobody can promise.
  if (p.restingKcal === null || p.burnKcal === null || p.weightKg === null) return { kcal: null, why: 'under_floor' };
  const mayNot = noLossReason(p);
  const limits: readonly { least: number; why: SafetyReason }[] = [
    { least: leastKcal(p), why: 'under_floor' },
    mayNot ? { least: p.burnKcal, why: mayNot } : { least: p.burnKcal - fastestADay(p.weightKg), why: 'too_fast' },
  ];
  const limit = limits.reduce((a, b) => (b.least > a.least ? b : a));
  // Something that is no number gets the least too.
  return Number.isFinite(kcal) && kcal >= limit.least ? { kcal, why: null } : { kcal: Math.ceil(limit.least), why: limit.why };
}

/** The fastest pace on the ruler, and what stops it there. Under one step there is no pace at all. */
function fastestPace(
  p: SafetyPerson & { readonly weightKg: number; readonly burnKcal: number },
  direction: SafetyGoal['direction'],
): { pct: number; why: SafetyReason } {
  // What one percent takes off a day.
  const onePct = direction === 'recomp' ? p.burnKcal / 100 : p.weightKg * (KCAL_PER_KG / 700);
  const cap = fastestADay(p.weightKg);
  const room = p.burnKcal - leastKcal(p);
  const pct = Math.floor((Math.min(cap, room) / onePct) * PACE_STEPS + ROUNDING) / PACE_STEPS;
  return { pct: Math.max(0, pct), why: room < cap ? 'under_floor' : 'too_fast' };
}

/**
 * The same for a direction, a landing weight and a pace. A goal that ends under today's weight is a loss, whatever it is
 * called. When both the landing and the pace had to change, `why` is the landing.
 */
export function limitGoal(p: SafetyPerson, goal: SafetyGoal): { goal: SafetyGoal | null; why: SafetyReason | null } {
  const none = (why: SafetyReason) => ({ goal: null, why });
  if (isMinor(p)) return none('under_18');

  const { direction } = goal;
  const { heightCm, weightKg, restingKcal, burnKcal } = p;
  const loses =
    direction === 'lose' || direction === 'recomp' || (goal.landKg !== null && !(weightKg !== null && goal.landKg >= weightKg));
  if (!loses) {
    if (goal.landKg === null) return { goal, why: null };
    // Holding weight in pregnancy has no number to reach.
    if (p.noLossTargets) return { goal: { ...goal, landKg: null }, why: 'no_loss' };
    if (heightCm === null) return none('under_weight');
    const lightest = lightestKg(heightCm);
    return goal.landKg >= lightest
      ? { goal, why: null }
      : { goal: { ...goal, landKg: Math.ceil(lightest * WEIGHT_STEPS) / WEIGHT_STEPS }, why: 'under_weight' };
  }

  if (p.noLossTargets) return none('no_loss');
  // Someone who gives no weight may still choose a direction. It just has no numbers in it (GOAL-009).
  const noNumbers = goal.landKg === null && goal.pacePct === null;
  if (noNumbers && (heightCm === null || weightKg === null)) return { goal, why: null };
  const mayNot = noLossReason(p);
  if (mayNot || heightCm === null || weightKg === null) return none(mayNot ?? 'under_weight');
  if (restingKcal === null || burnKcal === null) return noNumbers ? { goal, why: null } : none('under_floor');

  let { landKg, pacePct } = goal;
  let why: SafetyReason | null = null;

  const fastest = fastestPace({ ...p, weightKg, burnKcal }, direction);
  // A recomp can take nothing off and still be one. A cut cannot.
  if (fastest.pct === 0 && direction !== 'recomp') return none(fastest.why);
  if (pacePct !== null && !(pacePct <= fastest.pct)) {
    pacePct = fastest.pct;
    why = fastest.why;
  }

  const lightest = lightestKg(heightCm);
  if (landKg !== null && !(landKg >= lightest)) {
    landKg = Math.ceil(lightest * WEIGHT_STEPS) / WEIGHT_STEPS;
    if (landKg >= weightKg) return none('under_weight');
    why = 'under_weight';
  }
  return { goal: { direction, landKg, pacePct }, why };
}
