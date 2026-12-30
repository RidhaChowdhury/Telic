import { addDays, startOfDay } from '@/domain/dates';
import { healthFound } from '@/domain/onboarding';
import { scoreDay } from '@/domain/score';
import { DEFAULT_SETTINGS, type DayKey, type DayMetrics } from '@/domain/types';

/**
 * What the screen "From Apple Health" shows. From the app it uses, named here because no contract names it:
 *
 *   healthFound({ days, workouts, weightKg, heightCm, today, units }) of `@/domain/onboarding`
 *     days       DayMetrics, oldest first, the last one is today
 *     workouts   { activity, day } of each workout in Apple Health, with Apple's own name of the type
 *     units      { weight: 'lb' | 'kg', height: 'ft_in' | 'cm' }
 *   It gives
 *     recovery   { score, nights, firstScoreOn }: the score or null, the nights counted so far, and the weekday the first
 *                score is expected, in English and in full, or null
 *     rows       { label, value, detail } as texts, in the order of the screen. A thing Health does not have is no row
 *     asksWeight whether the screen has a field for the weight
 *     line       the sentence for somebody without a tracker, or null
 *
 * Which nights count is the app's own rule (docs/scoring.md): the 7 nights before last night. So with 3 nights behind it and
 * last night on top it says 3 of 7, as Today and Recovery do.
 */
const TODAY: DayKey = '2026-12-15'; // A Tuesday.
const ago = (n: number) => addDays(TODAY, -n);

type Morning = { hrv: number | null; restingHr: number | null; asleepMin: number | null };
const WORN: Morning = { hrv: 50, restingHr: 55, asleepMin: 465 };
const NOT_WORN: Morning = { hrv: null, restingHr: null, asleepMin: null };

function morning(day: DayKey, { hrv, restingHr, asleepMin }: Morning): DayMetrics {
  const end = new Date(startOfDay(day).getTime() + 7 * 3_600_000);
  const start = new Date(end.getTime() - (asleepMin ?? 0) * 60_000);
  const night = { asleepMin: asleepMin ?? 0, inBedMin: asleepMin ?? 0, deepMin: 0, remMin: 0, awakeMin: 0 };
  return {
    day,
    hrv,
    restingHr,
    restingHrCarried: false,
    sleep: asleepMin === null ? null : { day, start, end, ...night, sourceName: 'Watch' },
    steps: null,
    workouts: [],
    workoutMin: 0,
  };
}
/** So many nights before last night, then last night. */
const nights = (before: number, last: Morning = WORN, each: Morning = WORN) => [
  ...Array.from({ length: before }, (_, i) => morning(ago(before - i), each)),
  morning(TODAY, last),
];

const WORKOUTS = [
  { activity: 'climbing', day: ago(1) },
  { activity: 'climbing', day: ago(4) },
  { activity: 'cycling', day: ago(9) },
  { activity: 'traditionalStrengthTraining', day: ago(12) },
];
const found = (more: Partial<Parameters<typeof healthFound>[0]> = {}) =>
  healthFound({
    days: nights(30),
    workouts: WORKOUTS,
    weightKg: 77.84,
    heightCm: 177.8,
    today: TODAY,
    units: { weight: 'lb', height: 'ft_in' },
    ...more,
  });
/** The row whose label starts like this. */
const row = (rows: ReturnType<typeof healthFound>['rows'], label: RegExp) => rows.find((r) => label.test(r.label));

