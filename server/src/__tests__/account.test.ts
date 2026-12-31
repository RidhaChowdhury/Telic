import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';
import { pretendOutside, type Outside } from '../../../tests/acceptance/data/outside';
import { hashOf } from '../tokens';

import { call, food, NINE } from './phones';

/** What tests/acceptance/data/delete-account.test.ts leaves to the server: DELETE /v1/me with invented people. */
let db: TestD1;
let outside: Outside;
let robin: Phone;
let log: string[];
const ROBIN = '000101.robin';
const KIM = '000202.kim';
const LEE = '000303.lee';

interface Phone {
  readonly row: string;
  readonly token: string;
  readonly person: string;
  send(method: string, path: string, body?: unknown): ReturnType<typeof call>;
  deleteAccount(appleCode: string | null): ReturnType<typeof call>;
}

/** `sub`: who signs in on it with Apple. */
async function phoneOf(sub?: string, name: string | null = null): Promise<Phone> {
  const { token = '' } = (await call(db, 'POST', '/v1/devices')).body;
  const send = (method: string, path: string, body?: unknown) =>
    call(db, method, path, body, { Authorization: `Bearer ${token}`, 'X-Telic-App': '1.0.0 (1)' }, outside.settings);
  if (sub) await send('POST', '/v1/auth/apple', { identityToken: outside.identityToken(sub), name });
  const [phone] = db.rows('SELECT id, person_id FROM devices WHERE token_hash = ?', await hashOf(token));
  const [row, person] = [String(phone?.id), String(phone?.person_id)];
  outside.secrets.push(token, person);
  return { row, token, person, send, deleteAccount: (appleCode) => send('DELETE', '/v1/me', { appleCode }) };
}
const backUp = (phone: Phone, text: string) =>
  phone.send('POST', '/v1/entries', { changes: [{ id: 'food:1', deleted: false, body: food('1', text) }] });
const sayYes = (phone: Phone) =>
  phone.send('PUT', '/v1/consents', { consents: [{ kind: 'food', granted: true, at: NINE, wording: '2026-12-30' }] });
/** The old server signs a phone in as somebody. It writes only this. */
const passOn = (phone: Phone, to: Phone) => db.rows('UPDATE devices SET account_id = ? WHERE id = ?', to.person, phone.row);
const oldLog = (phone: Phone, text: string) =>
  db.rows(
    "INSERT INTO entries (device_id, id, kind, body, updated_at) VALUES (?, 'food:old', 'food', ?, ?)",
    phone.row,
    JSON.stringify({ name: text }),
    NINE,
  );

/** One row in every table that no route writes yet. */
function addCoachAndPlan(person: string) {
  db.rows(
    `INSERT INTO coach_turns (id, person_id, status, route, model, started_at, touched_at)
     VALUES ('turn', ?1, 'done', 'full', 'a-model', ?2, ?2)`,
    person,
    NINE,
  );
  db.rows("INSERT INTO coach_refusals (person_id, target, reason, last_at) VALUES (?, 'food', 'rule', ?)", person, NINE);
  db.rows("INSERT INTO usage (person_id, what, period, used) VALUES (?, 'coach', '2026-12-29', 3)", person);
  db.rows("INSERT INTO counted (person_id, id, at) VALUES (?, 'photo', ?)", person, NINE);
  db.rows("INSERT INTO version_floors (person_id, kind, version) VALUES (?, 'food', 1)", person);
  db.rows("INSERT INTO entitlements (person_id, plan, state, checked_at) VALUES (?, 'pro', 'active', ?)", person, NINE);
}

