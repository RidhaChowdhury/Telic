import { settingDef } from '@/contracts/settings';
import { changeSetting, listSettings, readSetting, whatChanged } from '@/domain/settings';

import {
  EVERYTHING,
  impossibleValues,
  LATER,
  LATER_IN_A_SPORT,
  NOT_SETTINGS,
  otherValues,
  PAGES,
  person,
  settingsOf,
  WORDS,
} from './table';

/**
 * The rules of Settings. The tests in this folder need these names from src/domain/settings, and nothing else of it:
 *
 *   A `changed` is what the person changed and nothing more: { 'lift.rest.big': 210 }, key to value, one for each
 *   `setting` record. A key is any string, because "sport.climb.effort" is not a SettingKey. No function changes what it
 *   is given. A `person` is { sports, changed, phoneClock, notBuilt }:
 *     sports      as in the `sports` record, the main one first. The caller gives them, also before there is a record
 *                 (SPORT-015). Rows and links of the Lifting page are there only for somebody who lifts (SPORT-006)
 *     phoneClock  '12_hour' or '24_hour', whichever the iPhone itself uses. The caller asks the phone
 *     notBuilt    keys of rows that do nothing yet, such as 'a11y.speak' or 'sport.*.holdSound'. No row, search or list of
 *                 changes shows them (SET-018). Screens pass NOT_BUILT, below. The tests pass [], to see every setting
 *
 *   NOT_BUILT                            the keys that do nothing in the app of today, links too. A task that builds one
 *                                        takes it out. A release where a setting is still in it fails SET-009
 *   readSetting(changed, key)            the value that counts now: the changed one, else the default
 *   changeSetting(changed, key, value)   a new `changed`. The default is not stored. What cannot be is not taken
 *   listSettings(person)                 every setting this person has, as rows, in the order of the table. Also those a
 *                                        page shows only while another one is on, such as the bedtime
 *   searchSettings(text, person)         the rows that match, and the links that match. Nothing typed finds nothing
 *   whatChanged(person)                  the rows that differ from their default, each also with `was`
 *   pickUnits(changed, 'us' | 'metric')  a new `changed`
 *   pickedUnits(changed)                 'us', 'metric' or null
 *   foodNumbers(changed)                 which of kcal, proteinG, carbsG and fatG may be shown, in that order
 *   showsWeight(changed)                 whether the number of a body weight may be shown
 *   settingChange(key, value)            the change that backs one setting up: { id, deleted, body }. null for what is kept
 *                                        on this phone, is no setting of this version, or cannot be
 *
 *   A row is { key, title, path, value }: "Big compounds", "Lifting › Rest timer", "3:30". A path starts with the page.
 *   `value` is written in the words of the spec's table: On and Off, the name of a choice, 3:30, 8h 00m, 190 bpm, 5 sec,
 *   96 oz. `was` is written the same way, in the units and the clock of now.
 *   A link is a row of the spec's table that is no setting, under its key there: 'lift.gyms', 'data.export'. Only the search
 *   gives links. Their value is '', because what stands there (a weight, a yes) is not kept in Settings.
 */
const ALL = settingsOf(EVERYTHING);
const KEYS = ALL.map(([key]) => key);
const fresh = Object.fromEntries(ALL.map(([key, , value]) => [key, value]));
const read = (changed: Parameters<typeof readSetting>[0]) =>
  Object.fromEntries(KEYS.map((key) => [key, readSetting(changed, key)]));
const nothing = person(EVERYTHING);
const valueOf = (key: string, changed: Parameters<typeof person>[1], phoneClock?: '12_hour' | '24_hour') =>
  listSettings(person(EVERYTHING, changed, phoneClock)).find((row) => row.key === key)?.value;

