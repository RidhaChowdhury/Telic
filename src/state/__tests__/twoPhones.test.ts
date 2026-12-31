import type { z } from 'zod';

import type { PullResponse, PushResponse } from '@/contracts/api/payloads';
import type { ConsentKind } from '@/contracts/consent';
import type { RecoveryCheck, WorkoutSession } from '@/domain/log';

import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';
import { appleKeys, newPhone } from '../../../server/src/__tests__/phones';
import { answersTold, askForYes, backupLine } from '../backup';
import { BACKUP_KINDS, EMPTY_LOG, logReducer, refusedRecords, type LogAction, type LogState } from '../logStore';
import { runRestore, runSync, type Pull } from '../syncRun';

/** One person's phones and the real server code. Times are in the past, so the server's clock never cuts them. */
const DAY = '2026-12-16';
const at = (time: string) => `${DAY}T${time}:00.000Z`;
type Answers = readonly { kind: ConsentKind; granted: boolean; at: string; wording: string }[];

let db: TestD1;
/** Every edit is a second after the one before, whichever phone it is made on. */
let edits = 0;
const now = () => new Date(Date.parse(at('07:00')) + (edits += 1) * 1000).toISOString();
const realFetch = globalThis.fetch;
beforeEach(() => {
  db = emptyD1();
  globalThis.fetch = appleKeys as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

async function phone(...actions: LogAction[]) {
  const p = await namelessPhone(...actions);
  await p.signIn();
  return p;
}

async function namelessPhone(...actions: LogAction[]) {
  const line = await newPhone(db);
  let state: LogState = actions.reduce((s, a) => logReducer(s, a, now()), EMPTY_LOG);
  let lost = false;
  let beforePush: (() => Promise<void>) | null = null;
  const dispatch = (a: LogAction) => {
    state = logReducer(state, a, now());
  };
  const say = (granted: boolean, time: string) =>
    dispatch({ type: 'consent', kinds: BACKUP_KINDS, granted, at: at(time), wording: 'x' });
  const pullEntries: Pull = async (since) => {
    const { body } = await line.send('GET', `/v1/entries?since=${since}&limit=500`);
    const { entries = [], deleted = [], cursor = since, more = false } = body as unknown as Partial<z.infer<typeof PullResponse>>;
    return { entries, deleted, cursor, more };
  };
  const sync = () =>
    runSync(() => state, dispatch, {
      putConsents: async (consents) => {
        const { body } = await line.send('PUT', '/v1/consents', { consents });
        if (lost) {
          lost = false;
          throw new Error('lost');
        }
        return body.consents as unknown as Answers;
      },
      getConsents: async () => (await line.send('GET', '/v1/me')).body.consents as unknown as Answers,
      pullEntries,
      pushChanges: async (changes) => {
        const first = beforePush;
        beforePush = null;
        await first?.();
        const {
          accepted = [],
          versions = {},
          stale = [],
          invalid = [],
        } = (await line.send('POST', '/v1/entries', { changes })).body as unknown as Partial<z.infer<typeof PushResponse>>;
        return { accepted, versions, stale, invalid };
      },
    });
  const restore = () => runRestore(pullEntries, dispatch);
  return {
    dispatch,
    say,
    sync,
    state: () => state,
    line: () => backupLine(state, false, () => 'today'),
    signIn: () => line.signIn('sub-a'),
    /** The server does what it is told next, and the phone never hears back. */
    loseAnswer: () => {
      lost = true;
    },
    /** Something that happens once, after this phone has read and before it sends. */
    whenItSends: (what: () => Promise<void>) => {
      beforePush = what;
    },
    bodies: () => line.held(),
    held: async () => Object.keys(await line.held()).sort(),
    restore,
    read: pullEntries,
    /** The steps the app takes. */
    agree: async (time: string) => {
      const signIn = async () => {
        const linked = (await line.signIn('sub-a')).status === 200;
        // Apple's sheet closes, the app is active again, and that starts a sync before the restore.
        await sync();
        return { linked };
      };
      const tellNo = () => answersTold(() => Object.keys(state.consentOutbox).length > 0, sync);
      const end = await askForYes({ saved: async () => null, tellNo, signIn, restore, storeYes: () => say(true, time) });
      expect(end).toBe('agreed');
      await sync();
    },
  };
}

const drink = (id: string): LogAction => ({ type: 'water/add', entry: { id, day: DAY, at: at('08:00'), ml: 250, vessel: null } });
const check = (over: Partial<RecoveryCheck>): LogAction => ({
  type: 'check/put',
  check: { day: DAY, viewedAt: null, feel: null, waterMl: 0, ...over },
});
const routine = (id: string, name = id): LogAction => ({
  type: 'routine/put',
  routine: { id, name, order: 0, exercises: [] } as unknown as Extract<LogAction, { type: 'routine/put' }>['routine'],
});

describe('a second phone of the same person', () => {
  it('keeps the plan made on it and gets the logs back, when nothing was logged yet', async () => {
    const [a, b] = [await phone(drink('a'), routine('ra')), await phone(routine('rb'))];
    await a.agree('09:00');
    await b.agree('10:00');
    expect(b.state().routines.map((r) => r.id)).toEqual(['rb', 'ra']);
    expect(b.state().water.map((w) => w.id)).toEqual(['a']);
    expect(await a.held()).toEqual(['routine:ra', 'routine:rb', 'water:a']);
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
    expect(await a.held()).toEqual(['water:b']);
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
    expect(b.line()).toMatch(/A copy may still be/);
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
  expect(old.line()).toMatch(/A copy may still be/);
  old.say(false, '10:00');
  await old.sync();
  expect(await a.held()).toEqual([]);
  expect(old.line()).toBe('Not backed up. Everything is on this iPhone.');
});

describe('a second phone never costs the first one anything', () => {
  const weight = (weightKg: number): LogAction => ({ type: 'profile', patch: { weightKg } });

  it('that said no before it signed in, for its own old copy, leaves the backup alone', async () => {
    const a = await phone(drink('a1'), drink('a2'));
    await a.agree('09:00');
    const b = await namelessPhone(drink('b1'));
    b.dispatch({ type: 'load', state: { ...b.state(), lastSyncAt: at('08:30') } });
    b.say(true, '08:40');
    await b.sync();
    b.say(false, '10:00');
    await b.sync();
    await b.agree('10:05');
    expect(
      b
        .state()
        .water.map((w) => w.id)
        .sort(),
    ).toEqual(['a1', 'a2', 'b1']);
    expect(await a.held()).toEqual(['water:a1', 'water:a2', 'water:b1']);
  });

  it('keeps what it changed and deleted when the first phone syncs again', async () => {
    const a = await phone(drink('x'), drink('y'), routine('r'), weight(90));
    await a.agree('09:00');
    const b = await phone();
    await b.agree('10:00');
    b.dispatch({ type: 'water/remove', id: 'x' });
    b.dispatch({ type: 'routine/remove', id: 'r' });
    b.dispatch(weight(80));
    await b.sync();
    await a.sync();
    expect(await a.held()).toEqual(['profile', 'water:y']);
    expect((await a.bodies()).profile).toMatchObject({ weightKg: 80 });
  });

  it('restored a while ago, sends no old values when it agrees later', async () => {
    const a = await phone(weight(90));
    await a.agree('09:00');
    const b = await phone();
    expect(await b.restore()).toBe('restored');
    a.dispatch(weight(85));
    await a.sync();
    await b.agree('11:00');
    expect((await a.bodies()).profile).toMatchObject({ weightKg: 85 });
    expect(b.state().profile.weightKg).toBe(85);
  });

  it('takes the newer routine too, and keeps the one that was changed here', async () => {
    const a = await phone(routine('r', 'old'), routine('q', 'old'));
    await a.agree('09:00');
    const b = await phone();
    await b.restore();
    a.dispatch(routine('r', 'new'));
    await a.sync();
    b.dispatch(routine('q', 'mine'));
    await b.agree('11:00');
    expect(Object.fromEntries(b.state().routines.map((r) => [r.id, r.name]))).toEqual({ r: 'new', q: 'mine' });
  });

  it.each(['the phone with old copies', 'the phone with the new ones'])(
    'after a stop on both, %s may start first and nothing new is lost',
    async (first) => {
      const a = await phone(weight(90), routine('r', 'old'));
      await a.agree('09:00');
      const b = await phone();
      await b.agree('09:10');
      a.dispatch(weight(80));
      a.dispatch(routine('r', 'new'));
      await a.sync();
      b.say(false, '10:00');
      await b.sync();
      await a.sync();
      expect(await a.held()).toEqual([]);
      const order = first.includes('old') ? [b, a] : [a, b];
      await order[0]!.agree('10:10');
      await order[1]!.agree('10:20');
      const kept = await a.bodies();
      expect([kept.profile, kept['routine:r']]).toMatchObject([{ weightKg: 80 }, { name: 'new' }]);
      expect(a.state().profile.weightKg).toBe(80);
      expect(a.state().routines[0]?.name).toBe('new');
    },
  );

  it('keeps what it changed after a restore, also when backup stops and starts', async () => {
    const a = await phone(weight(90));
    await a.agree('09:00');
    const b = await phone();
    await b.agree('09:10');
    b.dispatch(weight(80));
    await b.sync();
    b.say(false, '10:00');
    await b.sync();
    await a.sync();
    await a.agree('10:10');
    await b.agree('10:20');
    expect(b.state().profile.weightKg).toBe(80);
    expect((await a.bodies()).profile).toMatchObject({ weightKg: 80 });
  });

  it('keeps the newer value when the answer to its no gets lost', async () => {
    const a = await phone(weight(90));
    await a.agree('09:00');
    const b = await phone();
    await b.agree('09:10');
    b.dispatch(weight(80));
    await b.sync();
    b.say(false, '10:00');
    b.loseAnswer();
    await expect(b.sync()).rejects.toThrow('lost');
    await a.sync();
    await a.agree('10:10');
    await b.sync();
    await b.agree('10:20');
    expect(b.state().profile.weightKg).toBe(80);
    expect((await a.bodies()).profile).toMatchObject({ weightKg: 80 });
  });

  it('that said no without a connection before it signed in, leaves the backup alone', async () => {
    const a = await phone(drink('a1'));
    await a.agree('09:00');
    const b = await namelessPhone(drink('b1'));
    b.say(true, '08:40');
    await b.sync();
    b.say(false, '10:00');
    await b.agree('10:05');
    await b.sync();
    expect(await a.held()).toEqual(['water:a1', 'water:b1']);
  });

  it('does not bring back a drink that was undone, from an old count on the check', async () => {
    const a = await phone(check({ waterMl: 500 }));
    await a.agree('09:00');
    const b = await phone({ type: 'water/remove', id: `w${DAY}` });
    await b.agree('10:00');
    expect(b.state().water).toEqual([]);
  });
});

/** What only edit times can tell apart. Every case is one the outbox of the last build got wrong. */
describe('of two copies the one that was edited later is kept', () => {
  const weight = (weightKg: number): LogAction => ({ type: 'profile', patch: { weightKg } });
  const name = (p: Awaited<ReturnType<typeof phone>>, id: string) => p.state().routines.find((r) => r.id === id)?.name;
  const backedUpName = async (p: Awaited<ReturnType<typeof phone>>, id: string) =>
    ((await p.bodies())[`routine:${id}`] as { name?: string } | undefined)?.name;
  /** Two phones with the same routine and backup on. */
  const pair = async (...actions: LogAction[]) => {
    const a = await phone(routine('r', 'first'), ...actions);
    await a.agree('09:00');
    const b = await phone();
    await b.agree('09:10');
    return { a, b };
  };

  it('when the phone with the old copy stops and starts, and the other one does not sync in between', async () => {
    const { a, b } = await pair();
    a.dispatch(routine('r', 'newer'));
    await a.sync();
    b.say(false, '10:00');
    // The no and the yes reach the server together with the old copy, and nobody asked the other phone.
    await b.sync();
    b.say(true, '10:05');
    await b.sync();
    expect(await backedUpName(b, 'r')).toBe('first');
    await a.sync();
    await b.sync();
    expect([await backedUpName(a, 'r'), name(a, 'r'), name(b, 'r')]).toEqual(['newer', 'newer', 'newer']);
  });

  it.each(['earlier', 'later'])(
    'when both changed it before a stop, and the phone with the %s edit says yes last',
    async (last) => {
      const { a, b } = await pair();
      a.dispatch(routine('r', 'earlier'));
      b.dispatch(routine('r', 'later'));
      b.say(false, '10:00');
      await b.sync();
      await a.sync();
      const [one, two] = last === 'earlier' ? [b, a] : [a, b];
      await one.agree('10:10');
      await two.agree('10:20');
      await one.sync();
      expect([await backedUpName(a, 'r'), name(a, 'r'), name(b, 'r')]).toEqual(['later', 'later', 'later']);
    },
  );

  it('for each field of the profile, on a phone that was restored during setup', async () => {
    const a = await phone(weight(90), { type: 'profile', patch: { heightCm: 170 } });
    await a.agree('09:00');
    const b = await phone();
    expect(await b.restore()).toBe('restored');
    a.dispatch(weight(85));
    await a.sync();
    b.dispatch({ type: 'profile', patch: { heightCm: 180 } });
    await b.agree('10:00');
    await a.sync();
    const both = { weightKg: 85, heightCm: 180 };
    expect((await a.bodies()).profile).toMatchObject(both);
    expect([a.state().profile, b.state().profile]).toMatchObject([both, both]);
  });

  it('for each field of the profile, when both phones changed it without a signal', async () => {
    const { a, b } = await pair(weight(90));
    a.dispatch({ type: 'profile', patch: { goal: 'gain', weightKg: 91 } });
    b.dispatch({ type: 'profile', patch: { heightCm: 180, weightKg: 92 } });
    await b.sync();
    await a.sync();
    await b.sync();
    const both = { goal: 'gain', heightCm: 180, weightKg: 92 };
    expect([a.state().profile, b.state().profile]).toMatchObject([both, both]);
  });

  it('when it was deleted, also after a yes on the phone that still has it', async () => {
    const { a, b } = await pair();
    a.dispatch({ type: 'routine/remove', id: 'r' });
    await a.sync();
    b.say(false, '10:00');
    await b.sync();
    b.say(true, '10:05');
    await b.sync();
    await a.sync();
    expect([await backedUpName(a, 'r'), name(a, 'r'), name(b, 'r')]).toEqual([undefined, undefined, undefined]);
    expect([...Object.keys(a.state().marks), ...Object.keys(b.state().marks)]).not.toContain('routine:r');
  });

  it('when it was changed after another phone deleted it', async () => {
    const { a, b } = await pair();
    a.dispatch({ type: 'routine/remove', id: 'r' });
    await a.sync();
    b.dispatch(routine('r', 'still in use'));
    await b.sync();
    await a.sync();
    expect([name(a, 'r'), name(b, 'r')]).toEqual(['still in use', 'still in use']);
  });

  it('when the phone that has it was wiped and only got it back', async () => {
    const { a, b } = await pair();
    a.dispatch(routine('r', 'newer'));
    await a.sync();
    const wiped = await phone();
    await wiped.agree('09:30');
    wiped.say(false, '10:00');
    await wiped.sync();
    // The other phone never heard of the newer one, and made the old one itself.
    await b.sync();
    await b.agree('10:10');
    expect(await backedUpName(b, 'r')).toBe('first');
    await wiped.agree('10:20');
    await b.sync();
    expect([await backedUpName(b, 'r'), name(wiped, 'r'), name(b, 'r')]).toEqual(['newer', 'newer', 'newer']);
  });
});

describe('a workout that another phone removed', () => {
  const workout = (over: object = {}): LogAction => ({
    type: 'session/put',
    session: {
      id: 's1',
      kind: 'lift',
      title: 'Lifting',
      day: DAY,
      startedAt: at('06:00'),
      endedAt: at('06:50'),
      exercises: [{ name: 'Squat', sets: [60, 80, 100].map((weightKg) => ({ weightKg, reps: 5, done: true })) }],
      run: null,
      mobility: null,
      notes: '',
      ...over,
    },
  });
  const weights = (p: Awaited<ReturnType<typeof phone>>) =>
    p.state().sessions.map((s) => s.exercises.map((e) => e.sets.map((x) => x.weightKg)));

  it('comes back with all its sets when it was changed here later', async () => {
    const a = await phone(workout());
    await a.agree('09:00');
    const b = await phone();
    await b.agree('09:10');
    a.dispatch({ type: 'session/remove', id: 's1' });
    await a.sync();
    b.dispatch({ type: 'session/put', session: { ...b.state().sessions[0]!, notes: 'Felt good' } });
    await b.sync();
    await a.sync();
    expect([weights(a), weights(b)]).toEqual([[[[60, 80, 100]]], [[[60, 80, 100]]]]);
    const { entries } = await a.read('0');
    expect(entries.map((e) => e.id).filter((id) => id.startsWith('set:'))).toHaveLength(3);
  });

  it('comes back here with all its sets when the other phone changed it after it was removed here', async () => {
    const a = await phone(workout());
    await a.agree('09:00');
    const b = await phone();
    await b.agree('09:10');
    a.dispatch({ type: 'session/remove', id: 's1' });
    b.dispatch({ type: 'session/put', session: { ...b.state().sessions[0]!, notes: 'Felt good' } });
    await b.sync();
    await a.sync();
    expect(weights(a)).toEqual([[[60, 80, 100]]]);
    expect(a.state().sessions[0]?.notes).toBe('Felt good');
    expect(a.line()).toBe('Backed up. Last backup today.');
  });
});

describe('a workout whose lifts were changed on both phones', () => {
  type P = Awaited<ReturnType<typeof phone>>;
  type Lift = WorkoutSession['exercises'][number];
  const lift = (name: string, ...weights: number[]): Lift => ({
    name,
    sets: weights.map((weightKg) => ({ weightKg, reps: 5, done: true })),
  });
  const change = (p: P, with_: (s: WorkoutSession) => Partial<WorkoutSession>) => {
    const session = p.state().sessions[0]!;
    p.dispatch({ type: 'session/put', session: { ...session, ...with_(session) } });
  };
  const add = (p: P, ...lifts: Lift[]) => change(p, (s) => ({ exercises: [...s.exercises, ...lifts] }));
  const drop = (p: P, name: string) => change(p, (s) => ({ exercises: s.exercises.filter((e) => e.name !== name) }));
  const note = (p: P) => change(p, () => ({ notes: 'Felt good' }));
  const shown = (p: P) =>
    p
      .state()
      .sessions.flatMap((s) => s.exercises.map((e) => `${e.name}:${e.sets.map((x) => x.weightKg).join()}`))
      .sort();
  const pair = async () => {
    const session: WorkoutSession = {
      id: 's1',
      kind: 'lift',
      title: 'Lifting',
      day: DAY,
      startedAt: at('06:00'),
      endedAt: at('06:50'),
      exercises: [lift('Squat', 100), lift('Row', 60)],
      run: null,
      mobility: null,
      notes: '',
    };
    const a = await phone({ type: 'session/put', session });
    await a.agree('09:00');
    const b = await phone();
    await b.agree('09:10');
    return { a, b };
  };
  const all = async (...phones: P[]) => {
    for (let i = 0; i < 3; i++) for (const p of phones) await p.sync();
  };
  /** Both show this, nothing waits, and no set is held that no screen shows. */
  const expectBoth = (a: P, b: P, ...lifts: string[]) => {
    expect([shown(a), shown(b)]).toEqual([lifts, lifts]);
    expect(a.state().sessions).toEqual(b.state().sessions);
    for (const p of [a, b]) {
      expect([p.state().loose, p.state().bases]).toEqual([{}, {}]);
      expect(p.line()).toBe('Backed up. Last backup today.');
    }
  };

  it('keeps a lift that reached the server while the other phone was sending', async () => {
    const { a, b } = await pair();
    add(a, lift('Bench', 80));
    note(b);
    b.whenItSends(a.sync);
    await b.sync();
    await all(a, b);
    expectBoth(a, b, 'Bench:80', 'Row:60', 'Squat:100');
  });

  describe.each([
    ['the phone with the older edit syncs first', true],
    ['the phone with the later edit syncs first', false],
  ])('when %s', (_, olderFirst) => {
    const order = (a: P, b: P) => (olderFirst ? [a, b] : [b, a]);

    it('keeps a lift that was added on one, when only a note was changed later on the other', async () => {
      const { a, b } = await pair();
      add(a, lift('Bench', 80));
      note(b);
      await all(...order(a, b));
      expectBoth(a, b, 'Bench:80', 'Row:60', 'Squat:100');
      expect(a.state().sessions[0]!.notes).toBe('Felt good');
    });

    it('keeps the lifts of both', async () => {
      const { a, b } = await pair();
      add(a, lift('Bench', 80, 85), lift('Curl', 15));
      add(b, lift('Press', 40), lift('Dip', 10));
      await all(...order(a, b));
      expectBoth(a, b, 'Bench:80,85', 'Curl:15', 'Dip:10', 'Press:40', 'Row:60', 'Squat:100');
    });

    it('does not bring back a lift that was removed', async () => {
      const { a, b } = await pair();
      note(a);
      drop(b, 'Row');
      await all(...order(a, b));
      expectBoth(a, b, 'Squat:100');
    });

    it('does not bring it back either when the other phone made the later edit', async () => {
      const { a, b } = await pair();
      drop(a, 'Row');
      note(b);
      await all(...order(a, b));
      // The list of lifts of the later edit counts, and the sets of the one that was removed stay removed.
      expect([shown(a), shown(b)]).toEqual([
        ['Row:', 'Squat:100'],
        ['Row:', 'Squat:100'],
      ]);
    });

    it('keeps the set that was done after the other phone removed the lift', async () => {
      const { a, b } = await pair();
      drop(a, 'Row');
      change(b, (s) => ({
        exercises: s.exercises.map((e) => (e.name === 'Row' ? { ...e, sets: [...e.sets, ...lift('Row', 65).sets] } : e)),
      }));
      await all(...order(a, b));
      expectBoth(a, b, 'Row:65', 'Squat:100');
    });
  });
});

it('a record the server will not take stays here, is named, and is sent again once it was changed', async () => {
  const a = await phone(drink('a'));
  await a.agree('09:00');
  // A drink of nothing: the contract asks for more.
  a.dispatch({ type: 'water/add', entry: { id: 'z', day: DAY, at: at('08:00'), ml: -1, vessel: null } });
  await a.sync();
  expect(refusedRecords(a.state())).toMatchObject([{ kind: 'water', body: { id: 'z' }, reason: 'bad_body' }]);
  expect(a.line()).not.toMatch(/^Backed up/);
  a.dispatch({ type: 'water/remove', id: 'z' });
  await a.sync();
  expect(refusedRecords(a.state())).toEqual([]);
  expect(a.line()).toBe('Backed up. Last backup today.');
});

it('when the server cannot say what it holds, the first phone sends nothing and asks again next time', async () => {
  const [a, b] = [await phone(drink('a')), await phone()];
  await a.agree('09:00');
  await b.agree('10:00');
  const answers = [{ kind: 'food', granted: true, at: at('10:00'), wording: 'x' }] as const;
  const before = a.state();
  const after = logReducer(before, { type: 'consents/synced', sent: {}, answers });
  expect(after.marks).toEqual(before.marks);
  expect(after.consents.food).toEqual(before.consents.food);
});

describe('the steps of a yes', () => {
  const steps = (over: object) => {
    const done: string[] = [];
    const step =
      <T>(name: string, answer: T) =>
      async () => {
        done.push(name);
        return answer;
      };
    const all = {
      saved: step<{ linked: boolean } | null>('saved', null),
      tellNo: step('tell no', true),
      signIn: step<{ linked: boolean } | null>('sign in', { linked: true }),
      restore: step<'restored' | 'nothing' | 'failed'>('restore', 'restored'),
      storeYes: () => void done.push('yes'),
      ...Object.fromEntries(Object.entries(over).map(([k, v]) => [k, step(k, v)])),
    };
    return askForYes(all).then((end) => ({ end, yes: done.includes('yes'), done }));
  };

  it('come in the one safe order', async () => {
    expect(await steps({})).toEqual({ end: 'agreed', yes: true, done: ['saved', 'tell no', 'sign in', 'restore', 'yes'] });
    expect((await steps({ saved: { linked: true } })).done).toEqual(['saved', 'restore', 'yes']);
    expect((await steps({ saved: { linked: false } })).done).toContain('sign in');
  });

  it('wait for a sync that is on its way, and go no further when the no did not arrive', async () => {
    let left = 2;
    expect(
      await answersTold(
        () => left > 0,
        async () => void (left -= 1),
      ),
    ).toBe(true);
    expect(
      await answersTold(
        () => true,
        async () => undefined,
      ),
    ).toBe(false);
  });

  it('store nothing when one of them did not work', async () => {
    expect(await steps({ tellNo: false })).toEqual({ end: 'not_linked', yes: false, done: ['saved', 'tellNo'] });
    expect(await steps({ signIn: null })).toMatchObject({ end: 'cancelled', yes: false });
    expect(await steps({ signIn: { linked: false } })).toMatchObject({ end: 'not_linked', yes: false });
    expect(await steps({ restore: 'failed' })).toMatchObject({ end: 'not_restored', yes: false });
  });

  it('a restore that failed says so, and one that worked is in the log', async () => {
    const seen: LogAction[] = [];
    expect(
      await runRestore(
        async () => Promise.reject(new Error('offline')),
        (a) => seen.push(a),
      ),
    ).toBe('failed');
    expect(
      await runRestore(
        async () => ({ entries: [], deleted: [], cursor: '0', more: false }),
        (a) => seen.push(a),
      ),
    ).toBe('nothing');
    expect(seen).toEqual([]);
    expect(
      await runRestore(
        async () => ({ entries: [{ id: 'prefs', body: {}, updatedAt: at('08:00') }], deleted: [], cursor: '1', more: false }),
        (a) => seen.push(a),
      ),
    ).toBe('restored');
    expect(seen.map((a) => a.type)).toEqual(['restore']);
  });
});
