import { toggleLiftDay } from './builder';

const [MON, TUE, WED, THU, FRI, SAT, SUN] = [0, 1, 2, 3, 4, 5, 6] as const;

/** The tapping itself is in .maestro/accept/plan-build.yml. */
describe('tapping a weekday in step 1', () => {
  it('[PLAN-002] a day without lifting becomes a lifting day, in its place in the week', () => {
    expect(toggleLiftDay([MON, FRI], WED)).toEqual([MON, WED, FRI]);
  });

  it('[PLAN-002] a lifting day becomes a day without lifting', () => {
    expect(toggleLiftDay([MON, WED, FRI], WED)).toEqual([MON, FRI]);
  });

  it('[PLAN-002] with 2 lifting days neither can be taken away', () => {
    expect(toggleLiftDay([MON, THU], MON)).toEqual([MON, THU]);
    expect(toggleLiftDay([MON, THU], THU)).toEqual([MON, THU]);
  });

  it('[PLAN-002] with 6 lifting days there is no seventh', () => {
    const six = [MON, TUE, WED, THU, FRI, SAT];
    expect(toggleLiftDay(six, SUN)).toEqual(six);
  });

  it('[PLAN-002] a sixth day can be added, and one of 3 taken away', () => {
    expect(toggleLiftDay([MON, TUE, WED, THU, FRI], SUN)).toHaveLength(6);
    expect(toggleLiftDay([MON, WED, SUN], SUN)).toHaveLength(2);
  });
});
