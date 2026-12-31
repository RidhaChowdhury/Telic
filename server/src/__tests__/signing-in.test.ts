import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';
import { endToken, signIn } from '../people';
import { hashOf } from '../tokens';

import { appleKeys, interrupted, newPhone, NINE, phoneWith, signedInPhone, TEN } from './phones';

/** Two calls of one phone at the same moment. Only a token that has ended may be answered 401, and only then. */
let db: TestD1;
const realFetch = globalThis.fetch;
beforeEach(() => {
  db = emptyD1();
  globalThis.fetch = appleKeys as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const subs = () => db.rows('SELECT apple_sub AS sub FROM people WHERE apple_sub IS NOT NULL ORDER BY sub').map((p) => p.sub);
const subOf = (account: unknown) => db.rows('SELECT apple_sub AS sub FROM people WHERE id = ?', account)[0]?.sub;

/** Runs `first` once for each moment at which `other` can come between its own calls, in a new database each time. */
async function atEveryMoment(
  start: () => Promise<{ token: string }>,
  first: (on: TestD1, token: string) => Promise<unknown>,
  other: (on: TestD1, token: string) => Promise<unknown>,
  check: (token: string, at: number) => Promise<void>,
) {
  let at = 0;
  for (; ; at += 1) {
    db = emptyD1();
    const { token } = await start();
    const { through, asked } = interrupted(db, at, () => other(db, token));
    await first(through, token);
    // Past the last moment: the other call never ran.
    if (asked() <= at) break;
    await check(token, at);
  }
  expect(at).toBeGreaterThan(3);
}

const starts: [string, () => Promise<{ token: string }>][] = [
  ['that nobody has signed in on', () => newPhone(db)],
  ['that somebody has signed in on', () => signedInPhone(db)],
];

describe.each(starts)('two sign-ins of one phone %s', (_, start) => {
  it.each([
    ['the same Apple ID, which is new', 'sub-x', 'sub-x', false],
    ['the same Apple ID, which has another phone', 'sub-x', 'sub-x', true],
    ['two Apple IDs that are new', 'sub-x', 'sub-y', false],
    ['two Apple IDs that have another phone', 'sub-x', 'sub-y', true],
  ])('with %s: both are answered with who had the phone, at every moment', async (_name, one, two, known) => {
    const answers: Record<string, Awaited<ReturnType<ReturnType<typeof phoneWith>['signIn']>>> = {};
    const as = (name: string, sub: string) => async (on: TestD1, token: string) =>
      void (answers[name] = await phoneWith(on, token).signIn(sub));
    await atEveryMoment(
      async () => {
        const phone = await start();
        if (known) for (const sub of new Set([one, two])) await signedInPhone(db, sub);
        return phone;
      },
      as('outer', one),
      as('inner', two),
      async (token, at) => {
        expect({ at, outer: answers.outer?.status, inner: answers.inner?.status }).toEqual({ at, outer: 200, inner: 200 });
        expect([subOf(answers.outer!.body.account), subOf(answers.inner!.body.account)]).toEqual([one, two]);
        const phone = phoneWith(db, token);
        expect((await phone.send('GET', '/v1/entries')).status).toBe(200);
        // The outer one ended last, so the phone is its person's.
        const owner = db.rows('SELECT person_id, account_id FROM devices WHERE token_hash = ?', await hashOf(token));
        expect(owner).toEqual([{ person_id: answers.outer!.body.account, account_id: answers.outer!.body.account }]);
        expect(new Set(subs()).size).toBe(subs().length);
        expect(db.rows('PRAGMA foreign_key_check')).toEqual([]);
      },
    );
  });
});

it('five sign-ins sent together are all answered, and the token works', async () => {
  const phone = await signedInPhone(db);
  const answers = await Promise.all(['sub-b', 'sub-c', 'sub-b', 'sub-d', 'sub-a'].map((sub) => phone.signIn(sub)));
  expect(answers.map((a) => a.status)).toEqual([200, 200, 200, 200, 200]);
  expect((await phone.send('GET', '/v1/entries')).status).toBe(200);
  expect(subs()).toEqual(['sub-a', 'sub-b', 'sub-c', 'sub-d']);
});

describe('a sign-in of a phone that was signed out', () => {
  it.each(starts)('writes nothing when it is refused, at every moment, on a phone %s', async (_, start) => {
    let status = 0;
    await atEveryMoment(
      start,
      async (on, token) => (status = (await phoneWith(on, token).signIn('sub-x', 'Sam')).status),
      async (on, token) => endToken(on as never, await hashOf(token)),
      async (token, at) => {
        const written = [...db.tablesHolding('sub-x'), ...db.tablesHolding('Sam')];
        if (status === 401) expect({ at, written }).toEqual({ at, written: [] });
        else expect({ at, status }).toEqual({ at, status: 200 });
        expect((await phoneWith(db, token).send('GET', '/v1/me')).status).toBe(401);
      },
    );
  });

  it('gives nothing of a nameless phone to the account that it did not get into', async () => {
    let status = 0;
    const yeses = () => db.rows('SELECT p.apple_sub AS sub, c.kind FROM consents c JOIN people p ON p.id = c.person_id');
    await atEveryMoment(
      async () => {
        await signedInPhone(db, 'sub-x');
        const phone = await newPhone(db);
        await phone.answer('food', true, NINE);
        return phone;
      },
      async (on, token) => (status = (await phoneWith(on, token).signIn('sub-x')).status),
      async (on, token) => endToken(on as never, await hashOf(token)),
      async (_, at) =>
        expect({ at, yeses: yeses() }).toEqual({ at, yeses: [{ sub: status === 401 ? null : 'sub-x', kind: 'food' }] }),
    );
  });

  it('stops at once when the token had ended before', async () => {
    const phone = await signedInPhone(db);
    const token = await hashOf(phone.token);
    await endToken(db as never, token);
    const rows = () => ['people', 'accounts', 'devices'].map((t) => db.rows(`SELECT * FROM ${t}`));
    const before = rows();
    let written = 0;
    const watched = { prepare: db.prepare.bind(db), batch: async () => void (written += 1) };
    expect(await signIn(watched as never, token, { sub: 'sub-x', name: 'Sam' }, TEN)).toBeNull();
    expect({ written, rows: rows() }).toEqual({ written: 0, rows: before });
  });
});

it('two calls at once from a phone the old server moved put it right once, and take it from nobody', async () => {
  await atEveryMoment(
    async () => {
      const phone = await signedInPhone(db);
      const second = (await (await newPhone(db)).signIn('sub-b')).body.account;
      db.rows('UPDATE devices SET account_id = ? WHERE token_hash = ?', second, await hashOf(phone.token));
      return phone;
    },
    (on, token) => phoneWith(on, token).send('GET', '/v1/me'),
    (on, token) => phoneWith(on, token).signIn('sub-c'),
    async (token) => {
      const [owner] = db.rows('SELECT person_id, account_id FROM devices WHERE token_hash = ?', await hashOf(token));
      expect([subOf(owner?.person_id), subOf(owner?.account_id)]).toEqual(['sub-c', 'sub-c']);
      expect(db.rows("SELECT count(*) AS n FROM devices WHERE id LIKE '%:left:%'")).toEqual([{ n: 1 }]);
    },
  );
});
