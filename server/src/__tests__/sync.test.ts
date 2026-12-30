import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';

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

  it('also a set that comes later from a phone that was offline, and the phone is told', async () => {
    const [a, b] = [await training(), await training()];
    await sync(a, edit('session:w', session('w'), NINE));
    await sync(a, edit('session:w', null, ELEVEN, 1));
    const { body } = await sync(b, edit('set:w.row.1', set('w.row.1', 66.6), TEN));
    expect(body).toMatchObject({ accepted: [], stale: [{ id: 'set:w.row.1', deleted: true }] });
    expect(db.tablesHolding('66.6')).toEqual([]);
  });

  it('comes back with an edit made after that', async () => {
    const a = await training();
    await sync(a, edit('session:w', session('w'), NINE));
    await sync(a, edit('session:w', null, TEN, 1));
    const { body } = await sync(a, edit('set:w.row.0', set('w.row.0', 50), ELEVEN), edit('session:w', session('w'), ELEVEN, 2));
    expect(body.accepted).toEqual(['set:w.row.0', 'session:w']);
  });

  it('is not removed again by the same removal, sent twice because the answer got lost', async () => {
    const a = await training();
    await sync(a, edit('session:w', session('w'), NINE));
    await sync(a, edit('session:w', null, TEN, 1));
    await sync(a, edit('set:w.row.0', set('w.row.0', 50), ELEVEN));
    expect((await sync(a, edit('session:w', null, TEN, 1))).body.accepted).toEqual(['session:w']);
    expect(await a.send('GET', '/v1/entries?since=0')).toMatchObject({ body: { entries: [{ id: 'set:w.row.0' }] } });
  });

  it('takes sets with it that came before the workout did', async () => {
    const a = await training();
    await sync(a, edit('set:w.row.0', set('w.row.0', 66.6), NINE));
    await sync(a, edit('session:w', null, TEN));
    expect(db.tablesHolding('66.6')).toEqual([]);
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