const tables = () =>
  db
    .rows("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .map((t) => String(t.name));
const everything = () => tables().map((name) => [name, db.rows(`SELECT * FROM "${name}"`)]);
const holding = (...texts: string[]) => [...new Set(texts.flatMap((text) => db.tablesHolding(text)))].sort();
const errors = () => log.map((line) => (JSON.parse(line) as { error: string }).error);

beforeEach(async () => {
  log = [];
  jest.spyOn(console, 'error').mockImplementation((line: string) => void log.push(line));
  outside = pretendOutside();
  db = emptyD1();
  robin = await phoneOf(ROBIN, 'Robin');
  await sayYes(robin);
  await backUp(robin, 'Private soup');
  oldLog(robin, 'Old soup');
  addCoachAndPlan(robin.person);
  outside.customers.add(robin.person);
});
afterEach(() => {
  outside.close();
  jest.restoreAllMocks();
  expect(outside.strangers).toEqual([]);
  expect(log.filter((line) => outside.secrets.some((s) => line.includes(s)))).toEqual([]);
});

describe('a key that is not there yet, or is wrong', () => {
  const p8 = () => outside.settings.APPLE_PRIVATE_KEY ?? '';
  it.each<[string, () => void, string]>([
    ['no key of Apple', () => delete outside.settings.APPLE_PRIVATE_KEY, 'Not set up: the key of Sign in with Apple'],
    ['no team', () => delete outside.settings.APPLE_TEAM_ID, 'Not set up: the key of Sign in with Apple'],
    [
      'half a key',
      () => (outside.settings.APPLE_PRIVATE_KEY = p8().slice(0, 90)),
      'Not set up: APPLE_PRIVATE_KEY is not the text of a .p8 file',
    ],
    ['the id of another key', () => (outside.settings.APPLE_KEY_ID = 'KEY0000002'), 'Not set up: Apple does not take our key'],
    ['no key of RevenueCat', () => delete outside.settings.REVENUECAT_SECRET_KEY, 'Not set up: the key of RevenueCat'],
  ])('%s: refused, the log says why, and nothing at all is deleted', async (_, spoil, why) => {
    const before = everything();
    spoil();
    const answer = await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(answer).toMatchObject({
      status: 500,
      body: { error: 'server_error', message: why.replace('up:', 'up on this server:') },
    });
    expect(errors()).toEqual([why]);
    expect(everything()).toEqual(before);
    expect([outside.ended, outside.customers.has(robin.person)]).toEqual([[], true]);
  });

  it('without a key of RevenueCat nobody is told 204: who never bought anything can have a customer there too', async () => {
    delete outside.settings.REVENUECAT_SECRET_KEY;
    db.rows("UPDATE entitlements SET plan = 'free', state = 'none'");
    const phone = await phoneOf();
    outside.customers.add(phone.person);
    const before = everything();
    for (const answer of [await robin.deleteAccount(outside.freshCode(ROBIN)), await phone.deleteAccount(null)])
      expect(answer).toMatchObject({ status: 500, body: { error: 'server_error' } });
    expect(everything()).toEqual(before);
    expect(outside.customers).toEqual(new Set([robin.person, phone.person]));
  });

  it('a phone nobody signed in on needs no key of Apple', async () => {
    for (const name of ['APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY']) delete outside.settings[name];
    expect((await (await phoneOf()).deleteAccount(null)).status).toBe(204);
  });
});

describe('a code Apple does not take, or of somebody else', () => {
  it.each([
    ['used before', () => 'apple-code-used-before'],
    ['of another Apple ID', () => outside.freshCode(KIM)],
  ])('%s: refused, and nothing is deleted', async (_, code) => {
    const before = everything();
    expect(await robin.deleteAccount(code())).toMatchObject({
      status: 400,
      body: { error: 'bad_request', field: 'appleCode' },
    });
    expect(everything()).toEqual(before);
    expect([outside.ended, outside.customers.has(robin.person)]).toEqual([[], true]);
  });
});

/** Apple answers the code exchange with this, in place of what it would have said. */
function appleAnswers(status: number, body: unknown) {
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init) =>
    String(input).endsWith('/auth/token') ? Response.json(body, { status }) : real(input, init);
  return () => (globalThis.fetch = real);
}

describe('until Apple has taken the code, nothing is deleted', () => {
  const stillThere = () => expect(holding('soup')).toEqual(['entries', 'records']);

  it.each(['silent', 'busy'] as const)('Apple is %s: upstream, all is there, and a new code finishes it', async (how) => {
    const before = everything();
    outside.trouble.appleTokens = how;
    expect(await robin.deleteAccount(outside.freshCode(ROBIN))).toMatchObject({ status: 502, body: { error: 'upstream' } });
    expect(everything()).toEqual(before);
    stillThere();
    expect([outside.ended, outside.customers.has(robin.person)]).toEqual([[], true]);
    outside.trouble.appleTokens = null;
    expect((await robin.deleteAccount(outside.freshCode(ROBIN))).status).toBe(204);
    expect(holding('soup', robin.person, ROBIN)).toEqual([]);
  });

  it.each<[number, unknown, number, string]>([
    [400, { error: 'invalid_grant' }, 400, 'bad_request'],
    [400, { error: 'invalid_request' }, 400, 'bad_request'],
    [400, { error: 'invalid_client' }, 500, 'server_error'],
    [401, { error: 'unauthorized_client' }, 500, 'server_error'],
    [400, { error: 'unsupported_grant_type' }, 500, 'server_error'],
    [400, { error: 'invalid_scope' }, 500, 'server_error'],
    [429, {}, 502, 'upstream'],
    [500, { error: 'invalid_grant' }, 502, 'upstream'],
    [200, { nothing: 'of use' }, 502, 'upstream'],
  ])('Apple answers %i %o: %i %s, and all is there', async (status, said, answered, error) => {
    const before = everything();
    const back = appleAnswers(status, said);
    const answer = await robin.deleteAccount(outside.freshCode(ROBIN));
    back();
    expect(answer).toMatchObject({ status: answered, body: { error } });
    expect(everything()).toEqual(before);
    stillThere();
    expect([outside.ended, outside.customers.has(robin.person)]).toEqual([[], true]);
  });
});

