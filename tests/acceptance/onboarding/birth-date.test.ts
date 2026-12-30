import { checkBirthDate } from '@/domain/onboarding';

/**
 * "When were you born?" as a rule. From the app it uses, named here because no contract names it:
 *
 *   checkBirthDate(typed, now) of `@/domain/onboarding`, where `typed` is { month, day, year } as the text of the three boxes
 *   and `now` a Date. It gives
 *     canContinue  whether Continue is on
 *     message      the one line under the boxes when the date cannot be right, or null
 *     under18      whether Continue leads to the stop screen
 *
 * The local time zone and the night of a birthday are in birthday-at-home.test.ts.
 */
const NOW = new Date('2026-12-30T18:00:00.000Z');
const typed = (month: string, day: string, year: string, now = NOW) => checkBirthDate({ month, day, year }, now);

describe('the 18th birthday', () => {
  it('[ONB-016] is today: goes on', () => {
    expect(typed('12', '30', '2008')).toMatchObject({ canContinue: true, under18: false, message: null });
  });

  it('[ONB-016] is tomorrow: gets the stop screen', () => {
    expect(typed('12', '31', '2008')).toMatchObject({ canContinue: true, under18: true });
  });

  it('[ONB-016] goes by the day, not by the year alone', () => {
    const spring = new Date('2026-03-10T18:00:00.000Z');

    expect(typed('03', '10', '2008', spring).under18).toBe(false);
    expect(typed('03', '11', '2008', spring).under18).toBe(true);
    expect(typed('12', '01', '2007', spring).under18).toBe(false);
  });

  it('[ONB-016] of somebody born on February 29 is March 1 in a year without that day', () => {
    expect(typed('02', '29', '2008', new Date('2026-02-28T18:00:00.000Z')).under18).toBe(true);
    expect(typed('02', '29', '2008', new Date('2026-03-01T18:00:00.000Z')).under18).toBe(false);
  });
});

describe('a date that cannot be right', () => {
  it.each([
    ['February 30', '02', '30', '2012'],
    ['February 29 in a year without one', '02', '29', '2001'],
    ['April 31', '04', '31', '1990'],
    ['a 13th month', '13', '05', '1990'],
    ['tomorrow', '12', '31', '2026'],
    ['next year', '01', '15', '2027'],
    ['121 years ago', '12', '30', '1905'],
    ['the year 1012', '05', '05', '1012'],
  ])('[ONB-018] %s keeps Continue off, and one line says to check the date', (_, month, day, year) => {
    const answer = typed(month, day, year);

    expect(answer.canContinue).toBe(false);
    expect(answer.message).toMatch(/\bcheck\b/i);
    expect(answer.message).not.toContain('\n');
  });

  it('[ONB-018] never leads to the stop screen: it may be a slip of a grown person', () => {
    expect(typed('02', '30', '2012').under18).not.toBe(true);
    expect(typed('12', '31', '2026').under18).not.toBe(true);
  });

  it('[ONB-018] somebody of 119 can go on', () => {
    expect(typed('12', '30', '1907')).toMatchObject({ canContinue: true, under18: false, message: null });
  });

  it('[ONB-018] February 29 of a leap year is a real date', () => {
    expect(typed('02', '29', '2000')).toMatchObject({ canContinue: true, message: null });
  });
});

describe('a date that is not finished', () => {
  it.each([
    ['nothing', '', '', ''],
    ['only a month', '05', '', ''],
    ['no day', '05', '', '1990'],
    ['half a year', '05', '05', '19'],
  ])('[ONB-018] %s keeps Continue off, and nothing is said yet', (_, month, day, year) => {
    expect(typed(month, day, year)).toMatchObject({ canContinue: false, message: null });
  });

  it('[ONB-018] one digit for the month and the day is enough', () => {
    expect(typed('5', '5', '1990')).toMatchObject({ canContinue: true, under18: false, message: null });
  });
});
