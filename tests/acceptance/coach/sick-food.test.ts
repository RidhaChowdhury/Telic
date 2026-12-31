import type { BodyOf } from '@/contracts/records';
import { imBack } from '@/domain/coach/situations';
import * as nutrition from '@/domain/nutrition';

import { setClock } from '../data/app';

import { bodyOf, knows, somebody, SOMEBODY } from './coach-somebody';
import { putAway, withCoach, type CoachPhone, type Quick } from './coach-phone';

/**
 * Food while somebody is sick: what holds their weight, whatever the goal is. One function gives the target of a day, with
 * every situation counted in, so Today, Food, Settings and the coach show the same number (FOOD-039):
 *
 *   foodTargetOn({ profile, target, situations, trainingMin, now })   from `@/domain/nutrition`
 *
 * `target` is the saved record or null, and `trainingMin` what the plan has for that day. On any other day the number is the
 * one there was before the pause. How training counts in it on such a day is still a question of FOOD-039.
 */
interface Given {
  readonly profile: BodyOf<'profile'>;
  readonly target: BodyOf<'target'> | null;
  readonly situations: readonly BodyOf<'situation'>[];
  readonly trainingMin: number;
  readonly now: Date;
}
const { foodTargetOn } = nutrition as unknown as {
  foodTargetOn(given: Given): { readonly kcal: number; readonly proteinG: number } | null;
};

const SICK: BodyOf<'situation'> = { id: 's-1', kind: 'sick', from: '2026-12-29', until: null, detail: [], minutes: null };
const NOON = '2026-12-30T12:00:00.000Z';
const on = (over: Partial<BodyOf<'profile'>>, rest: Partial<Given> = {}) =>
  foodTargetOn({
    profile: { ...SOMEBODY, ...over },
    target: null,
    situations: [],
    trainingMin: 0,
    now: new Date(NOON),
    ...rest,
  })?.kcal;
const sick = { situations: [SICK] };
/** What this body uses in a day without training, to the 10 that targets are given in. */
const uses = (over: Partial<BodyOf<'profile'>> = {}) => Math.round(bodyOf(over).burnKcal / 10) * 10;

describe('the target of a day while somebody is sick', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(NOON) });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([
    ['lose', 'gentle'],
    ['lose', 'push'],
    ['maintain', 'steady'],
    ['gain', 'steady'],
    ['gain', 'push'],
  ] as const)('[COACH-006] holds their weight when the goal is to %s, %s', (goal, intensity) => {
    expect(uses()).toBe(2530);
    expect(on({ goal, intensity }, sick)).toBe(2530);
  });

  it('[COACH-006] is another number on a day when they are well, so it was the pause that did it', () => {
    expect(on({ goal: 'lose' })).toBeLessThan(2530);
    expect(on({ goal: 'gain' })).toBeGreaterThan(2530);
  });

  it('[COACH-006] has nothing in it for the training that is paused', () => {
    expect(on({ goal: 'lose' }, { ...sick, trainingMin: 90 })).toBe(2530);
  });

  it('[COACH-006] goes before a lower target that was saved', () => {
    const basis = { sex: SOMEBODY.sex, restingKcal: 1745 };
    const target = { from: '2026-11-02', kcal: 2000, proteinG: 150, carbsG: 215, fatG: 60, adjustKcal: -100, basis };
    expect(on({ goal: 'lose' }, { ...sick, target })).toBe(2530);
  });

  it('[COACH-006] holds up to the last day they are sick, and not after it', () => {
    const over = { situations: [{ ...SICK, until: '2026-12-30' }] };
    const at = (iso: string) => on({ goal: 'lose' }, { ...over, now: new Date(iso) });
    expect(at('2026-12-30T23:59:00.000Z')).toBe(2530);
    expect(at('2026-12-31T04:30:00.000Z')).toBe(on({ goal: 'lose' }));
  });

  it('[COACH-006] is the old one again from the day they say that they are back', () => {
    const back = { situations: imBack([SICK], '2026-12-30') };
    expect(on({ goal: 'lose' }, back)).toBe(on({ goal: 'lose' }));
  });

  it.each(['hurting', 'travel', 'short-on-time'] as const)('[COACH-006] is not changed by anything else: %s', (kind) => {
    expect(on({ goal: 'lose' }, { situations: [{ ...SICK, kind }] })).toBe(on({ goal: 'lose' }));
  });

  it('[SAFE-002] is still none for somebody who may be under 18, or whose weight is not known', () => {
    expect(on({ birthYear: 2008 }, sick)).toBeUndefined();
    expect(on({ weightKg: null }, sick)).toBeUndefined();
  });
});

describe('on the phone', () => {
  let phone: CoachPhone;
  beforeEach(async () => {
    phone = await withCoach();
    await knows(phone, somebody({ goal: 'lose' }));
  });
  afterEach(putAway);

  const sets = async (change: Quick) => {
    const id = await phone.in((chat) => chat.quick(change));
    await phone.in((chat) => chat.hold(id));
    return id;
  };
  /** From what the phone has stored now. */
  const today = () =>
    foodTargetOn({
      profile: phone.holds('profile')[0]!,
      target: phone.holds('target')[0] ?? null,
      situations: phone.holds('situation'),
      trainingMin: 0,
      now: new Date(),
    })?.kcal;

  it('[COACH-006] Sick is held: food holds their weight from today, also after a new start', async () => {
    expect(today()).toBeLessThan(2530);
    await sets({ kind: 'sick' });
    expect(today()).toBe(2530);
    await phone.open();
    expect(today()).toBe(2530);
  });

  it('[COACH-006] the coach is told the same number', async () => {
    await sets({ kind: 'sick' });
    await phone.in((chat) => chat.send('How much should I eat?'));
    expect(phone.line.messages.at(-1)!.today).toMatch(/\b2,530\b/);
  });

  it('[COACH-006] put back, food is what it was', async () => {
    const before = today();
    const id = await sets({ kind: 'sick' });
    await phone.in((chat) => chat.putBack(id));
    expect(today()).toBe(before);
  });

  it('[COACH-006] so it is after I’m back, days later', async () => {
    const before = today();
    await sets({ kind: 'sick' });
    setClock('2027-01-03T12:00:00.000Z');
    // A new year makes them a year older by the year of birth, which is 5 kcal at rest.
    const well = foodTargetOn({
      profile: phone.holds('profile')[0]!,
      target: null,
      situations: [],
      trainingMin: 0,
      now: new Date(),
    })!.kcal;
    expect(Math.abs(well - before!)).toBeLessThanOrEqual(10);
    await sets({ kind: 'back' });
    expect(today()).toBe(well);
  });
});
