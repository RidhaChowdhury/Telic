import { creatineRow } from '@/domain/water';

/**
 * The creatine row on the water sheet.
 *
 *   creatineRow({ supplements, doses, today, clock })  ->  the row, or null when nothing about creatine may be shown
 *     supplements  what the person says they take, as lower-case words: ['creatine']
 *     doses        the logged doses of creatine: { id, day, at, grams }. `day` is the day on the phone
 *     today        the day on the phone
 *     clock        '12_hour' or '24_hour'
 *   The row holds its words as strings, under any names, and `canAdd`: whether it has a control that logs a dose.
 *
 * Where doses and supplements are kept is not decided, so these tests start after they were read.
 */
type Input = Parameters<typeof creatineRow>[0];
type Dose = Input['doses'][number];

const TODAY = '2026-12-30';
const dose = (day: string, time = '14:05', grams = 5): Dose => ({
  id: `c-${day}-${time}`,
  day,
  at: `${day}T${time}:00.000Z`,
  grams,
});
const row = (input: Partial<Input> = {}) => creatineRow({ supplements: [], doses: [], today: TODAY, clock: '12_hour', ...input });
/** "5 g", and not the end of "2.5 g". */
const FIVE = /(?<![\d.])5 g\b/;
/** Every word on the row, in one line. */
const said = (shown: ReturnType<typeof creatineRow>) =>
  Object.values(shown ?? {})
    .filter((value) => typeof value === 'string')
    .join(' | ');

describe('who sees creatine', () => {
  it('[WATER-009] nothing is shown to somebody who does not take it and never logged it', () => {
    expect(row()).toBeNull();
  });

  it('[WATER-009] nothing is shown to somebody who only takes something else', () => {
    expect(row({ supplements: ['magnesium', 'vitamin d'] })).toBeNull();
  });

  it('[WATER-009] nothing is shown when the last dose was 31 days ago', () => {
    expect(row({ doses: [dose('2026-11-29')] })).toBeNull();
  });

  it('[WATER-009] nothing is shown when the last dose was a year ago', () => {
    expect(row({ doses: [dose('2025-12-30')] })).toBeNull();
  });

  it('[WATER-009] the row is shown when a dose was logged 29 days ago, also without a supplement list', () => {
    const shown = row({ doses: [dose('2026-12-01')] });
    expect(said(shown)).toMatch(/creatine/i);
    expect(shown?.canAdd).toBe(true);
  });

  it('[WATER-009] the row is shown to somebody who takes creatine and has not logged it yet', () => {
    const shown = row({ supplements: ['creatine'] });
    expect(said(shown)).toMatch(/creatine/i);
    expect(shown?.canAdd).toBe(true);
  });
});

describe('creatine that was logged today', () => {
  it('[WATER-010] the row says the dose and the time', () => {
    const words = said(row({ supplements: ['creatine'], doses: [dose(TODAY)] }));
    expect(words).toMatch(FIVE);
    expect(words).toContain('2:05 PM');
  });

  it('[WATER-010] the time follows a 24-hour clock', () => {
    const words = said(row({ supplements: ['creatine'], doses: [dose(TODAY)], clock: '24_hour' }));
    expect(words).toContain('14:05');
    expect(words).not.toMatch(/[AP]M/);
  });

  it('[WATER-010] the dose is the one that was taken, not a usual one', () => {
    const words = said(row({ supplements: ['creatine'], doses: [dose('2026-12-29'), dose(TODAY, '08:30', 2.5)] }));
    expect(words).toMatch(/\b2\.5 g\b/);
    expect(words).not.toMatch(FIVE);
    expect(words).toContain('8:30 AM');
  });

  it('[WATER-010] there is no control for a second dose', () => {
    expect(row({ supplements: ['creatine'], doses: [dose(TODAY)] })?.canAdd).toBe(false);
  });

  it('[WATER-010] that also holds for somebody without creatine on their supplement list', () => {
    const shown = row({ doses: [dose(TODAY)] });
    expect(said(shown)).toContain('2:05 PM');
    expect(shown?.canAdd).toBe(false);
  });

  it('[WATER-010] a dose at 11:59 PM does not count as today after midnight', () => {
    const shown = row({ supplements: ['creatine'], doses: [dose('2026-12-29', '23:59')] });
    expect(shown?.canAdd).toBe(true);
    expect(said(shown)).not.toContain('11:59');
  });

  it('[WATER-010] a dose late in the evening counts for the day on the phone, not the day in UTC', () => {
    const late: Dose = { id: 'late', day: TODAY, at: '2026-12-31T05:40:00.000Z', grams: 5 };
    expect(row({ supplements: ['creatine'], doses: [late] })?.canAdd).toBe(false);
  });

  it('[WATER-010] a dose that was taken back can be logged again', () => {
    expect(row({ supplements: ['creatine'], doses: [] })?.canAdd).toBe(true);
  });
});
