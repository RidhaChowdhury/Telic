import { addDays } from './dates';
import { fromKg, type Profile, type Sex } from './log';
import { LOSS_RATE, GAIN_RATE, MAX_LOSS_RATE } from './nutrition';
import { lightestKg } from './safety';
import type { DayKey, DayMetrics } from './types';

/** What Apple Health knows about the person itself (HealthKit characteristics and height). */
export interface HealthCharacteristics {
  readonly sex: Sex | null;
  readonly birthYear: number | null;
  readonly heightCm: number | null;
}

export const NO_CHARACTERISTICS: HealthCharacteristics = { sex: null, birthYear: null, heightCm: null };

/** The "From Apple Health" list on onboarding: read, shown, never typed. */
export interface HealthSummary {
  readonly weightKg: number | null;
  readonly heightCm: number | null;
  readonly sex: Sex | null;
  readonly age: number | null;
  readonly birthYear: number | null;
  /** Average minutes asleep over the nights that have sleep, last 30 days. */
  readonly avgSleepMin: number | null;
  /** Median resting heart rate, last 30 days. */
  readonly restingHr: number | null;
  /** Workouts in the last 30 days, from any app. */
  readonly workouts30: number;
  /** Whether any HRV reading exists. Fitbit via Google Health writes none. */
  readonly hasHrv: boolean;
}

function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function summarizeHealth(args: {
  today: DayKey;
  now: Date;
  days: readonly DayMetrics[];
  latestWeightKg: number | null;
  characteristics: HealthCharacteristics;
}): HealthSummary {
  const { today, now, days, latestWeightKg, characteristics } = args;
  const from = addDays(today, -29);
  const recent = days.filter((d) => d.day >= from && d.day <= today);
  const sleeps = recent.map((d) => d.sleep?.asleepMin ?? 0).filter((v) => v > 0);
  const rhrs = recent.map((d) => d.restingHr).filter((v): v is number => v !== null);
  const age = characteristics.birthYear ? now.getFullYear() - characteristics.birthYear : null;
  return {
    weightKg: latestWeightKg,
    heightCm: characteristics.heightCm,
    sex: characteristics.sex,
    age,
    birthYear: characteristics.birthYear,
    avgSleepMin: sleeps.length ? Math.round(sleeps.reduce((a, b) => a + b, 0) / sleeps.length) : null,
    restingHr: (() => {
      const m = median(rhrs);
      return m === null ? null : Math.round(m);
    })(),
    workouts30: recent.reduce((a, d) => a + d.workouts.length, 0),
    hasHrv: days.some((d) => d.hrv !== null),
  };
}

/** Profile fields onboarding fills from Health. Typed values (edits) win over Health. */
export function profileFromSummary(s: HealthSummary, edits: Partial<Profile>): Partial<Profile> {
  return {
    sex: edits.sex ?? s.sex,
    birthYear: edits.birthYear ?? s.birthYear,
    heightCm: edits.heightCm ?? (s.heightCm === null ? null : Math.round(s.heightCm)),
    weightKg: edits.weightKg ?? (s.weightKg === null ? null : Math.round(s.weightKg * 10) / 10),
  };
}

/** Fields onboarding still has to ask for, because Health had nothing. */
export function missingFields(s: HealthSummary): ('sex' | 'birthYear' | 'heightCm' | 'weightKg')[] {
  const out: ('sex' | 'birthYear' | 'heightCm' | 'weightKg')[] = [];
  if (s.weightKg === null) out.push('weightKg');
  if (s.heightCm === null) out.push('heightCm');
  if (s.birthYear === null) out.push('birthYear');
  if (s.sex === null) out.push('sex');
  return out;
}

/** "0.5 lb a week" for the goal step. Loss never shows above 1% of body weight, nor to somebody whose food target allows none. */
export function paceLabel(
  p: Pick<Profile, 'goal' | 'intensity' | 'weightKg' | 'heightCm' | 'birthYear' | 'weightUnit' | 'noLossTargets'>,
  now: Date,
): string {
  // Only the year of birth is known, so the birthday may still be ahead.
  const young = p.birthYear !== null && now.getFullYear() - p.birthYear <= 18;
  const light = p.weightKg !== null && p.heightCm !== null && p.weightKg <= lightestKg(p.heightCm);
  if (p.goal === 'maintain') return 'Hold steady';
  // Somebody who switched on "Under 18 or pregnant" and gave no year may be under 18.
  if (young || (p.noLossTargets && p.birthYear === null)) return 'No target yet';
  if (p.goal === 'lose' && (p.noLossTargets || light)) return 'Hold steady';
  const rate = p.goal === 'lose' ? Math.min(LOSS_RATE[p.intensity], MAX_LOSS_RATE) : GAIN_RATE[p.intensity];
  if (p.weightKg === null) return `${(rate * 100).toFixed(2).replace(/0$/, '')}% of body weight a week`;
  const kg = rate * p.weightKg;
  const value = fromKg(kg, p.weightUnit);
  return `${value.toFixed(1)} ${p.weightUnit} a week`;
}