describe('when something outside does not answer after Apple has taken the code', () => {
  it.each(['appleEnds', 'purchases'] as const)(
    '%s: the logs are gone at once, and a phone cannot fill them up again before the second try',
    async (which) => {
      outside.trouble[which] = 'silent';
      expect((await robin.deleteAccount(outside.freshCode(ROBIN))).status).toBe(502);
      expect(errors()).toEqual([`${which === 'purchases' ? 'RevenueCat' : 'Apple'} answered nothing`]);
      expect(holding(robin.person)).toEqual(['accounts', 'devices', 'entitlements', 'people']);
      expect(await backUp(robin, 'Private soup')).toMatchObject({ status: 200, body: { accepted: [] } });
      expect(holding('soup')).toEqual([]);
      outside.trouble[which] = null;
      expect((await robin.deleteAccount(outside.freshCode(ROBIN))).status).toBe(204);
      expect(holding(robin.person, robin.row, ROBIN, 'Robin')).toEqual([]);
    },
  );

  it('the logs are every table that hangs on a person, but for the plan', async () => {
    const hanging = tables().filter(
      (t) =>
        t !== 'entitlements' &&
        // Ids at RevenueCat, which a second try still needs.
        t !== 'purchase_ids' &&
        db.rows(`SELECT 1 FROM pragma_foreign_key_list('${t}') WHERE "table" = 'people' AND on_delete = 'CASCADE'`)[0],
    );
    expect(hanging.length).toBeGreaterThan(5);
    outside.trouble.purchases = 'busy';
    for (const t of hanging) expect([t, db.rows(`SELECT 1 FROM "${t}"`).length > 0]).toEqual([t, true]);
    await robin.deleteAccount(outside.freshCode(ROBIN));
    for (const t of hanging) expect([t, db.rows(`SELECT * FROM "${t}"`)]).toEqual([t, []]);
  });

  it('a sign-in with Apple says upstream too, and not that the phone is signed out', async () => {
    const phone = await phoneOf();
    const identityToken = outside.identityToken(KIM);
    const real = globalThis.fetch;
    globalThis.fetch = async () => Promise.reject(new TypeError('fetch failed'));
    const answer = await phone.send('POST', '/v1/auth/apple', { identityToken, name: null });
    globalThis.fetch = real;
    expect(answer).toMatchObject({ status: 502, body: { error: 'upstream' } });
  });
});