describe('a month with a Watch', () => {
  it('[ONB-007] shows weight and height in the units of the person', () => {
    expect(row(found().rows, /^weight/i)?.value).toBe('171.6 lb');
    expect(row(found().rows, /^height/i)?.value).toBe('5 ft 10 in');
    const metric = found({ units: { weight: 'kg', height: 'cm' } }).rows;
    expect(row(metric, /^weight/i)?.value).toBe('77.8 kg');
    expect(row(metric, /^height/i)?.value).toMatch(/^17(8|7\.8) cm$/);
  });

  it('[ONB-007] shows the average sleep of the nights that were recorded', () => {
    // 11 nights of 7:45 and 10 of 7:15. The five nights before them had no Watch, and must not pull it down.
    const worn = nights(20).map((d, i) => (i % 2 ? morning(d.day, { ...WORN, asleepMin: 435 }) : d));
    const gaps = Array.from({ length: 5 }, (_, i) => morning(ago(25 - i), NOT_WORN));
    expect(row(found({ days: [...gaps, ...worn] }).rows, /^sleep/i)?.value).toBe('7h 31m');
  });

  it('[ONB-007] shows the resting heart rate', () => {
    expect(row(found().rows, /^resting heart rate/i)?.value).toBe('55 bpm');
  });

  it('[ONB-007] shows the sessions of 30 days with their types, each type once', () => {
    const sessions = row(found().rows, /^sessions/i);

    expect(sessions?.value).toBe('4');
    expect(sessions?.detail).toMatch(/^climbing, biking, lifting$/i);
  });

  it('[ONB-007] leaves out a session of more than 30 days ago', () => {
    const workouts = [...WORKOUTS, { activity: 'rowing', day: ago(31) }];
    const sessions = row(found({ workouts }).rows, /^sessions/i);

    expect(sessions?.value).toBe('4');
    expect(sessions?.detail).not.toMatch(/rowing/i);
  });

  it('[ONB-007] shows a first recovery score, the same one Today will show', () => {
    const days = nights(30, { hrv: 44, restingHr: 57, asleepMin: 440 });
    const { score } = scoreDay(days, DEFAULT_SETTINGS);

    expect(score).not.toBeNull();
    expect(found({ days }).recovery).toMatchObject({ score, firstScoreOn: null });
  });

  it('[ONB-007] shows it with 7 nights behind it', () => {
    expect(found({ days: nights(7) }).recovery.score).toEqual(expect.any(Number));
  });

  it('[ONB-007] leaves out a row for what Health does not have, and shows no 0 for it', () => {
    const { rows } = found({ heightCm: null, workouts: [] });

    expect(row(rows, /^height/i)).toBeUndefined();
    expect(rows.map((r) => r.value)).not.toContain('0');
    expect(rows.map((r) => r.value).join()).not.toMatch(/null|undefined|NaN/);
  });
});

describe('the first nights', () => {
  it('[ONB-008] three nights: 3 of 7, no score, and the first one is expected on Saturday', () => {
    expect(found({ days: nights(3) }).recovery).toEqual({ score: null, nights: 3, firstScoreOn: 'Saturday' });
  });

  it('[ONB-008] when last night was not recorded it takes a day longer', () => {
    expect(found({ days: nights(3, NOT_WORN) }).recovery).toEqual({ score: null, nights: 3, firstScoreOn: 'Sunday' });
  });

  it('[ONB-008] six nights: the first score comes tomorrow', () => {
    expect(found({ days: nights(6) }).recovery).toEqual({ score: null, nights: 6, firstScoreOn: 'Wednesday' });
  });

  it('[ONB-008] counts nights with a reading, not days that went by', () => {
    const days = nights(20).map((d, i) => (i < 17 ? morning(d.day, NOT_WORN) : d));
    expect(found({ days }).recovery).toEqual({ score: null, nights: 3, firstScoreOn: 'Saturday' });
  });
});

describe('no sleep, HRV or resting heart rate', () => {
  const bare = { days: nights(30, NOT_WORN, NOT_WORN), workouts: [] };

  it('[ONB-009] says that a score needs a tracker, and shows no score and no count', () => {
    const { recovery, line } = found(bare);

    expect(line).toMatch(/tracker|watch/i);
    expect(line).toMatch(/score/i);
    expect(recovery).toMatchObject({ score: null, firstScoreOn: null });
  });

  it('[ONB-009] asks for the weight when Health does not have it', () => {
    expect(found({ ...bare, weightKg: null }).asksWeight).toBe(true);
  });

  it('[ONB-009] does not ask for a weight Health has', () => {
    const shown = found(bare);

    expect(shown.asksWeight).toBe(false);
    expect(row(shown.rows, /^weight/i)?.value).toBe('171.6 lb');
  });

  it('[ONB-009] says nothing about a tracker to somebody who wears one', () => {
    expect(found().line).toBeNull();
    expect(found({ days: nights(3) }).line).toBeNull();
  });
});
