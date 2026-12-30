import { changeSetting, listSettings, readSetting, whatChanged } from '@/domain/settings';

import { doing, EVERYTHING, FOUR, LIFTS, otherValues, person, RUNS, settingsOf } from './table';

/** What you changed, and putting it back. The names are explained in every-key.test.ts. The screen is SET-010, a flow. */
const changedBy = (changed: Parameters<typeof person>[1], sports = FOUR) => whatChanged(person(sports, changed));

describe('what you changed', () => {
  it('[SET-003] is nothing on a new install', () => {
    expect(whatChanged(person(EVERYTHING))).toEqual([]);
  });

  it('[SET-003] says 3:30, was 3:00 when the rest after big lifts was changed', () => {
    const changed = changeSetting({}, 'lift.rest.big', 210);
    expect(changedBy(changed)).toMatchObject([
      { key: 'lift.rest.big', title: 'Big compounds', path: 'Lifting › Rest timer', value: '3:30', was: '3:00' },
    ]);
  });

  it('[SET-003] writes what it was in the units and the clock of now', () => {
    const rows = changedBy({ 'units.water': 'ml', 'water.goal': 3000, 'time.clock': '12_hour', 'notif.quiet.from': 1350 });
    const of = (key: string) => rows.find((row) => row.key === key)!;
    expect(of('water.goal').value).toBe('3,000 ml');
    expect(of('water.goal').was).toMatch(/^2,8\d\d ml$/);
    expect(of('notif.quiet.from').value.replace(/\s/g, ' ')).toBe('10:30 PM');
    expect(of('notif.quiet.from').was.replace(/\s/g, ' ')).toBe('10:00 PM');
  });

  it('[SET-003] counts a switch turned off, a number set to 0 and what is kept on this phone only', () => {
    const changed = { 'recovery.feel': false, 'sport.mobility.sidePause': 0, 'look.theme': 'dark' };
    expect(
      changedBy(changed)
        .map((row) => row.key)
        .sort(),
    ).toEqual(['look.theme', 'recovery.feel', 'sport.mobility.sidePause']);
  });

  it('[SET-003] leaves out a value that is the default, however it came to be stored', () => {
    expect(changedBy({ 'lift.rest.big': 180, 'privacy.crash': false, 'units.weight': 'kg' }).map((row) => row.key)).toEqual([
      'units.weight',
    ]);
  });

  it('[SET-003] leaves out facts about you and what this version does not know', () => {
    expect(changedBy({ 'me.sex': 'female', 'me.born': 1996, 'lift.newer': true })).toEqual([]);
  });
});

describe('putting a setting back', () => {
  it('[SET-003] leaves nothing of it in what is stored, for every setting', () => {
    const left = settingsOf(EVERYTHING).flatMap((setting) => {
      const [key, , fresh] = setting;
      const back = changeSetting({ [key]: otherValues(setting)[0]! }, key, fresh);
      return Object.keys(back);
    });
    expect(left).toEqual([]);
  });

  it('[SET-003] works from the row it is listed on, one after the other, until nothing is changed', () => {
    let changed: Parameters<typeof readSetting>[0] = { 'lift.rest.big': 210, 'sport.climb.effort': false, 'privacy.usage': true };
    for (const { key } of changedBy(changed)) changed = changeSetting(changed, key, readSetting({}, key));
    expect(changed).toEqual({});
    expect(readSetting(changed, 'privacy.usage')).toBe(false);
  });

  it('[SET-003] keeps what a newer version of the app stored', () => {
    const changed = { 'lift.newer': true, 'food.count': 'something newer', 'lift.rest.big': 210 };
    expect(changeSetting(changed, 'lift.rest.big', 180)).toEqual({ 'lift.newer': true, 'food.count': 'something newer' });
  });

  it('[SET-003] keeps the settings of a sport that was taken off the list, for when it comes back', () => {
    const before = { 'sport.run.effort': false, 'lift.rest.big': 210 };
    expect(changedBy(before, doing(LIFTS)).map((row) => row.key)).toEqual(['lift.rest.big']);
    const after = changeSetting(before, 'lift.rest.big', 180);
    expect(changedBy(after, doing(LIFTS, RUNS)).map((row) => row.key)).toEqual(['sport.run.effort']);
    expect(listSettings(person(doing(LIFTS), after)).map((row) => row.key)).not.toContain('sport.run.effort');
  });
});
