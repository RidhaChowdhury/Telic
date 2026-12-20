import type { Intensity, Profile } from './log';

/**
 * Daily food targets. Guardrails (docs/PRD.md 4.6) are enforced here, in one
 * place, so no screen or coach path can prescribe around them:
 * - calorie floor: 1,500 kcal (male) / 1,200 kcal (female), and never below resting energy
 * - weekly loss: default 0.5% of body weight, never more than 1% at any intensity
 */

export const CALORIE_FLOOR = { male: 1500, female: 1200 } as const;
/** Fraction of body weight per week. */
export const LOSS_RATE: Readonly<Record<Intensity, number>> = { gentle: 0.0025, steady: 0.005, push: 0.0075 };
export const MAX_LOSS_RATE = 0.01;
export const GAIN_RATE: Readonly<Record<Intensity, number>> = { gentle: 0.001, steady: 0.0025, push: 0.004 };
const KCAL_PER_KG = 7700;
const ACTIVITY_FACTOR = { low: 1.3, moderate: 1.45, high: 1.6 } as const;
/** g protein per kg body weight. */
const PROTEIN_PER_KG = { lose: 1.8, maintain: 1.6, gain: 1.8 } as const;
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

export function profileComplete(p: Profile): p is Profile & {
  sex: 'male' | 'female';
  birthYear: number;
  heightCm: number;
  weightKg: number;
} {
  return p.sex !== null && p.birthYear !== null && p.heightCm !== null && p.weightKg !== null;
}

/**
 * @param trainingMin minutes of training planned or done today (adds energy on training days)
 * @param now for age
 */
export function foodTarget(profile: Profile, trainingMin: number, now: Date = new Date()): FoodTarget | null {
  // Under 18 or pregnant: never a deficit, whatever the goal says.
  const p = profile.noLossTargets && profile.goal === 'lose' ? { ...profile, goal: 'maintain' as const } : profile;
  if (!profileComplete(p)) return null;
  const age = Math.max(18, now.getFullYear() - p.birthYear);
  const rest = restingEnergy(p.sex, p.weightKg, p.heightCm, age);
  const maintenance = rest * ACTIVITY_FACTOR[p.activity];
  const bonus = Math.min(MAX_TRAINING_BONUS, Math.max(0, trainingMin) * KCAL_PER_TRAINING_MIN);

  let weeklyChangeKg = 0;
  // Already at (or past) the target weight: hold, do not keep cutting.
  const reachedLoss = p.goal === 'lose' && p.targetWeightKg !== null && p.weightKg <= p.targetWeightKg;
  const reachedGain = p.goal === 'gain' && p.targetWeightKg !== null && p.weightKg >= p.targetWeightKg;
  if (p.goal === 'lose' && !reachedLoss) weeklyChangeKg = -Math.min(LOSS_RATE[p.intensity], MAX_LOSS_RATE) * p.weightKg;
  if (p.goal === 'gain' && !reachedGain) weeklyChangeKg = GAIN_RATE[p.intensity] * p.weightKg;

  const raw = maintenance + bonus + (weeklyChangeKg * KCAL_PER_KG) / 7;
  const floor = Math.max(CALORIE_FLOOR[p.sex], rest);
  const floored = raw < floor;
  const kcal = Math.round(Math.max(raw, floor) / 10) * 10;
  // A floored target means the real deficit is smaller than planned: report the real pace.
  const realWeekly = ((kcal - maintenance - bonus) * 7) / KCAL_PER_KG;
  const proteinBase = p.goal === 'lose' && p.targetWeightKg ? Math.max(p.targetWeightKg, p.weightKg * 0.85) : p.weightKg;
  const proteinG = Math.round((PROTEIN_PER_KG[p.goal] * proteinBase) / 5) * 5;

  let reason: string;
  if (reachedLoss || reachedGain) reason = 'At your target weight, so this holds you there';
  else if (p.goal === 'maintain') reason = bonus > 0 ? 'Maintenance plus fuel for training' : 'Maintenance';
  else if (floored) reason = 'Held at the minimum, so the pace is slower than planned';
  else reason = `${p.goal === 'lose' ? 'Loses' : 'Gains'} about ${Math.abs(realWeekly).toFixed(1)} kg a week`;

  return {
    kcal,
    proteinG,
    restingKcal: Math.round(rest),
    weeklyChangeKg: Math.round(realWeekly * 100) / 100,
    floored,
    reason,
  };
}
