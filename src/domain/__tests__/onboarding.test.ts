import { buildDailyMetrics } from '../metrics';
import { DEFAULT_PROFILE } from '../log';
import { foodTarget, noFoodTargetReason } from '../nutrition';
import { missingFields, paceLabel, profileFromSummary, summarizeHealth } from '../onboarding';
import { steadyRaw } from './helpers';

const today = '2026-12-21';
const now = new Date(2026, 11, 21, 8, 0);

describe('summarizeHealth', () => {
  const raw = steadyRaw(today, 40);
  const days = buildDailyMetrics(raw, '2026-11-12', today);

  it('reads sleep, resting HR and HRV from Health', () => {
    const s = summarizeHealth({
      today,
      now,
      days,
      latestWeightKg: 90,
      characteristics: { sex: 'male', birthYear: 2003, heightCm: 178 },
    });
    expect(s.avgSleepMin).toBe(480);
    expect(s.restingHr).toBeGreaterThanOrEqual(54);
    expect(s.restingHr).toBeLessThanOrEqual(56);
    expect(s.hasHrv).toBe(true);
    expect(s.age).toBe(23);
    expect(missingFields(s)).toEqual([]);
  });

  it('flags missing HRV (Fitbit via Google Health) and missing profile fields', () => {
    const noHrv = buildDailyMetrics({ ...raw, hrv: [] }, '2026-11-12', today);
    const s = summarizeHealth({
      today,
      now,
      days: noHrv,
      latestWeightKg: null,
      characteristics: { sex: null, birthYear: null, heightCm: 178 },
    });
    expect(s.hasHrv).toBe(false);
    expect(missingFields(s)).toEqual(['weightKg', 'birthYear', 'sex']);
  });

  it('lets typed edits win over Health values', () => {
    const s = summarizeHealth({
      today,
      now,
      days,
      latestWeightKg: 90.04,
      characteristics: { sex: 'male', birthYear: 2003, heightCm: 177.6 },
    });
    expect(profileFromSummary(s, {})).toEqual({ sex: 'male', birthYear: 2003, heightCm: 178, weightKg: 90 });
    expect(profileFromSummary(s, { weightKg: 88 }).weightKg).toBe(88);
  });
});

describe('weight-loss guardrails', () => {
  const base = {
    ...DEFAULT_PROFILE,
    sex: 'female' as const,
    birthYear: 1998,
    heightCm: 165,
    weightKg: 70,
    goal: 'lose' as const,
  };

  it('turns a loss goal into maintenance when under 18 or pregnant', () => {
    const normal = foodTarget(base, 0, now)!;
    const guarded = foodTarget({ ...base, noLossTargets: true }, 0, now)!;
    expect(guarded.kcal).toBeGreaterThan(normal.kcal);
    expect(guarded.weeklyChangeKg).toBeCloseTo(0, 1);
    expect(paceLabel({ ...base, noLossTargets: true }, now)).toBe('Hold steady');
  });

  it('shows no loss to somebody who gets no target that loses', () => {
    expect(paceLabel({ ...base, birthYear: now.getFullYear() - 18 }, now)).toBe('No target yet');
    expect(paceLabel({ ...base, goal: 'gain', birthYear: now.getFullYear() - 14 }, now)).toBe('No target yet');
    expect(paceLabel({ ...base, birthYear: null }, now)).toBe('No target yet');
    expect(paceLabel({ ...base, birthYear: now.getFullYear() - 19 }, now)).toBe('0.8 lb a week');
    expect(paceLabel({ ...base, weightKg: 50 }, now)).toBe('Hold steady');
    expect(noFoodTargetReason({ ...base, birthYear: now.getFullYear() - 18 })).toBe('under_18');
    expect(noFoodTargetReason({ ...base, heightCm: null })).toBe('details');
  });

  it('never shows a loss pace above 1% of body weight', () => {
    expect(paceLabel({ ...base, intensity: 'push', weightUnit: 'kg' }, now)).toBe('0.5 kg a week');
    expect(paceLabel({ ...base, intensity: 'gentle', weightUnit: 'lb' }, now)).toBe('0.4 lb a week');
  });
});
