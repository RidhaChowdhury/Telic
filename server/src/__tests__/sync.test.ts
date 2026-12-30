import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';
import { signIn } from '../people';

import { appleKeys, ELEVEN, food, newPhone, NINE, signedInPhone, TEN, workout } from './phones';

/** What two phones, a slow network and a removal do to the backup. Which edit wins is in src/contracts/sync.ts. */
let db: TestD1;
const realFetch = globalThis.fetch;
beforeEach(() => {
  db = emptyD1();
  globalThis.fetch = appleKeys as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

type Phone = Awaited<ReturnType<typeof newPhone>>;
const session = (id: string) => ({ ...workout(id), exercises: [{ key: 'row', name: 'Row' }] });
const set = (id: string, weightKg: number, sessionId = 'w') => ({
  id,
  sessionId,
  exerciseKey: 'row',
  order: 0,
  weightKg,
  reps: 5,
  done: true,
});
const edit = (id: string, body: unknown, editedAt: string, baseVersion = 0) => ({
  id,
  deleted: body === null,
  body,
  editedAt,
  baseVersion,
});
const sync = (phone: Phone, ...changes: unknown[]) => phone.send('POST', '/v1/entries', { changes });
const training = async (sub = 'sub-a') => {
  const phone = await signedInPhone(db, sub);
  await phone.answer('training', true, NINE);
  await phone.answer('food', true, NINE);
  return phone;
};
const seqs = () => db.rows('SELECT seq FROM records ORDER BY seq').map((r) => Number(r.seq));

describe('a workout that is removed', () => {
  it('takes its sets with it, though the phone named none, and only its own', async () => {
    const [a, other] = [await training(), await training('sub-b')];
    for (const p of [a, other])
      await sync(p, edit('session:w', session('w'), NINE), edit('set:w.row.0', set('w.row.0', 66.6), ELEVEN));
    await sync(a, edit('session:v', session('v'), NINE), edit('set:v.row.0', set('v.row.0', 44.4, 'v'), NINE));
    await sync(a, edit('session:w', null, TEN, 1));
    const { body } = await a.send('GET', '/v1/entries?since=0');
    expect([body.deleted?.sort(), body.entries?.map((e) => e.id)]).toEqual([
      ['session:w', 'set:w.row.0'],
      ['session:v', 'set:v.row.0'],
    ]);
    // What is left of it is the other person's.
    expect(db.rows("SELECT count(*) AS n FROM records WHERE body LIKE '%66.6%'")).toEqual([{ n: 1 }]);
  });

  /** Edited before or after the removal, sent before or after it: a removed workout keeps no set. */
  it.each([
    ['set first', NINE],
    ['set first', ELEVEN],
    ['removal first', NINE],
    ['removal first', ELEVEN],
  ])('%s, with a set of a phone that was offline, edited at %s: no weight is left, and the phone is told', async (order, at) => {
    const [a, b] = [await training(), await training()];
    await sync(a, edit('session:w', session('w'), NINE), edit('set:w.row.0', set('w.row.0', 50), NINE));
    const late = () => sync(b, edit('set:w.row.0', set('w.row.0', 66.6), at, 1), edit('set:w.row.1', set('w.row.1', 66.6), at));
    const remove = () => sync(a, edit('session:w', null, TEN, 1));
    const told = order === 'set first' ? [await late(), await remove()][0]! : [await remove(), await late()][1]!;
    if (order === 'removal first')
      expect(told.body).toMatchObject({
        accepted: [],
        stale: [
          { id: 'set:w.row.0', deleted: true },
          { id: 'set:w.row.1', deleted: true },
        ],
      });
    expect(db.rows('SELECT id, body FROM records ORDER BY id')).toEqual([
      { id: 'session:w', body: null },
      { id: 'set:w.row.0', body: null },
      { id: 'set:w.row.1', body: null },
    ]);
  });

  it('holds for a workout the server never had, and when the same removal is sent twice', async () => {
    const a = await training();
    const removal = edit('session:w', null, TEN);
    for (let i = 0; i < 2; i++) {
      expect((await sync(a, edit('set:w.row.0', set('w.row.0', 66.6), ELEVEN), removal)).body.accepted).toEqual(['session:w']);
      expect(db.tablesHolding('66.6')).toEqual([]);
    }
  });

  it('is not removed again by the same removal, once it is back', async () => {
    const a = await training();
    await sync(a, edit('session:w', session('w'), NINE));
    await sync(a, edit('session:w', null, TEN, 1));
    // From a phone that knows of the removal, with a clock that is behind.
    await sync(
      a,
      edit('session:w', session('w'), '2026-12-29T09:59:00.000Z', 2),
      edit('set:w.row.0', set('w.row.0', 50), ELEVEN),
    );
    const before = db.rows('SELECT * FROM records ORDER BY id');
    expect((await sync(a, edit('session:w', null, TEN, 1))).body.accepted).toEqual(['session:w']);
    expect(db.rows('SELECT * FROM records ORDER BY id')).toEqual(before);
    expect(JSON.stringify(await a.held())).toContain('"weightKg":50');
  });

  it('comes back with a later edit of the workout, with the sets that come along, whichever is first in the list', async () => {
    for (const sessionFirst of [true, false]) {
      const a = await training(`sub-${sessionFirst}`);
      const [w, s] = [edit('session:w', session('w'), ELEVEN, 2), edit('set:w.row.0', set('w.row.0', 50), ELEVEN, 1)];
      await sync(a, edit('session:w', session('w'), NINE), edit('set:w.row.0', set('w.row.0', 50), ELEVEN));
      await sync(a, edit('session:w', null, TEN, 1));
      expect((await sync(a, ...(sessionFirst ? [w, s] : [s, w]))).body.accepted?.sort()).toEqual(['session:w', 'set:w.row.0']);
      expect(Object.keys(await a.held())).toEqual(['session:w']);
      expect(JSON.stringify(await a.held())).toContain('"weightKg":50');
    }
  });

  it('takes sets with it that came before the workout did', async () => {
    const a = await training();
    await sync(a, edit('set:w.row.0', set('w.row.0', 66.6), NINE));
    await sync(a, edit('session:w', null, TEN));
    expect(db.tablesHolding('66.6')).toEqual([]);
  });
});

/** DATA-009, SET-017: what a phone knows from before the no must not pass for the newest. */
describe('after a no and a yes', () => {
  const setting = (value: string) => ({ key: 'units.weight', value });
  const forgotten = async (id: string, body: unknown) => {
    const [a, b] = [await training(), await training()];
    await sync(a, edit(id, body, NINE));
    for (const kind of ['food', 'training'] as const) {
      await a.answer(kind, false, '2026-12-29T09:10:00.000Z');
      await a.answer(kind, true, '2026-12-29T09:20:00.000Z');
    }
    expect(db.rows('SELECT * FROM records')).toEqual([]);
    return { a, b };
  };

  it.each<[string, string, unknown, unknown]>([
    ['a meal', 'food:1', food('1', 'Newer'), food('1', 'Older')],
    ['a setting', 'setting:units.weight', setting('kg'), setting('lb')],
  ])('the newer edit of %s stays, and the phone with the older edit or removal is told', async (_, id, newer, older) => {
    for (const late of [older, null]) {
      db = emptyD1();
      const { a, b } = await forgotten(id, older);
      expect((await sync(a, edit(id, newer, ELEVEN, 1))).body).toMatchObject({ accepted: [id], versions: { [id]: 2 } });
      const { body } = await sync(b, edit(id, late, TEN, 1));
      expect(body).toMatchObject({ accepted: [], stale: [{ id, version: 2, editedAt: ELEVEN, deleted: false, body: newer }] });
      expect(await a.held()).toEqual({ [id]: newer });
    }
  });

  it('the newer edit also wins when the older one comes first', async () => {
    const { a, b } = await forgotten('food:1', food('1'));
    await sync(b, edit('food:1', food('1', 'Older'), TEN, 1));
    expect((await sync(a, edit('food:1', food('1', 'Newer'), ELEVEN, 1))).body.accepted).toEqual(['food:1']);
    expect(await b.held()).toEqual({ 'food:1': food('1', 'Newer') });
  });

  it('a removal is remembered, so an older copy does not come back, but only while there is a yes', async () => {
    const { a, b } = await forgotten('food:1', food('1'));
    expect((await sync(a, edit('food:1', null, ELEVEN, 1))).body.accepted).toEqual(['food:1']);
    expect((await sync(b, edit('food:1', food('1'), TEN, 1))).body).toMatchObject({ stale: [{ id: 'food:1', deleted: true }] });
    expect(await a.held()).toEqual({});
    await a.answer('food', false, ELEVEN);
    expect((await sync(a, edit('food:2', null, ELEVEN, 1))).body.accepted).toEqual(['food:2']);
    expect(db.rows('SELECT id FROM records')).toEqual([{ id: 'food:1' }]);
  });

  describe('what was deleted before the no', () => {
    const secret = food('1', 'Private soup');
    const again = async (phone: Phone, minute: number) => {
      await phone.answer('food', false, `2026-12-29T09:${minute}:00.000Z`);
      await phone.answer('food', true, `2026-12-29T09:${minute + 1}:00.000Z`);
    };
    const row = (id: string) => db.rows('SELECT version, body, deleted, edited_at FROM records WHERE id = ?', id)[0];

    it('stays deleted, though the other phone still has its copy', async () => {
      const [a, b] = [await training(), await training()];
      await sync(a, edit('food:1', secret, NINE), edit('food:2', food('2', 'Private stew'), NINE));
      await sync(a, edit('food:1', null, '2026-12-29T09:05:00.000Z', 1));
      await a.answer('food', false, '2026-12-29T09:10:00.000Z');
      // Only the empty row is left, and no route says more than its id.
      expect([db.tablesHolding('Private'), db.tablesHolding('food:2')]).toEqual([[], []]);
      expect(db.rows('SELECT id, kind, body, deleted, edited_at FROM records')).toEqual([
        { id: 'food:1', kind: 'food', body: null, deleted: 1, edited_at: '2026-12-29T09:05:00.000Z' },
      ]);
      expect((await b.send('GET', '/v1/entries')).body).toEqual({ entries: [], deleted: ['food:1'] });
      expect((await b.send('GET', '/v1/entries?since=0')).body).toMatchObject({ entries: [], deleted: ['food:1'] });
      await a.answer('food', true, '2026-12-29T09:20:00.000Z');
      expect((await sync(b, edit('food:1', secret, NINE, 1))).body).toMatchObject({
        accepted: [],
        stale: [{ id: 'food:1', deleted: true, body: null }],
      });
      expect(await a.held()).toEqual({});
    });

    it('can be put back by a later edit, and starts above everything that went, so the next no counts as one', async () => {
      const [a, b] = [await training(), await training()];
      await sync(a, edit('food:1', secret, NINE), edit('food:2', food('2'), NINE));
      await sync(a, edit('food:1', null, '2026-12-29T09:00:30.000Z', 1));
      for (let i = 1; i < 5; i++) await sync(a, edit('food:2', food('2', `Soup ${i}`), `2026-12-29T09:0${i}:00.000Z`, i));
      await again(b, 10);
      expect(row('food:1')).toMatchObject({ version: 2 });
      expect((await sync(b, edit('food:1', secret, TEN, 2))).body.versions).toEqual({ 'food:1': 6 });
      await again(a, 30);
      expect(db.rows('SELECT version FROM version_floors')).toEqual([{ version: 6 }]);
      expect(row('food:1')).toBeUndefined();
    });

    it('goes with the person', async () => {
      const a = await training();
      await sync(a, edit('food:1', secret, NINE));
      await sync(a, edit('food:1', null, '2026-12-29T09:00:30.000Z', 1));
      await again(a, 10);
      db.rows('PRAGMA foreign_keys = ON');
      db.rows('UPDATE devices SET person_id = NULL, account_id = NULL');
      db.rows('DELETE FROM people');
      expect(db.tablesHolding('food:1')).toEqual([]);
    });
  });

  /** What the app of today sends: no version, so only the floor says that there was something. */
  it.each([
    ['food:1', food('1')],
    ['session:w', workout('w')],
  ])('also from a phone that says no version, a removed %s does not come back', async (id, body) => {
    const { a, b } = await forgotten(id, body);
    expect((await a.push({ [id]: null })).body.accepted).toEqual([id]);
    // The phone asks for this list first, and sends what is not on it.
    expect((await b.send('GET', '/v1/entries')).body.deleted).toEqual([id]);
    expect((await sync(b, edit(id, body, NINE, 1))).body.accepted).toEqual([]);
    expect(await a.held()).toEqual({});
  });

  it('only a number for each kind is left of it, and a record that was never refused starts at 1', async () => {
    const { a } = await forgotten('food:secret-id', food('secret-id', 'Private soup'));
    expect([db.tablesHolding('secret-id'), db.tablesHolding('Private soup')]).toEqual([[], []]);
    expect(db.rows('SELECT kind, version FROM version_floors')).toEqual([{ kind: 'food', version: 1 }]);
    expect((await sync(a, edit('routine:1', { id: '1', name: 'Legs', exercises: [], order: 0 }, TEN))).body.versions).toEqual({
      'routine:1': 1,
    });
    const other = await training('sub-b');
    expect((await sync(other, edit('food:1', food('1'), TEN))).body.versions).toEqual({ 'food:1': 1 });
  });
});

describe('a change to the plan, which has whole records inside', () => {
  const change = (after: unknown[], before: unknown[] = []) => ({
    id: 'c',
    at: NINE,
    by: 'you',
    area: 'goal',
    tool: null,
    input: null,
    summary: 'A change',
    why: null,
    permission: 'ask',
    status: 'waiting',
    decidedAt: null,
    putBackAt: null,
    after,
    before,
  });
  const meal = { kind: 'food', id: '1', body: food('1', 'Private soup') };
  const send = async (phone: Phone, ...sides: Parameters<typeof change>) =>
    (await sync(phone, edit('change:c', change(...sides), TEN))).body;

  it('needs the yes of each of them, as it was and as it becomes', async () => {
    const a = await signedInPhone(db);
    await a.answer('training', true, NINE);
    const refused = (field: string) => ({ accepted: [], invalid: [{ id: 'change:c', reason: 'no_consent', field }] });
    expect(await send(a, [meal])).toMatchObject(refused('after.0.kind'));
    expect(await send(a, [], [{ kind: 'week', id: 'week', body: null }, meal])).toMatchObject(refused('before.1.kind'));
    expect(db.tablesHolding('Private soup')).toEqual([]);
    await a.answer('food', true, NINE);
    expect(await send(a, [meal])).toMatchObject({ accepted: ['change:c'], invalid: [] });
  });

  it.each<[string, unknown, string, string]>([
    ['a kind nobody knows', { kind: 'secret', id: '1', body: {} }, 'unknown_kind', 'after.0.kind'],
    ['a kind that waits for its release', { kind: 'medicine', id: '1', body: {} }, 'unknown_kind', 'after.0.kind'],
    ['another change', { kind: 'change', id: 'd', body: change([meal]) }, 'unknown_kind', 'after.0.kind'],
    ['a record in another shape', { ...meal, body: { ...meal.body, quantity: 'two' } }, 'bad_body', 'after.0.body.quantity'],
  ])('is refused with %s in it', async (_, record, reason, field) => {
    const a = await training();
    expect(await send(a, [record])).toMatchObject({ accepted: [], invalid: [{ reason, field }] });
    expect(seqs()).toEqual([]);
  });

  it('goes with a no to what is in it, on either side, and stays with a no to something else', async () => {
    const a = await training();
    for (const sides of [[[meal]], [[], [meal]]] as Parameters<typeof change>[]) {
      await a.answer('food', true, TEN);
      expect((await send(a, ...sides)).accepted).toEqual(['change:c']);
      await a.answer('body', false, TEN);
      expect(seqs()).toHaveLength(1);
      await a.answer('food', false, ELEVEN);
      expect(db.tablesHolding('Private soup')).toEqual([]);
      db.rows("DELETE FROM consents WHERE kind = 'food'");
    }
  });

  it('is not stored when that no comes between the reading and the writing', async () => {
    const [a, b] = [await training(), await training()];
    await Promise.all([send(a, [meal]), b.answer('food', false, TEN)]);
    expect(db.tablesHolding('Private soup')).toEqual([]);
  });
});

describe('two calls at once', () => {
  it('lose nothing, and every row gets a number of its own', async () => {
    const [a, b] = [await training(), await training()];
    const answers = await Promise.all(
      [a, b, a, b].map((p, i) =>
        sync(p, edit(`food:${i}`, food(`${i}`), TEN), edit('food:same', food('same', `Soup ${i}`), TEN)),
      ),
    );
    expect(answers.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(Object.keys(await a.held()).sort()).toEqual(['food:0', 'food:1', 'food:2', 'food:3', 'food:same']);
    expect(new Set(seqs()).size).toBe(5);
    expect(db.rows('SELECT seq FROM sync_clock')[0]?.seq).toBeGreaterThanOrEqual(Math.max(...seqs()));
  });

  it('keep nothing when a no comes between the reading and the writing', async () => {
    const [a, b] = [await training(), await training()];
    for (let i = 0; i < 5; i++) {
      await a.answer('food', true, `2026-12-29T09:0${i}:01.000Z`);
      await Promise.all([
        sync(a, edit('food:1', food('1', 'Private soup'), TEN)),
        b.answer('food', false, `2026-12-29T09:0${i}:02.000Z`),
      ]);
      expect(db.tablesHolding('Private soup')).toEqual([]);
    }
  });
});

it('a phone can go on from any page, and gets each record once', async () => {
  const a = await training();
  await sync(a, ...Array.from({ length: 7 }, (_, i) => edit(`food:${i}`, food(`${i}`), NINE)));
  const seen: string[] = [];
  let since = '0';
  for (let more = true; more;) {
    const { body } = await a.send('GET', `/v1/entries?since=${since}&limit=3`);
    seen.push(...(body.entries ?? []).map((e) => e.id));
    [since, more] = [body.cursor!, body.more!];
  }
  expect(seen).toEqual(Array.from({ length: 7 }, (_, i) => `food:${i}`));
  await sync(a, edit('food:2', null, TEN, 1));
  expect((await a.send('GET', `/v1/entries?since=${since}`)).body).toMatchObject({
    entries: [],
    deleted: ['food:2'],
    more: false,
  });
  expect((await a.send('GET', '/v1/entries?since=x')).body).toMatchObject({ error: 'bad_request', field: 'since' });
});

it('two Apple IDs on one phone at the same moment are two people', async () => {
  for (let i = 0; i < 20; i++) {
    db = emptyD1();
    const phone = await newPhone(db);
    const [x, y] = await Promise.all([phone.signIn('sub-x', 'Xen'), phone.signIn('sub-y', 'Yara')]);
    expect(x.body.account).not.toBe(y.body.account);
    expect(db.rows('SELECT apple_sub, name FROM people ORDER BY apple_sub')).toEqual([
      { apple_sub: 'sub-x', name: 'Xen' },
      { apple_sub: 'sub-y', name: 'Yara' },
    ]);
  }
});

describe('a phone with records of its own that joins a person', () => {
  /** As migration 0006 leaves a phone on which nobody had signed in. */
  const holds = (id: string, body: unknown, at: string, seq: number) =>
    db.rows(
      `INSERT INTO records (person_id, id, kind, version, edited_at, seq, body, deleted, received_at)
       SELECT id, ?1, substr(?1, 1, instr(?1, ':') - 1), 1, ?2, ?3, ?4, ?4 IS NULL, ?2 FROM people WHERE apple_sub IS NULL`,
      id,
      at,
      seq,
      body === null ? null : JSON.stringify(body),
    );

  it('brings them, the later edit wins, and the other phone hears of it', async () => {
    const a = await training();
    await sync(a, edit('food:1', food('1', 'Mine'), TEN), edit('food:2', food('2', 'Mine'), TEN));
    const { cursor } = (await a.send('GET', '/v1/entries?since=0')).body;
    const b = await newPhone(db);
    holds('food:1', food('1', 'Later'), ELEVEN, 1);
    holds('food:2', food('2', 'Earlier'), NINE, 2);
    holds('food:3', food('3', 'New'), NINE, 3);
    await b.signIn('sub-a');
    const next = (await a.send('GET', `/v1/entries?since=${cursor}`)).body;
    expect(next.entries?.map((e) => e.id).sort()).toEqual(['food:1', 'food:3']);
    expect(await b.held()).toEqual({ 'food:1': food('1', 'Later'), 'food:2': food('2', 'Mine'), 'food:3': food('3', 'New') });
    expect(db.rows('SELECT count(*) AS n FROM people')).toEqual([{ n: 1 }]);
  });

  /** The other sign-in comes between what the first one read and what it writes. */
  it.each([
    ['sub-known', 'sub-new'],
    ['sub-new', 'sub-known'],
  ])('keeps its log and its yes with whoever was named first: %s, with %s in between', async (late, first) => {
    await training('sub-known');
    const b = await newPhone(db);
    await b.answer('body', true, NINE);
    holds('food:1', food('1'), NINE, 1);
    const [phone] = db.rows(
      'SELECT d.id AS device, p.id AS person FROM devices d JOIN people p ON p.id = d.person_id WHERE p.apple_sub IS NULL',
    ) as { device: string; person: string }[];
    let between = true;
    const slow = {
      prepare: db.prepare.bind(db),
      batch: async (statements: Parameters<TestD1['batch']>[0]) => {
        if (between) {
          between = false;
          await signIn(db as never, phone!, { sub: first, name: null }, TEN);
        }
        return db.batch(statements);
      },
    };
    const caller = await signIn(slow as never, phone!, { sub: late, name: null }, TEN);
    const subOf = (from: string) => db.rows(`SELECT p.apple_sub AS sub FROM ${from} t JOIN people p ON p.id = t.person_id`);
    expect(subOf("(SELECT * FROM records WHERE id = 'food:1')")).toEqual([{ sub: first }]);
    expect(subOf("(SELECT * FROM consents WHERE kind = 'body')")).toEqual([{ sub: first }]);
    // The phone itself is with who signed in last.
    expect(db.rows('SELECT apple_sub AS sub FROM people WHERE id = ?', caller?.person ?? '')).toEqual([{ sub: late }]);
    expect(db.rows('SELECT apple_sub AS sub FROM people ORDER BY sub')).toEqual([{ sub: 'sub-known' }, { sub: 'sub-new' }]);
    expect(await b.held()).toEqual({});
    expect(db.rows('PRAGMA foreign_key_check')).toEqual([]);
  });

  it("gets no answer, and nobody else's log, when the tables disagree about an Apple ID", async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
    const a = await training();
    await sync(a, edit('food:1', food('1'), NINE));
    db.rows("UPDATE people SET apple_sub = 'sub-z' WHERE apple_sub = 'sub-a'");
    const b = await newPhone(db);
    const known = db.rows('SELECT id, person_id FROM devices ORDER BY id');
    expect((await b.signIn('sub-a')).status).toBe(500);
    expect((await b.send('GET', '/v1/entries')).status).toBe(401);
    expect(db.rows('SELECT id, person_id FROM devices ORDER BY id')).toEqual(known);
    errors.mockRestore();
  });

  it('empties the sets of a workout it had removed', async () => {
    const a = await training();
    await sync(a, edit('session:w', session('w'), NINE), edit('set:w.row.0', set('w.row.0', 66.6), NINE));
    const b = await newPhone(db);
    holds('session:w', null, TEN, 1);
    await b.signIn('sub-a');
    expect(db.tablesHolding('66.6')).toEqual([]);
    expect((await a.send('GET', '/v1/entries?since=0')).body.deleted?.sort()).toEqual(['session:w', 'set:w.row.0']);
    expect(new Set(seqs()).size).toBe(2);
  });
});
