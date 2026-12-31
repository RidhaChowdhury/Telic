import { strFromU8, unzipSync } from 'fflate';

import { exportZip } from '@/data/export';
import { readTable } from '@/data/import/readTable';
import { exportRecords } from '@/state/export';
import { EMPTY_LOG, logReducer, syncable, type LogState } from '@/state/logStore';

import { aDay, at, BACKUP, DAY, eat, oats, PLAN_ACTIONS } from './a-day';
import { answer } from './switches';

/**
 * DATA-011: the file itself. One zip with one file for each kind of record, named after it: food.csv or food.json.
 * JSON is the list of records as they are stored. CSV has the same fields as columns, with their names on the first row.
 * The flow accept/export.yml proves the button and the share sheet.
 */
type Format = 'csv' | 'json';
const FORMATS = ['csv', 'json'] as const;

/** A day, and everything the person set up. */
const everything = () => PLAN_ACTIONS.reduce(logReducer, aDay());
/** The kinds a backup of this log would hold: the app's own list, so a kind that is added later is asked for too. */
const kindsIn = (s: LogState) => [...new Set(syncable(answer(s, BACKUP, true, '12:00')).map((c) => c.id.split(':')[0]))];

function open(s: LogState, format: Format) {
  const files = Object.entries(unzipSync(exportZip(exportRecords(s), format)));
  const named = new Map(files.map(([path, bytes]) => [path.split('/').pop() ?? path, bytes]));
  const bytes = (kind: string) => {
    const found = named.get(`${kind}.${format}`);
    if (!found) throw new Error(`No ${kind}.${format} in the zip, only ${[...named.keys()].join(', ')}`);
    return found;
  };
  return {
    names: [...named.keys()],
    text: files.map(([, b]) => strFromU8(b)).join('\n'),
    json: (kind: string) => JSON.parse(strFromU8(bytes(kind))) as unknown[],
    /** The rows of a CSV file, as a spreadsheet reads them. */
    rows: (kind: string) => {
      const [head = [], ...rows] = readTable(bytes(kind));
      return rows.map((row) => Object.fromEntries(head.map((name, i) => [name, row[i] ?? ''])));
    },
  };
}

const realFetch = globalThis.fetch;
const network = jest.fn(async () => {
  throw new Error('Network request failed');
});
beforeEach(() => {
  network.mockClear();
  globalThis.fetch = network as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe.each(FORMATS)('one zip, as %s', (format) => {
  it(`[DATA-011] ${format}: has one file for each kind of record`, () => {
    const { names } = open(everything(), format);
    const kinds = ['food', 'water', 'session', 'check', 'profile', 'routine', 'program', 'exercise', 'prefs', 'lifting'];
    expect(names).toEqual(expect.arrayContaining(kinds.map((k) => `${k}.${format}`)));
    expect(names.filter((n) => !n.endsWith(`.${format}`))).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
  });

  it(`[DATA-011] ${format}: leaves out no kind that a backup would hold`, () => {
    const missing = kindsIn(everything()).filter((k) => !open(everything(), format).names.includes(`${k}.${format}`));
    expect(missing).toEqual([]);
  });

  it(`[DATA-011] ${format}: holds the food, every set and the weight`, () => {
    const { text } = open(everything(), format);
    for (const logged of ['Overnight oats', 'Back squat', '102.5', '105', '81.4']) expect(text).toContain(logged);
  });

  it(`[DATA-011] ${format}: holds the routine, the program, the person's own exercise and what they chose`, () => {
    const { text } = open(everything(), format);
    for (const made of ['Pushing day', 'Spring plan', 'Landmine press', 'let-go', '205']) expect(text).toContain(made);
  });

  it(`[DATA-011] ${format}: is made without signal, by somebody who said no to everything`, () => {
    const s = answer(aDay(), [...BACKUP, 'coach', 'food_photo', 'places'], false, '12:00');
    expect(open(s, format).text).toContain('Overnight oats');
    expect(network).not.toHaveBeenCalled();
  });

  it(`[DATA-011] ${format}: also holds what came back from a backup and never changed since`, () => {
    const body = { id: 'old-1', day: '2026-11-02', at: '2026-11-02T14:00:00.000Z', ml: 333, vessel: null };
    const s = logReducer(EMPTY_LOG, { type: 'restore', entries: [{ id: 'water:old-1', body }], at: at('12:00') });
    expect(open(s, format).text).toContain('old-1');
  });

  it(`[DATA-011] ${format}: leaves out what was removed`, () => {
    const s = logReducer(aDay(), { type: 'water/remove', id: 'drink-2' });
    expect(open(s, format).text).not.toContain('drink-2');
  });

  it(`[DATA-011] ${format}: opens on the first day, with nothing logged`, () => {
    expect(() => open(EMPTY_LOG, format)).not.toThrow();
  });
});

describe('the records in it', () => {
  it('[DATA-011] JSON has them exactly as they are stored', () => {
    const s = everything();
    const zip = open(s, 'json');
    expect(zip.json('water')).toEqual(s.water);
    expect(zip.json('food')).toEqual(s.food);
    expect(zip.json('check')).toEqual(s.checks);
    expect(zip.json('routine')).toEqual(s.routines);
    expect(zip.json('program')).toEqual(s.programs);
    expect(zip.json('exercise')).toEqual(s.customExercises);
    expect(zip.json('lifting')).toEqual([s.lifting]);
  });

  it('[DATA-011] CSV has a row for each, with the same fields and numbers', () => {
    expect(open(aDay(), 'csv').rows('water')).toEqual([
      { id: 'drink-1', day: DAY, at: at('08:00'), ml: '473.176', vessel: '' },
      { id: 'drink-2', day: DAY, at: at('10:00'), ml: '250', vessel: '' },
    ]);
  });

  it('[DATA-011] a drink just before midnight keeps the day it was logged on', () => {
    // 11:59 PM on December 30 in Houston is already December 31 in UTC.
    const late = { id: 'late', day: DAY, at: '2026-12-31T05:59:00.000Z', ml: 300, vessel: null };
    const s = logReducer(EMPTY_LOG, { type: 'water/add', entry: late });
    expect(open(s, 'csv').rows('water')).toMatchObject([{ day: DAY, at: '2026-12-31T05:59:00.000Z' }]);
    expect(open(s, 'json').json('water')).toEqual([late]);
  });

  it('[DATA-011] a name with a comma, quotes, a new line, emoji and another alphabet stays in one cell', () => {
    const name = 'Rice, "wild"\nwith 🍋 and щи';
    const s = [eat('rice', '12:00', { ...oats, name }), eat('oats-2', '13:00')].reduce(logReducer, EMPTY_LOG);
    const rows = open(s, 'csv').rows('food');
    expect(rows.map((r) => r.id)).toEqual(['rice', 'oats-2']);
    expect(Object.values(rows[0] ?? {}).some((cell) => cell === name || cell.includes(JSON.stringify(name)))).toBe(true);
    expect(open(s, 'json').json('food')).toEqual(s.food);
  });

  it('[DATA-011] two years of ten drinks a day are all in it', () => {
    const water = Array.from({ length: 7300 }, (_, i) => ({ id: `w${i}`, day: DAY, at: at('08:00'), ml: 250, vessel: null }));
    const s: LogState = { ...EMPTY_LOG, water };
    expect(open(s, 'csv').rows('water')).toHaveLength(7300);
    expect(open(s, 'json').json('water')).toHaveLength(7300);
  });
});
