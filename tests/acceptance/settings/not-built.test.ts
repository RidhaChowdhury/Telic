import { listSettings, NOT_BUILT, readSetting, searchSettings, whatChanged } from '@/domain/settings';

import { FOUR, LINKS, person, TABLE_KEYS } from './table';

/**
 * SET-018, the part of Settings: a row that does nothing yet is absent wherever rows come from. The names are explained in
 * every-key.test.ts. That each row on a page works, and that nothing is promised there, is proven with the pages (S5-02).
 */
const changed = { 'a11y.speak': true, 'sport.mobility.holdSound': false, 'lift.rest.big': 210 };
const missing = ['a11y.speak', 'sport.mobility.holdSound', 'sport.mobility.sidePause'];
const now = { ...person(FOUR, changed), notBuilt: ['a11y.speak', 'sport.*.holdSound', 'sport.*.sidePause', 'lift.gyms'] };
const keys = (rows: readonly { key: string }[]) => rows.map((row) => row.key);

describe('a row that does nothing yet', () => {
  it('[SET-018] is not listed, and all the others are', () => {
    const all = keys(listSettings(person(FOUR, changed)));
    expect(all).toEqual(expect.arrayContaining(missing));
    expect(keys(listSettings(now))).toEqual(all.filter((key) => !missing.includes(key)));
  });

  it.each([
    ['voiceover', 'a11y.speak'],
    ['mobility', 'sport.mobility.holdSound'],
    ['plates', 'lift.gyms'],
  ])('[SET-018] is not found by a search either: "%s"', (text, key) => {
    expect(keys(searchSettings(text, person(FOUR, changed)))).toContain(key);
    expect(keys(searchSettings(text, now))).not.toContain(key);
  });

  it('[SET-018] is not under What you changed, and what was stored stays', () => {
    expect(keys(whatChanged(now))).toEqual(['lift.rest.big']);
    expect(readSetting(changed, 'a11y.speak')).toBe(true);
  });

  it('[SET-018] is named by its key in the table, or it would show after all', () => {
    expect(NOT_BUILT.filter((key) => !TABLE_KEYS.includes(key) && !LINKS.includes(key))).toEqual([]);
  });
});