/** docs/SCHEMA.md, section 7: what the old server left on a phone that changed hands belongs to neither person for certain. */
describe('a phone that the old server passed from Robin to Kim', () => {
  let kim: Phone;
  let phone: Phone;
  const parked = () => db.rows("SELECT id FROM devices WHERE id LIKE '%:parked:%'").map((d) => d.id);

  beforeEach(async () => {
    kim = await phoneOf(KIM, 'Kim');
    phone = await phoneOf(ROBIN, 'Robin');
    oldLog(phone, 'Whose soup');
    passOn(phone, kim);
  });

  it.each([
    ['Robin', () => robin.deleteAccount(outside.freshCode(ROBIN))],
    ['Kim', () => kim.deleteAccount(outside.freshCode(KIM))],
  ])('what was parked goes when %s deletes the account', async (_, deletes) => {
    await phone.send('GET', '/v1/me');
    expect([parked().length, db.tablesHolding('Whose soup')]).toEqual([1, ['entries']]);
    expect((await deletes()).status).toBe(204);
    expect([parked(), db.tablesHolding('Whose soup')]).toEqual([[], []]);
    expect(db.rows('PRAGMA foreign_key_check')).toEqual([]);
  });

  it.each([
    ['Robin', () => robin.deleteAccount(outside.freshCode(ROBIN))],
    ['Kim', () => kim.deleteAccount(outside.freshCode(KIM))],
  ])('what is on it goes when %s deletes the account before the phone has called', async (_, deletes) => {
    expect(db.tablesHolding('Whose soup')).toEqual(['entries']);
    expect((await deletes()).status).toBe(204);
    expect(db.tablesHolding('Whose soup')).toEqual([]);
    expect(db.rows('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('goes on after Robin is gone, also when it is passed on once more', async () => {
    await phone.send('GET', '/v1/me');
    const lee = await phoneOf(LEE, 'Lee');
    passOn(phone, lee);
    await phone.send('GET', '/v1/me');
    expect((await robin.deleteAccount(outside.freshCode(ROBIN))).status).toBe(204);
    // Kim's part of the second move is left. The third move must not take its number.
    passOn(phone, kim);
    expect((await phone.send('GET', '/v1/entries')).status).toBe(200);
    expect(db.rows("SELECT count(*) AS n FROM devices WHERE id LIKE '%:left:%'")).toEqual([{ n: 2 }]);
    expect((await kim.deleteAccount(outside.freshCode(KIM))).status).toBe(204);
    expect(parked()).toEqual([]);
    expect(holding(kim.person, KIM, 'Kim')).toEqual([]);
    expect((await lee.send('GET', '/v1/entries')).status).toBe(200);
  });

  /** 0006 has to run once more when the new server is live. Migrations count the moves that are left, and never change. */
  it.each([
    ['Robin', () => robin, ROBIN],
    ['Kim', () => kim, KIM],
  ])('0006 can still run again after it was passed on twice and %s is gone', async (name, who, sub) => {
    await phone.send('GET', '/v1/me');
    const lee = await phoneOf(LEE, 'Lee');
    passOn(phone, lee);
    await phone.send('GET', '/v1/me');
    await sayYes(phone);
    await backUp(phone, 'Lee soup');
    expect((await who().deleteAccount(outside.freshCode(sub))).status).toBe(204);

    // The old server writes a copy of what is certainly Lee's, and passes the phone on.
    db.rows("INSERT INTO entries VALUES (?, 'food:1', 'food', ?, 0, ?)", phone.row, '{"name":"Lee soup"}', NINE);
    oldLog(phone, 'Unclear soup');
    const [other, theirs, otherSub] = name === 'Robin' ? [kim, 'Kim', KIM] : [robin, 'Robin', ROBIN];
    passOn(phone, other);
    db.load(readFileSync(join(__dirname, '../../migrations/0006_records.sql'), 'utf8'));

    const ownerOf = (text: string) =>
      db.rows(
        'SELECT d.person_id AS person FROM entries e JOIN devices d ON d.id = e.device_id WHERE e.body LIKE ?',
        `%${text}%`,
      );
    expect(ownerOf('Lee soup')).toEqual([{ person: lee.person }]);
    expect(ownerOf('Unclear soup')).toEqual([{ person: null }]);
    expect((await phone.send('GET', '/v1/me')).status).toBe(200);
    expect(db.rows('PRAGMA foreign_key_check')).toEqual([]);
    // What was kept for the other one is still theirs, and goes with them.
    expect((await other.deleteAccount(outside.freshCode(otherSub))).status).toBe(204);
    expect(holding(other.person, otherSub, theirs)).toEqual([]);
  });

  it('leaves the parked rows of other phones alone', async () => {
    await phone.send('GET', '/v1/me');
    const lee = await phoneOf(LEE, 'Lee');
    expect((await lee.deleteAccount(outside.freshCode(LEE))).status).toBe(204);
    expect(parked()).toHaveLength(1);
  });
});

describe('somebody a walk made up', () => {
  const ON_THE_TEST_SERVER = { ENVIRONMENT: 'staging', WALK_SIGN_IN: '1' };

  it('has nothing at Apple or RevenueCat, so the test server deletes them without a key', async () => {
    Object.assign(outside.settings, ON_THE_TEST_SERVER);
    for (const name of ['APPLE_PRIVATE_KEY', 'REVENUECAT_SECRET_KEY']) delete outside.settings[name];
    const phone = await phoneOf();
    expect((await phone.send('POST', '/walk/person')).status).toBe(200);
    expect((await phone.deleteAccount(null)).status).toBe(204);
    expect(holding(phone.person, 'walk:')).toEqual([]);
    expect(outside.askedApple).toEqual([]);
  });

  it('is nobody special anywhere else', async () => {
    Object.assign(outside.settings, ON_THE_TEST_SERVER);
    const phone = await phoneOf();
    await phone.send('POST', '/walk/person');
    for (const name of Object.keys(ON_THE_TEST_SERVER)) delete outside.settings[name];
    expect((await phone.deleteAccount(null)).status).toBe(400);
  });

  it('does not open a way around Apple for a real person on the test server', async () => {
    Object.assign(outside.settings, ON_THE_TEST_SERVER);
    expect((await robin.deleteAccount(null)).status).toBe(400);
  });
});

it('two phones of one person that delete at the same moment both end, and leave nothing', async () => {
  const other = await phoneOf(ROBIN, 'Robin');
  const answers = await Promise.all([robin, other].map((p) => p.deleteAccount(outside.freshCode(ROBIN))));
  for (const { status } of answers) expect([204, 401]).toContain(status);
  expect(answers.map((a) => a.status)).toContain(204);
  expect(holding(robin.person, robin.row, ROBIN, 'Robin')).toEqual([]);
});
