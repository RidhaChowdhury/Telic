import { settingDef } from '@/contracts/settings';
import { changeSetting, listSettings, readSetting, whatChanged } from '@/domain/settings';

import { EVERYTHING, impossibleValues, LATER, LATER_IN_A_SPORT, otherValues, PAGES, settingsOf } from './table';

/**
 * The rules of Settings. The tests in this folder need these names from src/domain/settings, and nothing else of it:
 *
 *   A `changed` is what the person changed and nothing more: { 'lift.rest.big': 210 }, key to value, one for each
 *   `setting` record. A `person` is { sports, changed }, with `sports` as in the `sports` record, the main one first.
 *   A key is any string, because "sport.climb.effort" is not a SettingKey. No function changes what it is given.
 *
 *   readSetting(changed, key)            the value that counts now: the changed one, else the default
 *   changeSetting(changed, key, value)   a new `changed`. The default is not stored. What cannot be is not taken.
 *   listSettings(person)                 every setting this person has, as rows, in the order the pages show them. Also
 *                                        those a page shows only while another one is on, such as the bedtime
 *   searchSettings(text, person)         the rows that match
 *   whatChanged(person)                  the rows that differ from their default, each also with `was`
 *   pickUnits(changed, 'us' | 'metric')  a new `changed`
 *   pickedUnits(changed)                 'us', 'metric' or null
 *   foodNumbers(changed)                 which of kcal, proteinG, carbsG and fatG may be shown, in that order
 *   showsWeight(changed)                 whether the number of a body weight may be shown
 *   settingChange(key, value)            the change that backs one setting up: { id, deleted, body }, or null
 *
 *   A row is { key, title, path, value }: "Big compounds", "Lifting › Rest timer", "3:30". A path starts with the page. `was` is written like `value`.
 */
const ALL = settingsOf(EVERYTHING);
const KEYS = ALL.map(([key]) => key);
const fresh = Object.fromEntries(ALL.map(([key, , value]) => [key, value]));
const read = (changed: Parameters<typeof readSetting>[0]) =>
  Object.fromEntries(KEYS.map((key) => [key, readSetting(changed, key)]));
const nothing = { sports: EVERYTHING, changed: {} };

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
      listSettings({ sports: EVERYTHING, changed })
        .map((row) => row.key)
        .sort(),
    ).toEqual([...KEYS].sort());
  });

  it('[SET-003] hold none of a later release, also when an older or newer app stored one', () => {
    const later = [...LATER, ...EVERYTHING.flatMap(({ id }) => LATER_IN_A_SPORT.map((name) => `sport.${id}.${name}`))];
    const changed = Object.fromEntries(later.map((key) => [key, false]));
    const listed = listSettings({ sports: EVERYTHING, changed }).map((row) => row.key);
    expect(listed.filter((key) => later.includes(key))).toEqual([]);
  });

  it('[SET-003] each start at the default of the table', () => {
    expect(read({})).toEqual(fresh);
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

  it.each(['send.training', 'send.food', 'send.recovery', 'send.body', 'send.location', 'send.photos', 'backup.on', 'coach'])(
    '[SET-003] %s cannot be switched on as a setting: it needs a yes to a text',
    (key) => {
      expect(changeSetting({}, key, true)).toEqual({});
      expect(readSetting({}, key)).not.toBe(true);
    },
  );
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
      const now = listSettings({ sports: EVERYTHING, changed: changeSetting({}, key, value) }).find((row) => row.key === key);
      return now !== undefined && now.value !== start[key];
    });
    expect(wrong).toEqual([]);
  });

  it('[SET-009] is one line under What you changed, with what it is and what it was', () => {
    const start = Object.fromEntries(listSettings(nothing).map((row) => [row.key, row.value]));
    const wrong = each((key, value) => {
      const rows = whatChanged({ sports: EVERYTHING, changed: { [key]: value } });
      return rows.length === 1 && rows[0]?.key === key && rows[0].was === start[key] && rows[0].value !== rows[0].was;
    });
    expect(wrong).toEqual([]);
  });

  it('[SET-009] is shown in words, never as it is stored', () => {
    const texts = ALL.flatMap((setting) =>
      otherValues(setting).flatMap((value) =>
        whatChanged({ sports: EVERYTHING, changed: { [setting[0]]: value } }).flatMap((row) => [row.value, row.was]),
      ),
    );
    expect(texts.length).toBeGreaterThan(ALL.length);
    expect(texts.filter((text) => !text.trim() || /_|^(true|false|undefined|null|NaN)$/.test(text))).toEqual([]);
  });

  it('[SET-009] of the clock changes how times are written, also after midnight', () => {
    const bedtime = (clock: string, at: number) =>
      listSettings({
        sports: EVERYTHING,
        changed: { 'time.clock': clock, 'sleep.bed.on': true, 'sleep.bed.at': at },
      })
        .find((row) => row.key === 'sleep.bed.at')
        // iOS may put a narrow space before PM.
        ?.value.replace(/\s/g, ' ');
    expect(bedtime('24_hour', 1380)).toBe('23:00');
    expect(bedtime('12_hour', 1380)).toBe('11:00 PM');
    expect(bedtime('24_hour', 1455)).toMatch(/^0?0:15$/);
    expect(bedtime('12_hour', 1455)).toBe('12:15 AM');
    expect(bedtime('12_hour', 1560)).toBe('2:00 AM');
  });
});
