import type { z } from 'zod';

import { PullResponse } from '@/contracts/api/payloads';
import { waterOn } from '@/state/logStore';
import { restoreLine } from '@/ui/consent/restoreText';

import { BACKUP, DAY, DAY_ACTIONS, at, drink, PLAN_ACTIONS, workout } from './a-day';
import { newPhone, type Phone } from './app';
import { emptyD1, type TestD1 } from './d1';
import { listenTo, partOf } from './listen';
import { stopTheClock } from './server';
import { flip } from './switches';

/**
 * DATA-008, with the app's own restore: `runRestore(pullEntries, dispatch)`, as LogContext calls it. What it asked for
 * is heard on the network, and what came back is read in the phone's log. It answers 'restored', 'nothing' or 'failed'.
 */
const restoreOn = (phone: Phone) => {
  const run = partOf(phone, () => ({
    ...jest.requireActual<typeof import('@/state/syncRun')>('@/state/syncRun'),
    ...jest.requireActual<typeof import('@/data/api')>('@/data/api'),
  }));
  return () => run((app) => app.runRestore(app.pullEntries, (action) => phone.doesAtOnce(action)));
};
const ids = (list: readonly { readonly id: string }[]) => list.map((x) => x.id).sort();
const byId = <T extends { readonly id: string }>(list: readonly T[]) => [...list].sort((a, b) => a.id.localeCompare(b.id));

let db: TestD1;

beforeEach(() => {
  stopTheClock();
  db = emptyD1();
});
afterEach(() => {
  jest.useRealTimers();
});

/** A phone on which nothing was logged, signed in with this person's Apple ID. */
async function freshPhone() {
  const phone = await newPhone(db);
  await phone.signIn('000000.test');
  return phone;
}

describe('a new phone of somebody with a backup, against the real server code', () => {
  let old: Phone;

  beforeEach(async () => {
    old = await freshPhone();
    await flip(old, BACKUP, true, '07:00');
    await old.does(...DAY_ACTIONS, ...PLAN_ACTIONS);
  });

  it('[DATA-008] all records return, with the same ids and totals', async () => {
    await old.sync();
    const phone = await freshPhone();
    expect(await restoreOn(phone)()).toBe('restored');
    expect(byId(phone.log.food)).toEqual(byId(old.log.food));
    expect(byId(phone.log.water)).toEqual(byId(old.log.water));
    expect(phone.log.sessions).toEqual(old.log.sessions);
    expect(phone.log.checks).toEqual(old.log.checks);
    expect(phone.log.routines).toEqual(old.log.routines);
    expect(phone.log.programs).toEqual(old.log.programs);
    expect(phone.log.customExercises).toEqual(old.log.customExercises);
    expect(phone.log.profile).toEqual(old.log.profile);
    expect(phone.log.prefs).toEqual(old.log.prefs);
    expect(phone.log.lifting).toEqual(old.log.lifting);
    expect(waterOn(phone.log, DAY)).toBeCloseTo(723.176, 3);
  });

  it('[DATA-008] they are still there when the app opens again', async () => {
    await old.sync();
    const phone = await freshPhone();
    await restoreOn(phone)();
    await phone.open();
    expect(waterOn(phone.log, DAY)).toBeCloseTo(723.176, 3);
    expect(ids(phone.log.sessions)).toEqual(['legs-1']);
  });

  it('[DATA-008] 1,202 drinks return, more than fit in two pages (needs the server of S2-02, which reads in pages)', async () => {
    await old.does(...Array.from({ length: 1200 }, (_, i) => drink(`many-${i}`, '09:00', 10)));
    await old.sync();
    const phone = await freshPhone();
    const heard = listenTo(phone);
    expect(await restoreOn(phone)()).toBe('restored');
    expect(heard.filter((r) => r.url.includes('/v1/entries')).length).toBeGreaterThanOrEqual(3);
    expect(new Set(ids(phone.log.water)).size).toBe(1202);
    expect(phone.log.water).toHaveLength(1202);
    expect(waterOn(phone.log, DAY)).toBeCloseTo(12723.176, 3);
  });

  it('[DATA-008] nothing is sent from the new phone, which has not said yes to anything', async () => {
    await old.sync();
    const phone = await freshPhone();
    await restoreOn(phone)();
    await phone.sync();
    expect(phone.log.food).toHaveLength(1);
    expect(phone.network.sent()).toEqual([]);
  });

  it('[DATA-008] somebody without a backup is told so, and nothing is added', async () => {
    const phone = await newPhone(db);
    await phone.signIn('111111.test');
    expect(await restoreOn(phone)()).toBe('nothing');
    expect(phone.log.water).toEqual([]);
  });
});

