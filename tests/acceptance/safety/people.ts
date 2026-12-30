import { DEFAULT_PROFILE, type Profile } from '@/domain/log';

/** Invented people for the safety tests, and the limits of docs/GUARDRAILS.md section 5 written out a second time. */

/** What the safety rules are told about a person. Null is not known. */
export interface Person {
  readonly sex: 'male' | 'female' | null;
  readonly ageYears: number | null;
  readonly heightCm: number | null;
  readonly weightKg: number | null;
  /** What the body burns at rest in a day, and in all. */
  readonly restingKcal: number | null;
  readonly burnKcal: number | null;
  /** The same switch as in the profile: pregnant, or marked under 18. */
  readonly noLossTargets: boolean;
}

/** Every test runs at this moment, unless it says otherwise. */
export const NOW = new Date('2026-06-15T12:00:00');

/** One kilogram of body weight is 7,700 kcal, so 1% of it a week is this much a day. */
export const onePercentADay = (weightKg: number) => (0.01 * weightKg * 7700) / 7;

export interface Body {
  readonly sex: 'male' | 'female';
  readonly ageYears: number;
  readonly heightCm: number;
  readonly weightKg: number;
}

/** Mifflin-St Jeor. The sample person of GOAL-002 comes out at 1,780. */
export const restingOf = (b: Body) => 10 * b.weightKg + 6.25 * b.heightCm - 5 * b.ageYears + (b.sex === 'male' ? 5 : -161);

/** The least food: 1,500 kcal for men, 1,200 for women, or resting energy, whichever is highest. */
export const leastFood = (sex: 'male' | 'female' | null, restingKcal: number) =>
  Math.max(sex === 'female' ? 1200 : 1500, restingKcal);

/** The lightest anyone may aim for: a body mass index of 18.5. */
export const lightestFor = (heightCm: number) => 18.5 * (heightCm / 100) ** 2;

/** 171.6 lb, 5 ft 10, 23, male, some walking. The numbers are the ones GOAL-002 gives. */
export const SAMPLE: Person = {
  sex: 'male',
  ageYears: 23,
  heightCm: 177.8,
  weightKg: 77.84,
  restingKcal: 1780,
  burnKcal: 2580,
  noLossTargets: false,
};
export const person = (over: Partial<Person>): Person => ({ ...SAMPLE, ...over });
export const fromBody = (b: Body, activity: number): Person =>
  person({ ...b, restingKcal: restingOf(b), burnKcal: restingOf(b) * activity });

/** The same body as the app's own profile. Only the year of birth is kept there. */
export const profileOf = (b: Body, over: Partial<Profile> = {}): Profile => ({
  ...DEFAULT_PROFILE,
  sex: b.sex,
  heightCm: b.heightCm,
  weightKg: b.weightKg,
  birthYear: NOW.getFullYear() - b.ageYears,
  ...over,
});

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
  /** From 14 to 90 years old, and from very light to very heavy. */
  const body = (): Body => ({
    sex: pick(['male', 'female']),
    ageYears: Math.floor(between(14, 91)),
    heightCm: between(140, 210),
    weightKg: between(35, 250),
  });
  return { between, pick, body, chance: (share: number) => next() < share };
}
