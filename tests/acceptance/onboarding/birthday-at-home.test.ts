/** @jest-environment ./tests/acceptance/onboarding/houston-time.js */
import { checkBirthDate } from '@/domain/onboarding';

/** The birthday counts where the person is. This phone is in Houston. `checkBirthDate` is explained in birth-date.test.ts. */
const under18 = (month: string, day: string, year: string, now: string) =>
  checkBirthDate({ month, day, year }, new Date(now)).under18;

describe('late on December 30 in Houston, when it is December 31 in London', () => {
  const EVENING = '2026-12-31T04:30:00.000Z';

  it('[ONB-016] an 18th birthday on December 30 goes on', () => {
    expect(under18('12', '30', '2008', EVENING)).toBe(false);
  });

  it('[ONB-016] an 18th birthday on December 31 is still tomorrow', () => {
    expect(under18('12', '31', '2008', EVENING)).toBe(true);
  });
});

describe('around midnight in Houston', () => {
  it('[ONB-016] a minute before midnight it is still tomorrow', () => {
    expect(under18('07', '05', '2008', '2026-07-05T04:59:00.000Z')).toBe(true);
  });

  it('[ONB-016] at midnight it is today', () => {
    expect(under18('07', '05', '2008', '2026-07-05T05:00:00.000Z')).toBe(false);
  });
});

describe('on November 1, 2026, a day of 25 hours in Houston', () => {
  it('[ONB-016] a birthday on that day goes on from its first minute', () => {
    expect(under18('11', '01', '2008', '2026-11-01T05:01:00.000Z')).toBe(false);
  });

  it('[ONB-016] a birthday on the day after stops until its last minute', () => {
    expect(under18('11', '02', '2008', '2026-11-02T05:59:00.000Z')).toBe(true);
  });
});