describe('the settings of Release 1', () => {
  it('[SET-003] are all listed once, and nothing else is', () => {
    expect(
      listSettings(nothing)
        .map((row) => row.key)
        .sort(),
    ).toEqual([...KEYS].sort());
  });

  it('[SET-003] are the same after every one of them was changed', () => {
    const changed = Object.fromEntries(ALL.map((setting) => [setting[0], otherValues(setting)[0]!]));
    expect(
      listSettings(person(EVERYTHING, changed))
        .map((row) => row.key)
        .sort(),
    ).toEqual([...KEYS].sort());
  });

  it('[SET-003] hold none of a later release, also when an older or newer app stored one', () => {
    const later = [...LATER, ...EVERYTHING.flatMap(({ id }) => LATER_IN_A_SPORT.map((name) => `sport.${id}.${name}`))];
    const changed = Object.fromEntries(later.map((key) => [key, false]));
    const listed = listSettings(person(EVERYTHING, changed)).map((row) => row.key);
    expect(listed.filter((key) => later.includes(key))).toEqual([]);
  });

  it('[SET-003] each start at the default of the table', () => {
    expect(read({})).toEqual(fresh);
  });

  it('[SET-003] stand in the order of the table', () => {
    // Sports are left out: where they stand among the rest of Training is for the page to say.
    const ofNoSport = (keys: readonly string[]) => keys.filter((key) => !key.startsWith('sport.'));
    expect(ofNoSport(listSettings(nothing).map((row) => row.key))).toEqual(ofNoSport(KEYS));
  });

  it('[SET-003] have the choices, limits, steps and place of the table in the contract too', () => {
    const inContract = Object.fromEntries(
      ALL.map(([key]) => {
        const def = settingDef(key);
        if (!def) return [key, null];
        const values =
          def.type === 'bool' ? 'switch' : def.type === 'choice' ? def.options : { min: def.min, max: def.max, step: def.step };
        return [key, { values, kept: def.scope === 'phone' ? 'phone' : undefined, release: def.release }];
      }),
    );
    expect(inContract).toEqual(Object.fromEntries(ALL.map(([key, values, , kept]) => [key, { values, kept, release: 'R1' }])));
  });

  it('[SET-003] take every value the table allows, up to both limits', () => {
    const refused = ALL.flatMap((setting) =>
      otherValues(setting)
        .filter((value) => readSetting(changeSetting({}, setting[0], value), setting[0]) !== value)
        .map((value) => `${setting[0]}: ${value}`),
    );
    expect(refused).toEqual([]);
  });

  it('[SET-003] do not take what the table does not allow, and keep what they were', () => {
    const wrong = ALL.flatMap((setting) => {
      const [key] = setting;
      const before = { [key]: otherValues(setting)[0]! };
      return impossibleValues(setting)
        .filter((value) => JSON.stringify(changeSetting(before, key, value)) !== JSON.stringify(before))
        .map((value) => `${key}: ${String(value)}`);
    });
    expect(wrong).toEqual([]);
  });

  it('[SET-003] fall back to the default when what is stored cannot be', () => {
    // From a newer app, or a broken record. More than 3 notifications a day, or a rest of a week, may never come of it.
    const wrong = ALL.flatMap((setting) =>
      impossibleValues(setting)
        .filter((value) => readSetting({ [setting[0]]: value } as Record<string, never>, setting[0]) !== setting[2])
        .map((value) => `${setting[0]}: ${String(value)}`),
    );
    expect(wrong).toEqual([]);
  });

  it('[SET-003] each stand on their page, under a name that no other has there', () => {
    const rows = listSettings(nothing);
    expect(rows.filter((row) => row.path.split(' › ')[0] !== PAGES[row.key.split('.')[0]!]).map((row) => row.key)).toEqual([]);
    const names = rows.map((row) => `${row.path} › ${row.title.trim()}`);
    expect(names.filter((name) => name.endsWith('› '))).toEqual([]);
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });
});

describe('switches that send data', () => {
  it('[SET-003] crash reports and use of the app are off until switched on', () => {
    expect(readSetting({}, 'privacy.crash')).toBe(false);
    expect(readSetting({}, 'privacy.usage')).toBe(false);
  });

  it.each(NOT_SETTINGS)('[SET-003] %s is no setting: it cannot be changed to %s as one', (key, value) => {
    expect(changeSetting({}, key, value)).toEqual({});
    expect(readSetting({}, key)).not.toBe(value);
  });
});

describe('the words on a row', () => {
  it('[SET-003] are On and Off for a switch, on a new install and after it was changed', () => {
    const wrong = ALL.filter(([, values]) => values === 'switch').flatMap(([key, , start]) =>
      [true, false]
        .filter((on) => valueOf(key, on === start ? {} : { [key]: on }) !== (on ? 'On' : 'Off'))
        .map((on) => `${key}: ${on}`),
    );
    expect(wrong).toEqual([]);
  });

  it.each(Object.entries(WORDS))('[SET-003] of %s are %s', (key, words) => {
    const [, ids, start] = ALL.find((setting) => setting[0] === key)!;
    expect((ids as readonly string[]).map((id) => valueOf(key, id === start ? {} : { [key]: id }))).toEqual(words.split(' / '));
  });

  it('[SET-003] are known for every setting with choices', () => {
    expect(ALL.filter(([, values]) => Array.isArray(values)).map(([key]) => key)).toEqual(Object.keys(WORDS));
  });

  it.each([
    ['lift.rest.big', { 15: '0:15', 180: '3:00', 600: '10:00' }],
    ['lift.rest.two', { 120: '2:00', 135: '2:15' }],
    ['lift.rest.iso', { 90: '1:30', 45: '0:45' }],
    ['lift.rest.warm', { 60: '1:00', 75: '1:15' }],
    ['lift.rest.superset', { 0: '0:00', 120: '2:00' }],
    ['sleep.target', { 480: '8h 00m', 495: '8h 15m', 600: '10h 00m' }],
    ['hr.maxOwn', { 190: '190 bpm', 140: '140 bpm' }],
    ['sport.mobility.sidePause', { 5: '5 sec', 0: '0 sec', 15: '15 sec' }],
    ['water.goal', { 2839: '96 oz', 946: '32 oz', 5915: '200 oz' }],
  ])('[SET-003] write %s as %j', (key, texts) => {
    const read = Object.keys(texts).map((value) => [value, valueOf(key, { [key]: Number(value) })]);
    expect(Object.fromEntries(read)).toEqual(texts);
  });
});

