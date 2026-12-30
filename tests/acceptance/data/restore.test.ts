import type { z } from 'zod';

import { PullResponse } from '@/contracts/api/payloads';
import { restore } from '@/data/restore';
import { EMPTY_LOG, logReducer, syncable, waterOn } from '@/state/logStore';
import { restoreLine } from '@/ui/consent/restoreText';

import { answer, at, BACKUP, DAY, drink, newPhoneOfThatPerson, readPage, sync, aDay } from './a-day';
import { emptyD1, type TestD1 } from './d1';
import { newSignedInPhone, stopTheClock, type Phone } from './server';

/**
 * DATA-008. `restore(read, stopped?)` reads page after page, from the cursor "0", until there is no more. It always
 * resolves with how it went, the entries so far and where it was. One that stopped is given back to carry on.
 */
type Page = z.infer<typeof PullResponse>;
const water = (id: string, more: object = {}) => ({
  id: `water:${id}`,
  body: { id, day: DAY, at: at('08:00'), ml: 250, vessel: null, ...more },
  updatedAt: at('08:00'),
  version: 1,
});
const byId = <T extends { readonly id: string }>(list: readonly T[]) => [...list].sort((a, b) => a.id.localeCompare(b.id));
const ids = (r: { entries: readonly { id: string }[] }) => r.entries.map((e) => e.id).sort();

/** Three pages, and a list of what was asked for. The signal is gone while a cursor is in `lost`. */
function server(pages: Record<string, Page>, lost: Set<string> = new Set()) {
  const asked: string[] = [];
  const read = async (since: string) => {
    asked.push(since);
    if (lost.has(since)) throw new Error('Network request failed');
    const page = pages[since];
    if (!page) throw new Error(`Nobody was given the cursor ${since}`);
    return PullResponse.parse(page);
  };
  return { read, asked, lost };
}
const THREE_PAGES: Record<string, Page> = {
  '0': { entries: [water('a'), water('b')], cursor: 'c1', more: true },
  c1: { entries: [water('c'), water('d')], cursor: 'c2', more: true },
  c2: { entries: [water('e')], cursor: 'c3', more: false },
};
const ALL_FIVE = ['water:a', 'water:b', 'water:c', 'water:d', 'water:e'];

