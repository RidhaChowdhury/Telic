import { Me, PushResponse } from '../../../src/contracts/api/payloads';
import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';

import { appleKeys, call, ELEVEN, food, newPhone, NINE, phoneWith, routine, signedInPhone, TEN, workout } from './phones';

/** The kinds the app sent before release 1, each once, as it sent them. */
const EVERY_OLD_KIND = {
  profile: {
    sex: null,
    birthYear: null,
    heightCm: 170,
    weightKg: 68,
    targetWeightKg: null,
    goal: 'gain',
    intensity: 'steady',
    focus: 'general',
    activity: 'moderate',
    weightUnit: 'lb',
    workoutTime: null,
    notificationsPerDay: 2,
    waterTargetMl: 2500,
    noLossTargets: false,
  },
  prefs: { onSkippedWorkout: 'push', onMissedFood: null, snoozed: {} },
  'food:1': food('1'),
  'session:1': workout('1'),
  'check:2026-12-20': { day: '2026-12-20', viewedAt: null, feel: 4, waterMl: 500 },
  'routine:1': routine('1'),
  'program:1': { id: '1', name: 'Week', kind: 'rotation', days: ['1', null], position: 0, lastDay: null, block: null },
  'exercise:1': {
    id: '1',
    name: 'Belt squat',
    liftType: 'compound',
    equipment: 'machine',
    lowerBody: true,
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: [],
  },
  lifting: {
    activeProgramId: '1',
    seeded: true,
    askEffort: false,
    restSec: { compound: 180, 'two-muscle': 120, isolation: 90 },
    warmupRestSec: 60,
    sound: true,
    lockScreen: true,
    focusAlerts: false,
    bar: { lb: 45, kg: 20 },
    plates: { lb: [45, 25], kg: [20, 10] },
  },
};

let db: TestD1;
const realFetch = globalThis.fetch;
const count = (table: string) => Number(db.rows(`SELECT count(*) AS n FROM ${table}`)[0]?.n);

