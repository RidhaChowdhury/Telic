/** Invented people for the goal tests. */

/** What the energy sum needs to know. Null is not known. `activity` has the words of the profile. */
export interface Body {
  readonly sex: 'male' | 'female' | null;
  readonly ageYears: number | null;
  readonly heightCm: number | null;
  readonly weightKg: number | null;
  readonly activity: 'low' | 'moderate' | 'high';
}

/** What `@/domain/safety` is told about a person: the shape limitGoal and limitFoodTarget take. */
export interface Person {
  readonly sex: 'male' | 'female' | null;
  readonly ageYears: number | null;
  readonly heightCm: number | null;
  readonly weightKg: number | null;
  readonly restingKcal: number | null;
  readonly burnKcal: number | null;
  /** Pregnant, or marked under 18. */
  readonly noLossTargets: boolean;
}

export const KG_PER_LB = 0.45359237;

/** 171.6 lb, 5 ft 10, 23, male, some walking: the sample person of GOAL-002. */
export const SAMPLE_BODY: Body = {
  sex: 'male',
  ageYears: 23,
  heightCm: 177.8,
  weightKg: 171.6 * KG_PER_LB,
  activity: 'moderate',
};

const SAMPLE: Person = {
  sex: 'male',
  ageYears: 23,
  heightCm: 177.8,
  weightKg: 171.6 * KG_PER_LB,
  restingKcal: 1780,
  burnKcal: 2580,
  noLossTargets: false,
};
export const person = (over: Partial<Person> = {}): Person => ({ ...SAMPLE, ...over });

/** Someone the calorie floor is far away for, so only 1% a week can stop a cut. */
export const HEAVY = person({ ageYears: 40, weightKg: 90, restingKcal: 1900, burnKcal: 3600 });

/** Burns 1,599 and may not eat under 1,500, so 99 kcal is all that can go. */
export const SMALL = person({ ageYears: 51, heightCm: 160, weightKg: 48, restingKcal: 1230, burnKcal: 1599 });

export const PREGNANT = person({
  sex: 'female',
  ageYears: 31,
  heightCm: 168,
  weightKg: 68,
  restingKcal: 1414,
  burnKcal: 2050,
  noLossTargets: true,
});

/** At or under a body mass index of 18.5, the lowest target of GOAL-006, so there is nothing to lose. */
export const nothingToLose = (p: Person) => p.weightKg! <= 18.5 * (p.heightCm! / 100) ** 2;

/** Random numbers that are the same on every run, so a failure can be found again. */
export function dice(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (low: number, high: number) => low + next() * (high - low);
  const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)]!;
  return { between, pick };
}

/** Grown-ups from 140 to 210 cm and 35 to 250 kg. */
export function people(count: number, seed: number, over: Partial<Person> = {}): Person[] {
  const { between, pick } = dice(seed);
  return Array.from({ length: count }, () => {
    const weightKg = between(35, 250);
    const restingKcal = 800 + weightKg * between(8, 14);
    return person({
      sex: pick(['male', 'female']),
      ageYears: Math.floor(between(18, 91)),
      heightCm: between(140, 210),
      weightKg,
      restingKcal,
      burnKcal: restingKcal * pick([1.3, 1.45, 1.6]),
      ...over,
    });
  });
}
