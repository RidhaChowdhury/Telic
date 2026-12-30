import type { ConsentKind } from '@/contracts/consent';
import type { RecoveryCheck } from '@/domain/log';

import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';
import { appleKeys, newPhone } from '../../../server/src/__tests__/phones';
import { backupLine } from '../backup';
import { BACKUP_KINDS, EMPTY_LOG, logReducer, type LogAction, type LogState } from '../logStore';
import { runSync } from '../syncRun';

/** One person's phones and the real server code. Times are in the past, so the server's clock never cuts them. */
const DAY = '2026-12-16';
const at = (time: string) => `${DAY}T${time}:00.000Z`;
type Answers = readonly { kind: ConsentKind; granted: boolean; at: string; wording: string }[];

let db: TestD1;
const realFetch = globalThis.fetch;
beforeEach(() => {
  db = emptyD1();
  globalThis.fetch = appleKeys as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

async function phone(...actions: LogAction[]) {
  const line = await newPhone(db);
  await line.signIn('sub-a');
  let state: LogState = actions.reduce(logReducer, EMPTY_LOG);
  const dispatch = (a: LogAction) => {
    state = logReducer(state, a);
  };
  const say = (granted: boolean, time: string) =>
    dispatch({ type: 'consent', kinds: BACKUP_KINDS, granted, at: at(time), wording: 'x' });
  const sync = () =>
    runSync(() => state, dispatch, {
      putConsents: async (consents) => (await line.send('PUT', '/v1/consents', { consents })).body.consents as unknown as Answers,
      getConsents: async () => (await line.send('GET', '/v1/me')).body.consents as unknown as Answers,
      pushChanges: async (changes) => {
        const { accepted = [], invalid = [] } = (await line.send('POST', '/v1/entries', { changes })).body;
        return { accepted, invalid };
      },
    });
  return {
    dispatch,
    say,
    sync,
    state: () => state,
    line: () => backupLine(state, false, () => 'today'),
    held: async () => Object.keys(await line.held()).sort(),
    /** As the app does it: bring back what is there, then store the yes and send. */
    agree: async (time: string) => {
      const entries = Object.entries(await line.held()).map(([id, body]) => ({ id, body }));
      dispatch({ type: 'restore', entries, at: at(time) });
      say(true, time);
      await sync();
    },
  };
}

const drink = (id: string): LogAction => ({ type: 'water/add', entry: { id, day: DAY, at: at('08:00'), ml: 250, vessel: null } });
const check = (over: Partial<RecoveryCheck>): LogAction => ({
  type: 'check/put',
  check: { day: DAY, viewedAt: null, feel: null, waterMl: 0, ...over },
});
const routine = (id: string): LogAction => ({
  type: 'routine/put',
  routine: { id, name: id, order: 0, exercises: [] } as unknown as Extract<LogAction, { type: 'routine/put' }>['routine'],
});

describe('a second phone of the same person', () => {
  it('keeps the plan made on it and gets the logs back, when nothing was logged yet', async () => {
    const [a, b] = [await phone(drink('a'), routine('ra')), await phone(routine('rb'))];
    await a.agree('09:00');
    await b.agree('10:00');
    expect(b.state().routines.map((r) => r.id)).toEqual(['rb', 'ra']);
    expect(b.state().water.map((w) => w.id)).toEqual(['a']);
    expect(await a.held()).toEqual(['lifting', 'prefs', 'profile', 'routine:ra', 'routine:rb', 'water:a']);
  });

  it('gets everything back after something was logged first, and writes no empty profile over the good one', async () => {
    const a = await phone(drink('a'), check({ feel: 4 }), {
      type: 'profile',
      patch: { goal: 'gain', weightKg: 91, heightCm: 190 },
    });
    await a.agree('09:00');
    const b = await phone(check({ viewedAt: at('09:30') }), drink('b'), { type: 'profile', patch: { heightCm: 189 } });
    await b.agree('10:00');
    expect(b.state().profile).toMatchObject({ goal: 'gain', weightKg: 91, heightCm: 189 });
    expect(b.state().checks).toEqual([{ day: DAY, viewedAt: at('09:30'), feel: 4, waterMl: 0 }]);
    expect(
      b
        .state()
        .water.map((w) => w.id)
        .sort(),
    ).toEqual(['a', 'b']);
  });

  it('does not get back what was removed on it before it could tell the server', async () => {
    const a = await phone(drink('a'), drink('b'));
    await a.agree('09:00');
    const b = await phone(drink('a'), { type: 'water/remove', id: 'a' });
    await b.agree('10:00');
    expect(b.state().water.map((w) => w.id)).toEqual(['b']);
    expect(await a.held()).toEqual(['lifting', 'prefs', 'profile', 'water:b']);
  });
});

describe('a yes and a no on two phones', () => {
  it('sends its log again after the other phone stopped and started', async () => {
    const [a, b] = [await phone(drink('a')), await phone(drink('b'))];
    await a.agree('09:00');
    await b.agree('09:10');
    b.say(false, '10:00');
    await b.sync();
    expect(await a.held()).toEqual([]);
    b.say(true, '10:05');
    await b.sync();
    a.dispatch({ type: 'water/remove', id: 'b' });
    await a.sync();
    expect(await a.held()).toContain('water:a');
    expect(a.line()).toBe('Backed up. Last backup today.');
  });

  it('stops here too once the other phone said no', async () => {
    const [a, b] = [await phone(drink('a')), await phone()];
    await a.agree('09:00');
    await b.agree('09:10');
    b.say(false, '10:00');
    await b.sync();
    await a.sync();
    expect(a.line()).toBe('Not backed up. Everything is on this iPhone.');
    expect(await a.held()).toEqual([]);
  });

  it('with a clock that runs behind, does not claim the copy is gone, and a second no deletes it', async () => {
    const [a, b] = [await phone(drink('a')), await phone()];
    await b.agree('08:00');
    await a.agree('09:05');
    b.say(false, '09:00');
    await b.sync();
    expect(b.line()).toMatch(/older copy/);
    const known = Date.parse(b.state().consents.food?.at ?? '');
    b.dispatch({ type: 'consent', kinds: BACKUP_KINDS, granted: false, at: new Date(known + 1).toISOString(), wording: 'x' });
    await b.sync();
    expect(b.line()).toBe('Not backed up. Everything is on this iPhone.');
    expect(await a.held()).toEqual([]);
  });

  it('with a clock that ran ahead, does not undo the no of the other phone', async () => {
    const [a, b] = [await phone(drink('a')), await phone()];
    await a.agree('09:00');
    await b.agree('09:10');
    a.dispatch({ type: 'consent', kinds: BACKUP_KINDS, granted: true, at: '2099-01-01T00:00:00.000Z', wording: 'x' });
    await a.sync();
    b.dispatch({ type: 'consent', kinds: BACKUP_KINDS, granted: false, at: new Date().toISOString(), wording: 'x' });
    await new Promise((done) => setTimeout(done, 5));
    b.dispatch({ type: 'consent', kinds: BACKUP_KINDS, granted: false, at: new Date().toISOString(), wording: 'x' });
    await b.sync();
    a.dispatch(drink('later'));
    await a.sync();
    await a.sync();
    expect(await a.held()).toEqual([]);
    expect(a.line()).toBe('Not backed up. Everything is on this iPhone.');
  });
});

it('a copy an older build made without asking can be deleted without agreeing first', async () => {
  const a = await phone(drink('a'));
  await a.agree('09:00');
  const old = await phone();
  old.dispatch({ type: 'load', state: { ...EMPTY_LOG, lastSyncAt: at('09:30') } });
  expect(old.line()).toMatch(/older copy/);
  old.say(false, '10:00');
  await old.sync();
  expect(await a.held()).toEqual([]);
  expect(old.line()).toBe('Not backed up. Everything is on this iPhone.');
});
