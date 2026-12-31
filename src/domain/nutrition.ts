import type { ActivityLevel, Intensity, Profile } from './log';
import { KCAL_PER_KG, limitFoodTarget, noLossReason, type SafetyPerson } from './safety';

/** Daily food targets. What a target may never be is decided in ./safety, and every number here goes through it. */

export { MAX_LOSS_RATE } from './safety';
/** Fraction of body weight per week. */
export const LOSS_RATE: Readonly<Record<Intensity, number>> = { gentle: 0.0025, steady: 0.005, push: 0.0075 };
export const GAIN_RATE: Readonly<Record<Intensity, number>> = { gentle: 0.001, steady: 0.0025, push: 0.004 };
/** What a day burns next to resting energy, before any training: mostly sitting, some walking, an active job. The only copy. */
export const ACTIVITY_FACTOR: Readonly<Record<ActivityLevel, number>> = { low: 1.3, moderate: 1.45, high: 1.6 };
/** g protein per kg of today's body weight, whatever the goal is. */
const PROTEIN_PER_KG = 1.8;
/** Extra energy on a training day, per training minute, capped. */
const KCAL_PER_TRAINING_MIN = 5;
const MAX_TRAINING_BONUS = 400;

export interface FoodTarget {
  readonly kcal: number;
  readonly proteinG: number;
  /** Resting energy estimate, kcal. */
  readonly restingKcal: number;
  /** Planned change, kg per week (negative = loss). */
  readonly weeklyChangeKg: number;
  /** True when a guardrail raised the target. */
  readonly floored: boolean;
  /** Plain-language reason, for the Daily Call's reason chips. */
  readonly reason: string;
}

/** Mifflin-St Jeor resting energy, kcal/day. */
export function restingEnergy(sex: 'male' | 'female', weightKg: number, heightCm: number, age: number): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
}

/** Grams of protein a day, to the nearest 5. */
export const proteinTarget = (weightKg: number) => Math.round((PROTEIN_PER_KG * weightKg) / 5) * 5;

export function profileComplete(p: Profile): p is Profile & {
  sex: 'male' | 'female';
  birthYear: number;
  heightCm: number;
  weightKg: number;
} {
  return p.sex !== null && p.birthYear !== null && p.heightCm !== null && p.weightKg !== null;
}

/** What the safety limits need to know about this person on a day with this much training. Null until the profile is complete. */
export function bodyOn(profile: Profile, trainingMin: number, now: Date) {
  if (!profileComplete(profile)) return null;
  const years = now.getFullYear() - profile.birthYear;
  const resting = restingEnergy(profile.sex, profile.weightKg, profile.heightCm, years);
  const bonus = Math.min(MAX_TRAINING_BONUS, Math.max(0, trainingMin) * KCAL_PER_TRAINING_MIN);
  return {
    sex: profile.sex,
    // Only the year of birth is known, so the birthday may still be ahead.
    ageYears: years - 1,
    heightCm: profile.heightCm,
    weightKg: profile.weightKg,
    restingKcal: resting,
    burnKcal: resting * ACTIVITY_FACTOR[profile.activity] + bonus,
    noLossTargets: profile.noLossTargets,
  } satisfies SafetyPerson;
}

/** Why somebody has no food target: something about them is not filled in, or they are too young for one. */
export type NoFoodTarget = 'details' | 'under_18';
export const noFoodTargetReason = (profile: Profile): NoFoodTarget => (profileComplete(profile) ? 'under_18' : 'details');

/** The nearest safe number of calories, to the 10 above when a limit had to raise it. Null when none may be given. */
export function safeKcal(body: SafetyPerson, kcal: number): { kcal: number; raised: boolean } | null {
  const rounded = Math.round(kcal / 10) * 10;
  const safe = limitFoodTarget(body, rounded);
  return safe.kcal === null ? null : { kcal: Math.ceil(safe.kcal / 10) * 10, raised: safe.why !== null };
}

/**
 * @param trainingMin minutes of training planned or done today (adds energy on training days)
 * @param now for age
 */
export function foodTarget(profile: Profile, trainingMin: number, now: Date): FoodTarget | null {
  const body = bodyOn(profile, trainingMin, now);
  if (!body) return null;
  const { weightKg, burnKcal } = body;
  const mayNotLose = noLossReason(body);
  const goal = profile.goal === 'lose' && mayNotLose ? 'maintain' : profile.goal;

  let weeklyChangeKg = 0;
  // Already at (or past) the target weight: hold, do not keep cutting.
  const target = profile.targetWeightKg;
  const reachedLoss = goal === 'lose' && target !== null && weightKg <= target;
  const reachedGain = goal === 'gain' && target !== null && weightKg >= target;
  if (goal === 'lose' && !reachedLoss) weeklyChangeKg = -LOSS_RATE[profile.intensity] * weightKg;
  if (goal === 'gain' && !reachedGain) weeklyChangeKg = GAIN_RATE[profile.intensity] * weightKg;

  const safe = safeKcal(body, burnKcal + (weeklyChangeKg * KCAL_PER_KG) / 7);
  if (!safe) return null;
  const { kcal, raised } = safe;
  // A raised target means the real deficit is smaller than planned: report the real pace.
  const realWeekly = ((kcal - burnKcal) * 7) / KCAL_PER_KG;

  let reason: string;
  if (reachedLoss || reachedGain) reason = 'At your target weight, so this holds you there';
  else if (profile.goal === 'lose' && mayNotLose === 'under_weight')
    reason = 'This holds your weight. Telic plans no loss from here';
  else if (goal === 'maintain') reason = trainingMin > 0 ? 'Maintenance plus fuel for training' : 'Maintenance';
  else if (raised) reason = 'Held at the minimum, so the pace is slower than planned';
  else reason = `${goal === 'lose' ? 'Loses' : 'Gains'} about ${Math.abs(realWeekly).toFixed(1)} kg a week`;

  return {
    kcal,
    proteinG: proteinTarget(weightKg),
    restingKcal: Math.round(body.restingKcal),
    weeklyChangeKg: Math.round(realWeekly * 100) / 100,
    floored: raised,
    reason,
  };
}
