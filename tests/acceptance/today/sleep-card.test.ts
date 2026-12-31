import { addDays } from '@/domain/dates';
import { scoreDay } from '@/domain/score';
import { sleepCard } from '@/domain/today';
import { DEFAULT_SETTINGS } from '@/domain/types';

import { WEDNESDAY } from './day';
import { NO_SLEEP, nights, type Slept } from './nights';

/**
 * sleepCard(days, sleepTargetMin) -> { title, line }. `days` is what the score of Recovery is worked out from, this morning last.
 * An ordinary night here is in bed at 22:50 and up at 06:47, with 10 minutes awake. The words are in docs/specs/today.md, section 7.
 */
const card = (last: Slept | typeof NO_SLEEP, target = 480, before = 30) => sleepCard(nights(WEDNESDAY, last, before), target);
/** 362 minutes asleep. */
const SHORT: Slept = { bed: '22:57', up: '05:12', awakeMin: 13 };
const ORDINARY: Slept = { bed: '22:50', up: '06:47', awakeMin: 10 };

describe('the sleep card', () => {
  it('[TODAY-024] 362 minutes, up at 05:12 and not 06:47: how short it was, and why', () => {
    expect(card(SHORT)).toMatchObject({
      title: 'You slept 6h 02m',
      line: '1h 58m short · woke 1h 35m earlier than usual',
    });
  });

  it.each([
    [480, '1h 58m short'],
    [450, '1h 28m short'],
    [600, '3h 58m short'],
  ])('[TODAY-024] has the sleep and the target of Recovery, with a target of %i minutes', (target, short) => {
    const days = nights(WEDNESDAY, SHORT);
    const { value, baseline } = scoreDay(days, { ...DEFAULT_SETTINGS, sleepNeedMin: target }).components.sleep;
    expect([value, baseline]).toEqual([362, target]);
    expect(sleepCard(days, target)).toMatchObject({ title: 'You slept 6h 02m', line: expect.stringContaining(short) });
  });

  it.each<[string, Slept, string]>([
    ['late to bed', { bed: '23:45', up: '06:47', awakeMin: 10 }, '1h 08m short · in bed 55m later than usual'],
    ['awake for long', { bed: '22:50', up: '06:47', awakeMin: 48 }, '51m short · awake 48m of it'],
    ['a little of each', { bed: '23:05', up: '06:40', awakeMin: 10 }, '35m short'],
    [
      'up early, but mostly late to bed',
      { bed: '02:05', up: '06:12', awakeMin: 10 },
      '4h 03m short · in bed 3h 15m later than usual',
    ],
  ])('[TODAY-024] names one cause: %s', (_, last, line) => {
    expect(card(last).line).toBe(line);
  });

  it('[TODAY-024] an odd night or two do not change what is usual', () => {
    const days = nights(WEDNESDAY, SHORT, 30, (ago) =>
      ago === 3 || ago === 9 ? { bed: '04:00', up: '12:30', awakeMin: 10 } : ORDINARY,
    );
    expect(sleepCard(days, 480).line).toBe('1h 58m short · woke 1h 35m earlier than usual');
  });

  it('[TODAY-024] knows the usual bedtime of somebody who goes to bed around midnight', () => {
    // 9 nights at 23:20, 11 at 23:50 and 9 at 00:20: usually 23:50.
    const bed = (ago: number) => (ago <= 9 ? '23:20' : ago <= 20 ? '23:50' : '00:20');
    const days = nights(WEDNESDAY, { bed: '00:45', up: '06:47', awakeMin: 10 }, 29, (ago) => ({ ...ORDINARY, bed: bed(ago) }));
    expect(sleepCard(days, 480).line).toBe('2h 08m short · in bed 55m later than usual');
  });

  it('[TODAY-024] says nothing about usual in the first nights', () => {
    expect(card(SHORT, 480, 5).line).toBe('1h 58m short');
    expect(card(SHORT, 480, 0).line).toBe('1h 58m short');
    expect(card(SHORT, 480, 8).line).toBe('1h 58m short · woke 1h 35m earlier than usual');
  });

  it.each([
    [472, 480, '8m short'],
    [476, 480, 'All 8 hours'],
    [480, 480, 'All 8 hours'],
    [484, 480, 'All 8 hours'],
    [418, 420, 'All 7 hours'],
  ])('[TODAY-024] %i minutes with a target of %i reads "%s"', (asleep, target, line) => {
    // To bed as always, and up when it was enough: never 30 minutes earlier than usual.
    const last = { bed: '22:50', asleepMin: asleep, awakeMin: 0 };
    const days = nights(WEDNESDAY, last, 30, () => ({ ...last, asleepMin: target }));
    expect(sleepCard(days, target).line).toBe(line);
  });

  it('[TODAY-024] says how much more it was than the target', () => {
    const days = nights(WEDNESDAY, { bed: '22:50', asleepMin: 492, awakeMin: 0 });
    expect(sleepCard(days, 480).line).toMatch(/^All 8 hours\b.*\band 12m more$/);
  });

  it('[TODAY-024] with no sleep recorded says so, and gives no hours', () => {
    const { title, line } = card(NO_SLEEP);
    expect(title).toBe('No sleep recorded');
    expect(`${title} ${line}`).not.toMatch(/\d/);
  });

  it("[TODAY-024] never shows last night's sleep from a night before", () => {
    const days = nights(WEDNESDAY, NO_SLEEP);
    expect(days.at(-2)).toMatchObject({ day: addDays(WEDNESDAY, -1), sleep: { asleepMin: 467 } });
    expect(sleepCard(days, 480).title).toBe('No sleep recorded');
  });
});