describe('a new phone of somebody with a backup, against the real server code', () => {
  let db: TestD1;
  let old: Phone;
  const before = () => answer(aDay(), BACKUP, true, '12:00');

  beforeEach(async () => {
    stopTheClock();
    db = emptyD1();
    old = await newSignedInPhone(db);
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('[DATA-008] all records return, with the same ids and totals', async () => {
    await sync(old, before());
    const phone = await newPhoneOfThatPerson(db);
    const back = await restore((since) => readPage(phone, since));
    const after = logReducer(EMPTY_LOG, { type: 'restore', entries: back.entries, at: at('17:00') });
    expect(back.state).toBe('restored');
    expect(byId(after.food)).toEqual(byId(before().food));
    expect(byId(after.water)).toEqual(byId(before().water));
    expect(after.sessions).toEqual(before().sessions);
    expect(after.checks).toEqual(before().checks);
    expect(after.profile).toEqual(before().profile);
    expect(waterOn(after, DAY)).toBeCloseTo(723.176, 3);
  });

  it('[DATA-008] 1,202 drinks return, more than fit in two pages', async () => {
    const many = Array.from({ length: 1200 }, (_, i) => drink(`many-${i}`, '09:00', 10)).reduce(logReducer, before());
    await sync(old, many);
    const phone = await newPhoneOfThatPerson(db);
    const back = await restore((since) => readPage(phone, since));
    const after = logReducer(EMPTY_LOG, { type: 'restore', entries: back.entries, at: at('17:00') });
    expect(new Set(after.water.map((w) => w.id)).size).toBe(1202);
    expect(after.water).toHaveLength(1202);
    expect(waterOn(after, DAY)).toBeCloseTo(12723.176, 3);
  });

  it('[DATA-008] nothing is sent from the new phone, which has not said yes to anything', async () => {
    await sync(old, before());
    const phone = await newPhoneOfThatPerson(db);
    const back = await restore((since) => readPage(phone, since));
    const after = logReducer(EMPTY_LOG, { type: 'restore', entries: back.entries, at: at('17:00') });
    expect(after.food).toHaveLength(1);
    expect(syncable(after)).toEqual([]);
  });

  it('[DATA-008] somebody without a backup is told so, with nothing to add', async () => {
    const phone = await newPhoneOfThatPerson(db);
    expect(await restore((since) => readPage(phone, since))).toMatchObject({ state: 'none', entries: [] });
  });
});

describe('page after page', () => {
  it('[DATA-008] reads every page once, from the beginning', async () => {
    const { read, asked } = server(THREE_PAGES);
    const back = await restore(read);
    expect(back.state).toBe('restored');
    expect(ids(back)).toEqual(ALL_FIVE);
    expect(asked).toEqual(['0', 'c1', 'c2']);
  });

  it('[DATA-008] a record removed since an earlier page does not return', async () => {
    const { read } = server({ ...THREE_PAGES, c2: { entries: [], deleted: ['water:a'], cursor: 'c3', more: false } });
    expect(ids(await restore(read))).toEqual(['water:b', 'water:c', 'water:d']);
  });

  it('[DATA-008] a record changed since an earlier page returns once, as it is now', async () => {
    const { read } = server({ ...THREE_PAGES, c2: { entries: [water('a', { ml: 500 })], cursor: 'c3', more: false } });
    const back = await restore(read);
    expect(ids(back)).toEqual(['water:a', 'water:b', 'water:c', 'water:d']);
    expect(back.entries.find((e) => e.id === 'water:a')?.body).toMatchObject({ ml: 500 });
  });

  it('[DATA-008] a field written by a newer version comes back as it was', async () => {
    const { read } = server({ '0': { entries: [water('a', { mood: 'sparkling' })], cursor: 'c1', more: false } });
    expect((await restore(read)).entries[0]?.body).toEqual(water('a', { mood: 'sparkling' }).body);
  });
});

describe('a restore that stops', () => {
  it('[DATA-008] says that it stopped, and not that it is done', async () => {
    const { read } = server(THREE_PAGES, new Set(['c1']));
    expect((await restore(read)).state).toBe('stopped');
  });

  it('[DATA-008] carries on where it was, and ends with every record', async () => {
    const { read, asked, lost } = server(THREE_PAGES, new Set(['c1']));
    const stopped = await restore(read);
    lost.clear();
    asked.length = 0;
    const back = await restore(read, stopped);
    expect(asked).toEqual(['c1', 'c2']);
    expect(back.state).toBe('restored');
    expect(ids(back)).toEqual(ALL_FIVE);
  });

  it('[DATA-008] carries on after the app was closed in between', async () => {
    const { read, asked, lost } = server(THREE_PAGES, new Set(['c2']));
    const kept = JSON.stringify(await restore(read));
    lost.clear();
    asked.length = 0;
    const back = await restore(read, JSON.parse(kept));
    expect(asked).toEqual(['c2']);
    expect(ids(back)).toEqual(ALL_FIVE);
  });

  it('[DATA-008] can stop twice', async () => {
    const { read, lost } = server(THREE_PAGES, new Set(['c1']));
    const once = await restore(read);
    lost.clear();
    lost.add('c2');
    const twice = await restore(read, once);
    expect(twice.state).toBe('stopped');
    lost.clear();
    expect(ids(await restore(read, twice))).toEqual(ALL_FIVE);
  });

  it('[DATA-008] with no signal from the start it stops, and does not say that there is no backup', async () => {
    const { read } = server(THREE_PAGES, new Set(['0']));
    expect(await restore(read)).toMatchObject({ state: 'stopped', entries: [] });
  });
});

describe('what it says', () => {
  const STATES = ['none', 'failed', 'offline', 'stopped'] as const;

  it.each(STATES)('[DATA-008] %s is one short line', (state) => {
    expect(restoreLine(state)).toMatch(/^\S[^\n]{8,120}$/);
  });

  it('[DATA-008] no backup says that there is no backup', () => {
    expect(restoreLine('none')).toMatch(/\b(no|not|nothing)\b/i);
    expect(restoreLine('none')).toMatch(/\bback(ed)? ?up\b/i);
  });

  it('[DATA-008] a failed sign-in names Apple and signing in', () => {
    expect(restoreLine('failed')).toMatch(/Apple/);
    expect(restoreLine('failed')).toMatch(/\bsign/i);
  });

  it('[DATA-008] each of them says something else', () => {
    expect(new Set(STATES.map(restoreLine)).size).toBe(STATES.length);
  });
});