type Page = z.infer<typeof PullResponse>;
const record = (id: string, body: unknown) => ({ id, body, updatedAt: at('08:00'), version: 1 });
const water = (id: string, more: object = {}) =>
  record(`water:${id}`, { id, day: DAY, at: at('08:00'), ml: 250, vessel: null, ...more });
const THREE_PAGES: Record<string, Page> = {
  '0': { entries: [water('a'), water('b')], cursor: 'c1', more: true },
  c1: { entries: [water('c'), water('d')], cursor: 'c2', more: true },
  c2: { entries: [water('e')], cursor: 'c3', more: false },
};
const ALL_FIVE = ['a', 'b', 'c', 'd', 'e'];

/** A signed-in phone and a server that has these pages. The signal goes when a page in `lost` is asked for. */
async function phoneAndPages(pages: Record<string, Page>, ...lost: string[]) {
  for (const page of Object.values(pages)) PullResponse.parse(page);
  const phone = await freshPhone();
  const gone = new Set(lost);
  /** The cursor of every page that was asked for, "0" being the beginning. */
  const asked: string[] = [];
  listenTo(phone, ({ method, url }) => {
    const { pathname, searchParams } = new URL(url);
    if (method !== 'GET' || pathname !== '/v1/entries') return undefined;
    const since = searchParams.get('since') ?? 'everything at once';
    asked.push(since);
    if (gone.has(since)) throw new TypeError('Network request failed');
    const page = pages[since];
    return page ? Response.json(page) : Response.json({ error: 'bad_request', message: `No cursor ${since}` }, { status: 400 });
  });
  return { phone, asked, gone, water: () => ids(phone.log.water) };
}

describe('page after page', () => {
  it('[DATA-008] reads every page once, from the beginning', async () => {
    const { phone, asked, water } = await phoneAndPages(THREE_PAGES);
    expect(await restoreOn(phone)()).toBe('restored');
    expect(water()).toEqual(ALL_FIVE);
    expect(asked).toEqual(['0', 'c1', 'c2']);
  });

  it('[DATA-008] a record removed since an earlier page does not return', async () => {
    const last: Page = { entries: [], deleted: ['water:a'], cursor: 'c3', more: false };
    const { phone, water } = await phoneAndPages({ ...THREE_PAGES, c2: last });
    await restoreOn(phone)();
    expect(water()).toEqual(['b', 'c', 'd']);
  });

  it('[DATA-008] a record changed since an earlier page returns once, as it is now', async () => {
    const last: Page = { entries: [water('a', { ml: 500 })], cursor: 'c3', more: false };
    const { phone, ...now } = await phoneAndPages({ ...THREE_PAGES, c2: last });
    await restoreOn(phone)();
    expect(now.water()).toEqual(['a', 'b', 'c', 'd']);
    expect(phone.log.water.find((w) => w.id === 'a')?.ml).toBe(500);
  });
});

