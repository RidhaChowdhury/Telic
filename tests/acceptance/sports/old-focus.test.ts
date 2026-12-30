import { SportList } from '@/contracts/entities/profile';
import { sportsFromFocus } from '@/domain/sports';

/**
 * SPORT-015 as a rule. From the app it uses, named here because no contract names it:
 *
 *   sportsFromFocus(focus) of `@/domain/sports`: the sports of an old profile, as the contract's SportList has them.
 *
 * That the update itself keeps them and asks nothing is in tests/acceptance/onboarding/over.test.ts.
 */
describe('a profile from before the update', () => {
  it.each([
    ['lifting', ['lift']],
    ['running', ['run']],
    ['hybrid', ['lift', 'run']],
    ['general', []],
  ] as const)('[SPORT-015] %s', (focus, ids) => {
    expect(sportsFromFocus(focus).map((s) => s.id)).toEqual(ids);
  });

  it('[SPORT-015] gives sports that can be saved, each with a name and no goal or fixed day made up', () => {
    const sports = sportsFromFocus('hybrid');

    expect(SportList.parse({ sports })).toEqual({ sports });
    expect(sports).toEqual([
      { id: 'lift', name: 'Lifting', aim: null, fixedDays: [] },
      { id: 'run', name: 'Running', aim: null, fixedDays: [] },
    ]);
  });
});