/**
 * SET-009 also asks that something in the app changes with every key. Most of that is built by later tasks, so here is
 * the part of Settings: what was set is what everybody who asks gets, and nothing else moves. docs/build/BLOCKED.md.
 */
describe('changing one setting', () => {
  const each = (check: (key: string, value: string | number | boolean) => boolean) =>
    ALL.flatMap((setting) =>
      otherValues(setting)
        .filter((value) => !check(setting[0], value))
        .map((value) => `${setting[0]}: ${value}`),
    );

  it('[SET-009] changes what is read for that key and for no other, for every value of every key', () => {
    const wrong = each(
      (key, value) => JSON.stringify(read(changeSetting({}, key, value))) === JSON.stringify({ ...fresh, [key]: value }),
    );
    expect(wrong).toEqual([]);
  });

  it('[SET-009] stores that key alone, beside what was changed before', () => {
    const before = Object.freeze({ 'today.checkin': 'friday', 'sleep.target': 495 });
    const wrong = each((key, value) => {
      const after = changeSetting(before, key, value);
      return Object.keys(after).length === Object.keys({ ...before, [key]: value }).length && after[key] === value;
    });
    expect(wrong).toEqual([]);
    expect(before).toEqual({ 'today.checkin': 'friday', 'sleep.target': 495 });
  });

  it('[SET-009] shows on its row, in words that differ from the default', () => {
    const start = Object.fromEntries(listSettings(nothing).map((row) => [row.key, row.value]));
    const wrong = each((key, value) => {
      const now = listSettings(person(EVERYTHING, changeSetting({}, key, value))).find((row) => row.key === key);
      return now !== undefined && now.value !== start[key];
    });
    expect(wrong).toEqual([]);
  });

  it('[SET-009] is one line under What you changed, with what it is and what it was', () => {
    const start = Object.fromEntries(listSettings(nothing).map((row) => [row.key, row.value]));
    const wrong = each((key, value) => {
      const rows = whatChanged(person(EVERYTHING, { [key]: value }));
      return rows.length === 1 && rows[0]?.key === key && rows[0].was === start[key] && rows[0].value !== rows[0].was;
    });
    expect(wrong).toEqual([]);
  });

  it('[SET-009] is shown in words, never as it is stored', () => {
    const texts = ALL.flatMap((setting) =>
      otherValues(setting).flatMap((value) =>
        whatChanged(person(EVERYTHING, { [setting[0]]: value })).flatMap((row) => [row.value, row.was]),
      ),
    );
    expect(texts.length).toBeGreaterThan(ALL.length);
    expect(texts.filter((text) => !text.trim() || /_|^(true|false|undefined|null|NaN)$/.test(text))).toEqual([]);
  });

  // iOS may put a narrow space before PM.
  const time = (...of: Parameters<typeof valueOf>) => valueOf(...of)?.replace(/\s/g, ' ');

  it('[SET-009] of the clock changes how times are written, also after midnight', () => {
    const bedtime = (clock: string, at: number) =>
      time('sleep.bed.at', { 'time.clock': clock, 'sleep.bed.on': true, 'sleep.bed.at': at });
    expect(bedtime('24_hour', 1380)).toBe('23:00');
    expect(bedtime('12_hour', 1380)).toBe('11:00 PM');
    expect(bedtime('24_hour', 1455)).toMatch(/^0?0:15$/);
    expect(bedtime('12_hour', 1455)).toBe('12:15 AM');
    expect(bedtime('12_hour', 1560)).toBe('2:00 AM');
  });

  it.each([
    ['24_hour', '23:00', '22:00', /^0?7:00$/],
    ['12_hour', '11:00 PM', '10:00 PM', /^7:00 AM$/],
  ] as const)('[SET-009] of nothing about the clock writes times as the iPhone does: %s', (phone, bed, from, to) => {
    expect(time('sleep.bed.at', {}, phone)).toBe(bed);
    expect(time('notif.quiet.from', {}, phone)).toBe(from);
    expect(time('notif.quiet.to', {}, phone)).toMatch(to);
  });

  it('[SET-009] of the clock wins over the iPhone', () => {
    expect(time('sleep.bed.at', { 'time.clock': '24_hour' }, '12_hour')).toBe('23:00');
    expect(time('sleep.bed.at', { 'time.clock': '12_hour' }, '24_hour')).toBe('11:00 PM');
  });
});
