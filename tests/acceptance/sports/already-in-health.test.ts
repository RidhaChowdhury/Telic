import { SportList } from '@/contracts/entities/profile';
import { sportsFromHealth } from '@/domain/sports';

/**
 * What Apple Health puts in Your order before anything is picked. From the app it uses, named here because no contract
 * names it:
 *
 *   sportsFromHealth(workouts, today) of `@/domain/sports`, where each workout is { activity, day } with Apple's own name of
 *   the type. It gives { sports, line }: sports as the contract's SportList has them, and the line that says where they came
 *   from, or null.
 *
 * In which order they stand is not tested: no document says it.
 */
const TODAY = '2026-12-30';
const from = (...workouts: (readonly [activity: string, day: string])[]) =>
  sportsFromHealth(
    workouts.map(([activity, day]) => ({ activity, day })),
    TODAY,
  );
const ids = (...workouts: Parameters<typeof from>) =>
  from(...workouts)
    .sports.map((s) => s.id)
    .sort();

describe('workouts of the last 30 days', () => {
  it('[SPORT-002] each known type is in the list, once', () => {
    expect(ids(['climbing', '2026-12-29'], ['cycling', '2026-12-20'], ['climbing', '2026-12-10'])).toEqual(['bike', 'climb']);
  });

  it.each([
    ['swimming', 'swim'],
    ['running', 'run'],
    ['traditionalStrengthTraining', 'lift'],
    ['flexibility', 'mobility'],
    ['rowing', 'row'],
    ['hiking', 'hike'],
    ['pickleball', 'pickleball'],
    ['americanFootball', 'football'],
    ['yoga', 'yoga'],
    ['downhillSkiing', 'ski'],
  ])('[SPORT-002] what Apple calls %s is %s', (activity, id) => {
    expect(ids([activity, '2026-12-29'])).toEqual([id]);
  });

  it('[SPORT-002] one line says that they came from Apple Health, and names each', () => {
    const { line } = from(['climbing', '2026-12-29'], ['cycling', '2026-12-20']);

    expect(line).toMatch(/Apple Health/);
    expect(line).toMatch(/climbing/i);
    expect(line).toMatch(/biking/i);
    expect(line).not.toContain('\n');
  });

  it('[SPORT-002] they can be saved as they are', () => {
    const { sports } = from(['climbing', '2026-12-29'], ['swimming', '2026-12-28']);

    expect(SportList.parse({ sports })).toEqual({ sports });
  });
});

describe('what is not taken', () => {
  it('[SPORT-002] a workout of more than 30 days ago', () => {
    expect(from(['climbing', '2026-11-20'])).toEqual({ sports: [], line: null });
  });

  it('[SPORT-002] a workout of a type Telic does not know', () => {
    expect(ids(['other', '2026-12-29'], ['running', '2026-12-29'])).toEqual(['run']);
  });

  it('[SPORT-002] with nothing in Apple Health there is no line', () => {
    expect(from()).toEqual({ sports: [], line: null });
  });

  it('[SPORT-002] never more than the 12 the list can hold', () => {
    const many =
      'climbing cycling swimming running rowing hiking tennis pickleball soccer basketball volleyball yoga pilates badminton boxing';
    const { sports } = from(...many.split(' ').map((activity) => [activity, '2026-12-29'] as const));

    expect(sports).toHaveLength(12);
    expect(new Set(sports.map((s) => s.id)).size).toBe(12);
  });
});