beforeEach(() => {
  db = emptyD1();
  globalThis.fetch = appleKeys as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('health and registration', () => {
  it('says which code is running, to anyone', async () => {
    expect(await call(db, 'GET', '/v1/health')).toEqual({ status: 200, body: { ok: true, version: 'abc' } });
  });

  it('takes a phone with no body, as old builds send it, and notes an adult', async () => {
    expect((await call(db, 'POST', '/v1/devices')).status).toBe(201);
    expect((await call(db, 'POST', '/v1/devices', { adult: true })).status).toBe(201);
    expect(db.rows('SELECT adult FROM people ORDER BY adult')).toEqual([{ adult: null }, { adult: 1 }]);
  });

  it.each([
    ['not an adult', { adult: false }, 400],
    ['not JSON', '{', 400],
    ['too long', 'x'.repeat(1025), 413],
  ])('refuses a registration that is %s', async (_, body, status) => {
    expect((await call(db, 'POST', '/v1/devices', body)).status).toBe(status);
    expect(count('devices')).toBe(0);
  });

  it('shows a new phone who it is', async () => {
    const me = Me.parse((await (await newPhone(db)).send('GET', '/v1/me')).body);
    expect(me).toMatchObject({ plan: 'free', signedIn: false, consents: [] });
  });

  it('answers a failure with a request id, and logs the route without what was sent', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const answer = await call({}, 'DELETE', '/v1/entries?day=private', undefined, { Authorization: `Bearer ${'a'.repeat(64)}` });
    const line = String(log.mock.calls[0]?.[0]);
    log.mockRestore();
    expect(answer).toMatchObject({ status: 500, body: { error: 'server_error' } });
    expect(JSON.parse(line)).toEqual({ route: 'DELETE /v1/entries', error: 'TypeError', requestId: answer.body.requestId });
  });
});

describe('a yes and a no', () => {
  it('a no removes that kind from every phone of the person, in both tables, and nothing else', async () => {
    const [a, b, other] = [await signedInPhone(db), await signedInPhone(db), await signedInPhone(db, 'sub-b')];
    for (const p of [a, other]) for (const k of ['food', 'training'] as const) await p.answer(k, true, NINE);
    await a.push({ 'food:1': food('1'), 'routine:1': routine('1') });
    await b.push({ 'food:2': food('2') });
    await other.push({ 'food:3': food('3') });
    // What the server before this one kept is still in the old table, for every phone.
    db.rows(
      "INSERT INTO entries (device_id, id, kind, body, updated_at) SELECT id, 'food:1', 'food', '{}', ? FROM devices",
      NINE,
    );
    await b.answer('food', false, TEN);
    expect(await a.held()).toEqual({ 'routine:1': routine('1') });
    expect([count('records'), count('entries')]).toEqual([2, 1]);
    expect(await other.held()).toEqual({ 'food:3': food('3') });
  });

  it('an older no that arrives late removes nothing', async () => {
    const a = await signedInPhone(db);
    await a.answer('food', true, TEN);
    await a.push({ 'food:1': food('1') });
    await a.answer('food', false, NINE);
    expect(await a.held()).toEqual({ 'food:1': food('1') });
  });

  it('the no counts when both came at the same moment', async () => {
    const a = await newPhone(db);
    await a.answer('food', false, TEN);
    expect((await a.answer('food', true, TEN)).body.consents).toMatchObject([{ granted: false }]);
    await a.answer('training', true, TEN);
    expect((await a.answer('training', false, TEN)).body.consents).toMatchObject([{ granted: false }, { granted: false }]);
  });

  it('a phone clock in the future cannot lock a yes in', async () => {
    const a = await newPhone(db);
    await a.answer('coach', true, '2099-01-01T00:00:00.000Z');
    expect((await a.answer('coach', false, '2099-01-01T00:00:00.000Z')).body.consents).toMatchObject([{ granted: false }]);
  });

  it('can be given again, and then the data comes again', async () => {
    const a = await signedInPhone(db);
    await a.answer('food', false, NINE);
    await a.answer('food', true, TEN);
    expect((await a.push({ 'food:1': food('1') })).body.accepted).toEqual(['food:1']);
  });
});

describe('entries', () => {
  it('takes every kind the app before release 1 sends, after a yes, and gives it back', async () => {
    const a = await signedInPhone(db);
    for (const k of ['body', 'food', 'recovery', 'training'] as const) await a.answer(k, true, NINE);
    expect((await a.push(EVERY_OLD_KIND)).body.accepted).toHaveLength(9);
    expect(await a.held()).toEqual(EVERY_OLD_KIND);
  });

  it('hands back what it cannot take and keeps the rest', async () => {
    const a = await signedInPhone(db);
    await a.answer('food', true, NINE);
    const { status, body } = await a.push({
      'food:1': food('1'),
      'routine:1': routine('1'),
      'medicine:1': {},
      'constructor:1': {},
      'water:1': { ml: 0 },
      'food:2': { ...food('2'), x: 'a'.repeat(65536) },
    });
    expect(status).toBe(200);
    const answer = PushResponse.parse(body);
    expect(answer.accepted).toEqual(['food:1']);
    expect(Object.fromEntries((answer.invalid ?? []).map((i) => [i.id, i.reason]))).toEqual({
      'medicine:1': 'unknown_kind',
      'constructor:1': 'unknown_kind',
      'water:1': 'bad_body',
      'food:2': 'too_large',
      'routine:1': 'no_consent',
    });
  });

  it('one change without a body does not lose the others', async () => {
    const a = await signedInPhone(db);
    await a.answer('food', true, NINE);
    const changes = [
      { id: 'food:1', deleted: false },
      { id: 'food:2', deleted: false, body: null },
      7,
      { id: 'food:3', deleted: false, body: food('3') },
    ];
    const { status, body } = await a.send('POST', '/v1/entries', { changes });
    expect(status).toBe(200);
    expect(body.accepted).toEqual(['food:3']);
    expect(body.invalid?.map((i) => i.reason)).toEqual(['bad_body', 'bad_body', 'bad_body']);
  });

  it('deletes without a yes, and notes nothing about what it never had', async () => {
    const a = await signedInPhone(db);
    await a.answer('food', true, NINE);
    await a.push({ 'food:1': food('1') });
    db.rows('DELETE FROM consents');
    expect((await a.push({ 'food:1': null, 'food:never': null })).body.accepted).toEqual(['food:1', 'food:never']);
    expect(await a.held()).toEqual({});
    expect(db.tablesHolding('food:never')).toEqual([]);
  });

  it('a delete also empties what the old table still has, also when that is the only copy', async () => {
    const [a, other] = [await signedInPhone(db), await signedInPhone(db, 'sub-b')];
    for (const p of [a, other]) {
      await p.answer('food', true, NINE);
      await p.push({ 'food:1': food('1') });
    }
    // The late one came to the old server after the migration had run, so `records` does not have it.
    for (const id of ['food:1', 'food:late'])
      db.rows("INSERT INTO entries (device_id, id, kind, body, updated_at) SELECT id, ?, 'food', '{}', ? FROM devices", id, NINE);
    await a.push({ 'food:1': null, 'food:late': null });
    // What is left with its text is the other person's.
    const withText = (table: string) => db.rows(`SELECT count(*) AS n FROM ${table} WHERE body IS NOT NULL`)[0]?.n;
    expect([withText('records'), withText('entries')]).toEqual([1, 2]);
    expect(await other.held()).toEqual({ 'food:1': food('1') });
  });

  it('takes 500 changes in one go, not 501, and not more than 4 MB', async () => {
    const a = await signedInPhone(db);
    await a.answer('food', true, NINE);
    const many = (n: number, size: number) =>
      Object.fromEntries(Array.from({ length: n }, (_, i) => [`food:${i}`, { ...food(`${i}`), x: 'a'.repeat(size) }]));
    expect((await a.push(many(500, 1000))).body.accepted).toHaveLength(500);
    expect((await a.push(many(501, 1))).status).toBe(400);
    expect((await a.push(many(200, 21000))).status).toBe(413);
  });
});

describe('a phone build from before release 1', () => {
  it('is refused when nothing was kept, so it does not say there is a backup', async () => {
    const old = await signedInPhone(db, 'sub-a', true);
    expect(await old.push({ profile: EVERY_OLD_KIND.profile })).toMatchObject({
      status: 403,
      body: { error: 'consent_required', consent: 'body' },
    });
    expect(count('records')).toBe(0);
  });

  it('is answered as before when some of it was kept', async () => {
    const old = await signedInPhone(db, 'sub-a', true);
    await old.answer('training', true, NINE);
    const { status, body } = await old.push(EVERY_OLD_KIND);
    expect(status).toBe(200);
    expect(body.accepted?.sort()).toEqual(['exercise:1', 'lifting', 'prefs', 'program:1', 'routine:1', 'session:1']);
  });

  it('may not back up before somebody has signed in, and is not told that it did', async () => {
    const old = await newPhone(db, true);
    await old.answer('body', true, NINE);
    expect(await old.push({ profile: EVERY_OLD_KIND.profile })).toMatchObject({ status: 401, body: { error: 'unauthorized' } });
    expect((await old.send('GET', '/v1/entries')).status).toBe(401);
    expect(count('records')).toBe(0);
  });

  it('is told the old coach is not there', async () => {
    expect((await (await newPhone(db, true)).send('POST', '/v1/coach/chat', { text: 'x' })).status).toBe(501);
  });
});

describe('sign in with Apple', () => {
  it('names the nameless person, and a second phone joins with its yes, not with its no', async () => {
    const [a, b] = [await newPhone(db), await newPhone(db)];
    await a.answer('food', true, NINE);
    await a.signIn('sub-a', 'Sam');
    await a.push({ 'food:1': food('1') });
    await b.answer('food', false, TEN);
    await b.answer('training', true, TEN);
    const joined = await b.signIn('sub-a');
    expect(db.rows('SELECT id, name FROM people')).toEqual([{ id: joined.body.account, name: 'Sam' }]);
    expect(Me.parse((await a.send('GET', '/v1/me')).body)).toMatchObject({
      signedIn: true,
      consents: [
        { kind: 'food', granted: true },
        { kind: 'training', granted: true },
      ],
    });
    await b.push({ 'routine:1': routine('1') });
    expect(await a.held()).toEqual({ 'food:1': food('1'), 'routine:1': routine('1') });
  });

  it('with another Apple ID makes another person, who has not said yes', async () => {
    const a = await newPhone(db);
    await a.answer('food', true, NINE);
    const first = await a.signIn('sub-a');
    const second = await a.signIn('sub-b');
    expect(second.body.account).not.toBe(first.body.account);
    expect(Me.parse((await a.send('GET', '/v1/me')).body).consents).toEqual([]);
    await a.answer('food', true, ELEVEN);
    expect((await a.signIn('sub-a')).body.account).toBe(first.body.account);
  });

  it('with another Apple ID leaves the first log with the first person', async () => {
    const a = await signedInPhone(db);
    await a.answer('food', true, NINE);
    await a.push({ 'food:1': food('1') });
    await a.signIn('sub-b');
    expect(await a.held()).toEqual({});
    await a.answer('food', true, TEN);
    await a.push({ 'food:2': food('2') });
    expect(await a.held()).toEqual({ 'food:2': food('2') });

    const again = await newPhone(db);
    await again.signIn('sub-a');
    expect(await again.held()).toEqual({ 'food:1': food('1') });
    // Back to the first person on the first phone: their log is there, and the second person's stays behind.
    await a.signIn('sub-a');
    expect(await a.held()).toEqual({ 'food:1': food('1') });
  });

  it('names what was deleted by id alone', async () => {
    const a = await signedInPhone(db);
    await a.answer('food', true, NINE);
    await a.push({ 'food:1': food('1'), 'food:2': food('2') });
    await a.push({ 'food:1': null });
    const { body } = await a.send('GET', '/v1/entries');
    expect(body.entries?.map((e) => e.id)).toEqual(['food:2']);
    expect(body.deleted).toEqual(['food:1']);
  });

  it('with a bad token is a bad request, not a reason to throw the phone token away', async () => {
    const a = await newPhone(db);
    expect((await a.send('POST', '/v1/auth/apple', { identityToken: 'a.b.c', name: null })).status).toBe(400);
    expect((await a.send('GET', '/v1/me')).status).toBe(200);
  });
});

describe('sign out', () => {
  const out = 'DELETE';
  const PATH = '/v1/devices/current';

  it('ends the token of this phone for every call, and keeps the backup and the other phones', async () => {
    const [a, b] = [await signedInPhone(db), await signedInPhone(db)];
    await a.answer('food', true, NINE);
    await a.push({ 'food:1': food('1') });
    expect(await a.send(out, PATH)).toEqual({ status: 204, body: {} });
    for (const [method, path] of [
      ['GET', '/v1/entries'],
      ['GET', '/v1/me'],
      [out, PATH],
    ] as const)
      expect(await a.send(method, path)).toMatchObject({ status: 401, body: { error: 'unauthorized' } });
    expect(await a.push({ 'food:2': food('2') })).toMatchObject({ status: 401 });
    expect(await b.held()).toEqual({ 'food:1': food('1') });
  });

  it('gives the backup back to who signs in again, and nothing of it to somebody else on the same phone', async () => {
    const a = await signedInPhone(db);
    await a.answer('food', true, NINE);
    await a.push({ 'food:1': food('1') });
    await a.send(out, PATH);
    expect(await (await signedInPhone(db, 'sub-b')).held()).toEqual({});
    expect(await (await signedInPhone(db)).held()).toEqual({ 'food:1': food('1') });
  });

  it('works for a phone nobody signed in on, and never without a token', async () => {
    const nameless = await newPhone(db);
    expect((await nameless.send(out, PATH)).status).toBe(204);
    expect((await nameless.send('GET', '/v1/me')).status).toBe(401);
    expect((await call(db, out, PATH)).status).toBe(401);
  });

  it('lets one phone after another sign out, and leaves each row with its person', async () => {
    const [a, b] = [await signedInPhone(db), await signedInPhone(db)];
    const rows = () => db.rows('SELECT id, person_id, account_id FROM devices ORDER BY id');
    const before = rows();
    for (const phone of [a, b]) expect((await phone.send(out, PATH)).status).toBe(204);
    expect(rows()).toEqual(before);
    // `parked:` would hide what was sent before release 1 from migration 0006.
    expect(db.rows('SELECT token_hash FROM devices ORDER BY id')).toEqual(
      before.map((d) => ({ token_hash: `ended:${String(d.id)}` })),
    );
  });

  /** The same database, with a whole other call run just before one of this call's own. */
  function interrupted(at: number, other: () => Promise<unknown>) {
    let asked = 0;
    const turn = async () => {
      if (asked++ === at) await other();
    };
    type Real = ReturnType<TestD1['prepare']>;
    const wrap = (real: Real): Real =>
      Object.assign(Object.create(real) as Real, {
        real,
        bind: (...values: unknown[]) => wrap(real.bind(...values)),
        first: async () => (await turn(), real.first()),
        all: async () => (await turn(), real.all()),
        run: async () => (await turn(), real.run()),
      });
    const through = Object.assign(Object.create(db) as TestD1, {
      prepare: (sql: string) => wrap(db.prepare(sql)),
      batch: async (all: { real: Real }[]) => (await turn(), db.batch(all.map((s) => s.real))),
    });
    return { through, asked: () => asked };
  }

  it.each(['sub-a', 'sub-b'])(
    'holds at every moment of a sign-in as %s, whichever of the two is inside the other',
    async (sub) => {
      for (const outInside of [true, false]) {
        let at = 0;
        for (; ; at += 1) {
          db = emptyD1();
          const a = await signedInPhone(db);
          const b = await signedInPhone(db, 'sub-b');
          await b.answer('food', true, NINE);
          await b.push({ 'food:1': food('1') });
          const answers: Record<string, number> = {};
          const signIn = async (on: TestD1) => (answers.in = (await phoneWith(on, a.token).signIn(sub)).status);
          const signOut = async (on: TestD1) => (answers.out = (await phoneWith(on, a.token).send(out, PATH)).status);
          const { through, asked } = interrupted(at, () => (outInside ? signOut(db) : signIn(db)));
          await (outInside ? signIn(through) : signOut(through));
          // Past the last moment: the other call never ran.
          if (asked() <= at) break;
          expect({ outInside, at, ...answers }).toEqual({ outInside, at, in: expect.any(Number), out: 204 });
          expect([200, 401]).toContain(answers.in);
          expect({ outInside, at, status: (await a.send('GET', '/v1/entries')).status }).toEqual({ outInside, at, status: 401 });
          expect(await b.held()).toEqual({ 'food:1': food('1') });
        }
        expect(at).toBeGreaterThan(1);
      }
    },
  );
});
