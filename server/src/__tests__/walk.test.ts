import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ENDPOINTS } from '../../../src/contracts/api/endpoints';
import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';
import { WALK_PATH } from '../walk';

import { appleKeys, call, ELEVEN, food, newPhone, NINE, signedInPhone, TEN } from './phones';

/** The sign-in for walks: on the test server only, for the calling phone only, as nobody who exists. */
let db: TestD1;
const realFetch = globalThis.fetch;
beforeEach(() => {
  db = emptyD1();
  globalThis.fetch = appleKeys as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** wrangler.toml as it stands: each [part], and the text values in it. */
function settings(): Record<string, Record<string, string>> {
  const parts: Record<string, Record<string, string>> = { '': {} };
  let at = '';
  for (const line of readFileSync(join(__dirname, '../../wrangler.toml'), 'utf8').split('\n')) {
    const part = /^\s*\[+([^\]]+)\]+\s*(#.*)?$/.exec(line);
    if (part) parts[(at = part[1]!.trim())] ??= {};
    const value = /^\s*([\w-]+)\s*=\s*"([^"]*)"\s*(#.*)?$/.exec(line);
    if (value) parts[at]![value[1]!] = value[2]!;
  }
  return parts;
}
const LIVE = settings().vars!;
const TEST = settings()['env.staging.vars']!;

type Phone = { token: string };
const walk = (
  phone: Phone | null,
  vars: Readonly<Record<string, string>> = TEST,
  body?: unknown,
  path = WALK_PATH,
  method = 'POST',
) => call(db, method, path, body, phone ? { Authorization: `Bearer ${phone.token}` } : {}, vars);
/** Without the number each answer gets. */
const said = async (answer: ReturnType<typeof walk>) => {
  const { status, body } = await answer;
  return { status, body: { ...body, requestId: null } };
};
const everything = () =>
  db
    .rows("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .map(({ name }) => [name, db.rows(`SELECT * FROM "${String(name)}"`)]);

describe('on the live server', () => {
  it('is not switched on by anything in wrangler.toml', () => {
    // The file was read: both servers check the same app.
    expect([LIVE.APPLE_AUDIENCE, TEST.APPLE_AUDIENCE]).toEqual(['com.telic.ios', 'com.telic.ios']);
    const inFile = readFileSync(join(__dirname, '../../wrangler.toml'), 'utf8').replace(/#.*/g, '');
    for (const name of ['ENVIRONMENT', 'WALK_SIGN_IN']) {
      expect(inFile.match(new RegExp(name, 'g'))).toHaveLength(1);
      expect(Object.keys(LIVE)).not.toContain(name);
    }
    expect(TEST).toMatchObject({ ENVIRONMENT: 'staging', WALK_SIGN_IN: '1' });
  });

  it.each<[string, Record<string, string>]>([
    ['the live settings', LIVE],
    ['no settings', {}],
    ['only the name of the environment', { ENVIRONMENT: 'staging' }],
    ['only the switch', { WALK_SIGN_IN: '1' }],
    ['the switch and another environment', { ENVIRONMENT: 'live', WALK_SIGN_IN: '1' }],
    ['the switch off', { ENVIRONMENT: 'staging', WALK_SIGN_IN: '0' }],
  ])('does not exist with %s: the answer is the one for an unknown path, and nothing changes', async (_, vars) => {
    const [named, nameless] = [await signedInPhone(db), await newPhone(db)];
    const before = everything();
    for (const phone of [named, nameless, null]) {
      const answer = await said(walk(phone, vars));
      expect(answer).toEqual(await said(walk(phone, vars, undefined, '/walk/nothing')));
      expect(answer).toMatchObject({ status: 404, body: { error: 'not_found' } });
    }
    expect(everything()).toEqual(before);
  });

  it('is not in the contract, so the app does not know it', () => {
    expect(Object.keys(ENDPOINTS).filter((key) => key.includes('walk'))).toEqual([]);
  });
});

describe('on the test server', () => {
  it('makes the calling phone somebody new, who can back up', async () => {
    const [a, b] = [await newPhone(db), await newPhone(db)];
    const [first, second] = [await walk(a), await walk(b)];
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(first.body.account).not.toBe(second.body.account);
    await a.answer('food', true, NINE);
    expect((await a.push({ 'food:1': food('1') })).body.accepted).toEqual(['food:1']);
    expect(await a.held()).toEqual({ 'food:1': food('1') });
    expect(await b.held()).toEqual({});
  });

  it('keeps a no that the phone had given', async () => {
    const a = await newPhone(db);
    await a.answer('food', false, TEN);
    await walk(a);
    expect((await a.push({ 'food:1': food('1') })).body.invalid).toMatchObject([{ reason: 'no_consent' }]);
    await a.answer('food', true, ELEVEN);
    expect((await a.push({ 'food:1': food('1') })).body.accepted).toEqual(['food:1']);
  });

  it('answers the same when it is sent twice, also at the same moment, and mixes nobody', async () => {
    const [a, b] = [await newPhone(db), await newPhone(db)];
    const first = await walk(a);
    expect(await walk(a)).toEqual(first);
    expect((await Promise.all([walk(b), walk(b)])).map((r) => r.status)).toEqual([200, 200]);
    expect((await walk(b)).body.account).not.toBe(first.body.account);
    expect(await walk(a)).toEqual(first);
  });

  it('needs the token of a phone, and exists for one method only', async () => {
    const a = await newPhone(db);
    expect((await walk(null)).status).toBe(401);
    expect((await walk({ token: 'f'.repeat(64) })).status).toBe(401);
    for (const method of ['GET', 'PUT', 'DELETE']) expect((await walk(a, TEST, undefined, WALK_PATH, method)).status).toBe(404);
  });

  it('never signs in as somebody who exists, whatever is asked, and changes nobody else', async () => {
    const real = await signedInPhone(db, 'sub-a');
    await real.answer('food', true, NINE);
    await real.push({ 'food:1': food('1', 'Private soup') });
    const other = await newPhone(db);
    const { account } = (await real.signIn('sub-a')).body;
    const theirs = () => [
      db.rows('SELECT * FROM people WHERE id = ?', account!),
      db.rows('SELECT * FROM accounts WHERE id = ?', account!),
      db.rows('SELECT * FROM devices WHERE person_id = ?', account!),
      db.rows('SELECT * FROM records WHERE person_id = ?', account!),
      db.rows('SELECT * FROM consents WHERE person_id = ?', account!),
    ];
    const before = theirs();
    const asked = {
      sub: 'sub-a',
      apple_sub: 'sub-a',
      account,
      person: account,
      email: 'a@example.com',
      name: 'Somebody',
      token: real.token,
    };
    const { status, body } = await walk(other, TEST, asked, `${WALK_PATH}?sub=sub-a&person=${account}`);
    expect(status).toBe(200);
    expect(Object.keys(body)).toEqual(['account']);
    expect(body.account).not.toBe(account);
    expect(await other.held()).toEqual({});
    expect(theirs()).toEqual(before);
    for (const text of ['a@example.com', 'Somebody']) expect(db.tablesHolding(text)).toEqual([]);
  });

  it('refuses a phone on which somebody has signed in, and leaves it as it was', async () => {
    const real = await signedInPhone(db, 'sub-a');
    const before = everything();
    expect((await walk(real)).status).toBe(400);
    expect(everything()).toEqual(before);
  });
});
