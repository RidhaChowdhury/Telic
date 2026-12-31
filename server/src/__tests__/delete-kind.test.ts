import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';

import { appleKeys, food, newPhone, NINE, routine, signedInPhone, workout } from './phones';

/** DELETE /v1/entries?kind=. "Delete some of it" in Settings. */
let db: TestD1;
const realFetch = globalThis.fetch;
beforeEach(() => {
  db = emptyD1();
  globalThis.fetch = appleKeys as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const lift = (text: string) => ({
  key: 'row',
  name: text,
  sets: [{ weightKg: 60, reps: 8, done: true }],
});
async function withALog(sub = 'sub-a') {
  const phone = await signedInPhone(db, sub);
  for (const kind of ['food', 'training'] as const) await phone.answer(kind, true, NINE);
  await phone.push({ 'food:1': food('1', 'Private soup'), 'food:2': food('2'), 'routine:1': routine('1') });
  return phone;
}
const clear = (phone: { send: (m: string, p: string) => Promise<{ status: number; body: object }> }, kind: string) =>
  phone.send('DELETE', `/v1/entries?kind=${kind}`);

it('removes every record of that kind, for this person only, and nothing else', async () => {
  const [a, other] = [await withALog(), await withALog('sub-b')];
  expect(await clear(a, 'food')).toEqual({ status: 204, body: {} });
  expect(await a.held()).toEqual({ 'routine:1': routine('1') });
  expect(Object.keys(await other.held()).sort()).toEqual(['food:1', 'food:2', 'routine:1']);
});

it('tells the other phones, page by page, and an older copy cannot bring it back', async () => {
  const a = await withALog();
  const b = await signedInPhone(db);
  const cursor = (await b.send('GET', '/v1/entries?since=0')).body.cursor;
  await clear(a, 'food');
  const first = (await b.send('GET', `/v1/entries?since=${cursor}&limit=1`)).body;
  const second = (await b.send('GET', `/v1/entries?since=${first.cursor}&limit=1`)).body;
  expect([first.deleted, second.deleted, second.more]).toEqual([['food:1'], ['food:2'], false]);
  const old = { id: 'food:1', deleted: false, editedAt: NINE, baseVersion: 1, body: food('1', 'Private soup') };
  expect((await b.send('POST', '/v1/entries', { changes: [old] })).body.stale).toMatchObject([{ id: 'food:1', deleted: true }]);
  // What is logged from now on is new.
  await b.push({ 'food:3': food('3') });
  expect(Object.keys(await a.held()).sort()).toEqual(['food:3', 'routine:1']);
});

it('gives what is logged next a number that the other phones have not passed yet', async () => {
  const a = await withALog();
  const b = await signedInPhone(db);
  await clear(a, 'food');
  const { cursor } = (await b.send('GET', '/v1/entries?since=0')).body;
  await a.push({ 'food:3': food('3') });
  expect((await b.send('GET', `/v1/entries?since=${cursor}`)).body.entries).toMatchObject([{ id: 'food:3' }]);
});

it('an edit made after the last backup but before the clear cannot bring a record back, and one made after it can', async () => {
  const a = await withALog();
  const b = await signedInPhone(db);
  const edited = async (editedAt: string) => {
    const change = { id: 'food:1', deleted: false, editedAt, baseVersion: 1, body: food('1', 'Changed on b') };
    return (await b.send('POST', '/v1/entries', { changes: [change] })).body;
  };
  // As if it was all sent an hour ago, and b was changed half an hour ago, without a signal.
  const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
  db.rows('UPDATE records SET edited_at = ?', minutesAgo(60));
  await clear(a, 'food');
  expect((await edited(minutesAgo(30))).stale).toMatchObject([{ id: 'food:1', deleted: true }]);
  expect(await a.held()).toEqual({ 'routine:1': routine('1') });
  expect((await edited(new Date().toISOString())).accepted).toEqual(['food:1']);
});

it('leaves no text behind, also not in the old table or inside a change to the plan', async () => {
  const a = await withALog();
  db.rows(
    "INSERT INTO entries (device_id, id, kind, body, updated_at) SELECT id, 'food:9', 'food', '{\"name\":\"Private soup\"}', ? FROM devices",
    NINE,
  );
  const inside = (kind: 'food' | 'routine' | null) =>
    kind ? [{ kind, id: '1', body: { name: kind === 'food' ? 'Private soup' : 'Legs' } }] : [];
  for (const [id, before, after] of [
    ['added', null, 'food'],
    ['removed', 'food', null],
    ['without', 'routine', 'routine'],
  ] as const)
    db.rows(
      `INSERT INTO records (person_id, id, kind, version, edited_at, seq, body, received_at)
       SELECT id, ?1, 'change', 1, ?2, 1, ?3, ?2 FROM people`,
      `change:${id}`,
      NINE,
      JSON.stringify({ before: inside(before), after: inside(after) }),
    );
  await clear(a, 'food');
  expect(db.tablesHolding('Private soup')).toEqual([]);
  expect(db.rows("SELECT id FROM records WHERE kind = 'change' AND body IS NOT NULL")).toEqual([{ id: 'change:without' }]);
});

it('takes the sets of the workouts with them', async () => {
  const a = await withALog();
  await a.push({ 'session:w': workout('w', [lift('Row')]) });
  expect(db.rows("SELECT count(*) AS n FROM records WHERE kind = 'set' AND deleted = 0")).toEqual([{ n: 1 }]);
  await clear(a, 'session');
  expect(db.rows("SELECT DISTINCT deleted, body FROM records WHERE kind IN ('session', 'set')")).toEqual([
    { deleted: 1, body: null },
  ]);
});

it('works without a yes, and the second time finds nothing', async () => {
  const a = await withALog();
  db.rows('DELETE FROM consents');
  await clear(a, 'food');
  const rows = db.rows('SELECT * FROM records ORDER BY id');
  expect((await clear(a, 'food')).status).toBe(204);
  expect(db.rows('SELECT * FROM records ORDER BY id')).toEqual(rows);
});

it('refuses a kind it does not know, no kind, and a phone nobody signed in on', async () => {
  const a = await withALog();
  for (const path of ['?kind=constructor', '?kind=foo', '?kind=', ''])
    expect(await a.send('DELETE', `/v1/entries${path}`)).toMatchObject({
      status: 400,
      body: { error: 'bad_request', field: 'kind' },
    });
  expect((await clear(await newPhone(db), 'food')).status).toBe(401);
  expect(Object.keys(await a.held())).toHaveLength(3);
});