describe('what a record holds', () => {
  const onePage = (...entries: Page['entries']) => phoneAndPages({ '0': { entries, cursor: 'c1', more: false } });

  it('[DATA-008] a field written by a newer version comes back as it was', async () => {
    const { phone } = await onePage(water('a', { mood: 'sparkling' }));
    await restoreOn(phone)();
    expect(phone.log.water).toEqual([{ id: 'a', day: DAY, at: at('08:00'), ml: 250, vessel: null, mood: 'sparkling' }]);
  });

  it('[DATA-008] a workout from an older backup, with its sets inside it, comes back with every set', async () => {
    // Builds before release 1 sent it like this, and the contract still knows that shape (WorkoutSession).
    const { phone } = await onePage(record('session:legs-1', workout));
    expect(await restoreOn(phone)()).toBe('restored');
    const lifts = phone.log.sessions.flatMap((s) => s.exercises.map((e) => [e.name, e.sets.map((x) => [x.weightKg, x.reps])]));
    expect(lifts).toEqual([
      [
        'Back squat',
        [
          [102.5, 5],
          [105, 4],
        ],
      ],
    ]);
  });

  it.each([
    ['a drink that is not one', record('water:x', { nonsense: true })],
    ['a food with nothing in it', record('food:x', null)],
    ['a drink with words for its amount', water('x', { ml: 'a hundred glasses' })],
    ['a workout without a day', record('session:x', { id: 'x', title: 'Legs' })],
  ])('[DATA-008] %s is kept out of the log, and the good ones around it return', async (_, broken) => {
    const { phone } = await onePage(water('a'), broken, water('b'));
    expect(await restoreOn(phone)()).toBe('restored');
    expect(ids(phone.log.water)).toEqual(['a', 'b']);
    expect([phone.log.food, phone.log.sessions]).toEqual([[], []]);
    expect(waterOn(phone.log, DAY)).toBe(500);
  });
});

describe('a restore that stops', () => {
  it('[DATA-008] says that it failed, and not that it is done or that there is no backup', async () => {
    const { phone } = await phoneAndPages(THREE_PAGES, 'c1');
    expect(await restoreOn(phone)()).toBe('failed');
  });

  it('[DATA-008] carries on where it was, and ends with every record', async () => {
    const { phone, asked, gone, water } = await phoneAndPages(THREE_PAGES, 'c1');
    const restore = restoreOn(phone);
    await restore();
    gone.clear();
    asked.length = 0;
    expect(await restore()).toBe('restored');
    expect(asked).toEqual(['c1', 'c2']);
    expect(water()).toEqual(ALL_FIVE);
  });

  it('[DATA-008] carries on after the app was closed in between', async () => {
    const { phone, asked, gone, water } = await phoneAndPages(THREE_PAGES, 'c2');
    await restoreOn(phone)();
    await phone.open();
    gone.clear();
    asked.length = 0;
    expect(await restoreOn(phone)()).toBe('restored');
    expect(asked).toEqual(['c2']);
    expect(water()).toEqual(ALL_FIVE);
  });

  it('[DATA-008] can stop twice', async () => {
    const { phone, gone, water } = await phoneAndPages(THREE_PAGES, 'c1', 'c2');
    const restore = restoreOn(phone);
    await restore();
    gone.delete('c1');
    expect(await restore()).toBe('failed');
    gone.clear();
    expect(await restore()).toBe('restored');
    expect(water()).toEqual(ALL_FIVE);
  });

  it('[DATA-008] a record removed while it had stopped does not return', async () => {
    const last: Page = { entries: [water('e')], deleted: ['water:a'], cursor: 'c3', more: false };
    const { phone, gone, ...now } = await phoneAndPages({ ...THREE_PAGES, c2: last }, 'c2');
    const restore = restoreOn(phone);
    await restore();
    gone.clear();
    await restore();
    expect(now.water()).toEqual(['b', 'c', 'd', 'e']);
  });

  it('[DATA-008] with no signal from the start it fails, and does not say that there is no backup', async () => {
    const { phone, water } = await phoneAndPages(THREE_PAGES, '0');
    expect(await restoreOn(phone)()).toBe('failed');
    expect(water()).toEqual([]);
  });

  it('[DATA-008] stores no yes to backup, so this phone cannot write over the good copy', async () => {
    const { phone } = await phoneAndPages(THREE_PAGES, 'c1');
    const { askForYes } = jest.requireActual<typeof import('@/state/backup')>('@/state/backup');
    const account = { linked: true };
    const end = await askForYes({
      saved: async () => null,
      signIn: async () => account,
      restore: restoreOn(phone),
      storeYes: () => phone.doesAtOnce({ type: 'consent', kinds: BACKUP, granted: true, at: at('09:00'), wording: '2026-12-30' }),
    });
    await phone.sync();
    expect(end).toBe('not_restored');
    expect(phone.log.consents).toEqual({});
    expect(phone.network.sent()).toEqual([]);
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
