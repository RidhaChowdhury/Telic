import { buildDailyMetrics } from '@/domain/metrics';

import { appleHealth, onThisPhone, type AppleHealth, type HealthType } from './health';

/**
 * The half of ONB-004 that needs no iPhone: after the sheet, what is allowed is read and the rest is missing, never 0. Apple's
 * sheet itself is in docs/build/PHONE_CHECKS.md. The id stands here in round brackets, so that scripts/checks/acceptance.mjs
 * goes on listing ONB-004 as something a person still has to see.
 *
 * From the app it uses `new AppleHealthSource().fetch({ start, end })` of `@/data/health/appleHealth.ios`.
 */
let health: AppleHealth;
beforeEach(() => {
  health = appleHealth();
  health.reading('hrv', '2026-12-30T04:00:00.000Z', 48);
  health.reading('restingHeartRate', '2026-12-30T07:00:00.000Z', 53);
  health.reading('steps', '2026-12-30T09:00:00.000Z', 6200);
  health.reading('bodyMass', '2026-12-30T07:30:00.000Z', 78);
  health.asleep('2026-12-29T23:00:00.000Z', '2026-12-30T06:30:00.000Z');
});

const DAY = '2026-12-30';
/** What the screens get for this day. */
const thisDay = async () => {
  const { AppleHealthSource } = onThisPhone(health, () =>
    jest.requireActual<typeof import('@/data/health/appleHealth.ios')>('@/data/health/appleHealth.ios'),
  );
  const raw = await new AppleHealthSource().fetch({
    start: new Date('2026-12-28T00:00:00.000Z'),
    end: new Date('2026-12-30T20:00:00.000Z'),
  });
  const [day] = buildDailyMetrics(raw, DAY, DAY);
  return {
    hrv: day!.hrv && Math.round(day!.hrv),
    restingHeartRate: day!.restingHr,
    steps: day!.steps,
    sleep: day!.sleep && day!.sleep.asleepMin,
    bodyMass: raw.bodyMassKg?.at(-1)?.value ?? null,
  };
};
const EVERYTHING = { hrv: 48, restingHeartRate: 53, steps: 6200, sleep: 450, bodyMass: 78 };
const NOTHING = { hrv: null, restingHeartRate: null, steps: null, sleep: null, bodyMass: null };

it('(ONB-004) with every type turned on, everything is read', async () => {
  expect(await thisDay()).toEqual(EVERYTHING);
});

it.each(Object.keys(EVERYTHING) as (keyof typeof EVERYTHING & HealthType)[])(
  '(ONB-004) with only %s turned on, that is read and the rest is missing',
  async (type) => {
    health.allowOnly(type);
    expect(await thisDay()).toEqual({ ...NOTHING, [type]: EVERYTHING[type] });
  },
);

it('(ONB-004) with every type turned off, everything is missing and nothing fails', async () => {
  health.allowOnly();
  expect(await thisDay()).toEqual(NOTHING);
});
