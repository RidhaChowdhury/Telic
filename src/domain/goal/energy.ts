import type { ActivityLevel, Sex } from '../log';
import { ACTIVITY_FACTOR, proteinTarget, restingEnergy } from '../nutrition';
import { leastKcal, limitFoodTarget } from '../safety';

/** What the energy sum needs to know. Null is not known. */
export interface GoalBody {
  readonly sex: Sex | null;
  readonly ageYears: number | null;
  readonly heightCm: number | null;
  readonly weightKg: number | null;
  readonly activity: ActivityLevel;
}

export interface Energy {
  readonly restingKcal: number;
  /** All a day burns, before any training. */
  readonly burnKcal: number;
  /** The floor of the safety rules, never rounded down. */
  readonly leastKcal: number;
  readonly proteinG: number;
}

/** What a body uses in a day. Null while anything is not known, and for somebody who may have no calorie target. */
export function energyOf(body: GoalBody): Energy | null {
  const { sex, ageYears, heightCm, weightKg, activity } = body;
  if (sex === null || ageYears === null || heightCm === null || weightKg === null) return null;
  const restingKcal = restingEnergy(sex, weightKg, heightCm, ageYears);
  const burnKcal = restingKcal * ACTIVITY_FACTOR[activity];
  const person = { sex, ageYears, heightCm, weightKg, restingKcal, burnKcal, noLossTargets: false };
  if (limitFoodTarget(person, burnKcal).kcal === null) return null;
  return { restingKcal, burnKcal, leastKcal: Math.ceil(leastKcal(person)), proteinG: proteinTarget(weightKg) };
}
