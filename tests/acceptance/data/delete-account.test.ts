import { format } from 'node:util';

import { ApiError } from '@/contracts/api/errors';

import {
  backUpADrink,
  call,
  countTheDay,
  DRINK,
  drink,
  haveAnOldLog,
  marksOf,
  namelessPhone,
  rowsHolding,
  signedInPhone,
  signInAtTheFirstServer,
  addCoachAndPlan,
  wholeD1,
  type Phone,
} from './accounts';
import { emptyD1, type TestD1 } from './d1';
import { pretendOutside, type Outside, type Trouble } from './outside';
import { NOW, stopTheClock, type Answer } from './server';

/**
 * DATA-006, on the server: DELETE /v1/me. Robin has two phones, a backup, coach history and a plan. Kim has the same,
 * with the same record ids. Both are invented, and so are Apple and RevenueCat (outside.ts).
 *
 * The contract's limit of 5 a minute is not part of S2-07, so it is not tested here.
 */
const ROBIN = '000101.robin';
const KIM = '000202.kim';
const LEE = '000303.lee';

const LOG_METHODS = ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir'] as const;
/** What the server wrote in its log during this test. */
let log: string[];

let db: TestD1;
let outside: Outside;
let robin: Phone;
let robinsOther: Phone;
let kim: Phone;

/** What a phone reads back of its backup. */
const readBack = async (phone: Phone) => {
  const { status, body } = await phone.send('GET', '/v1/entries?since=0&limit=500');
  if (status !== 200) throw new Error(`GET /v1/entries answered ${status}`);
  return Object.fromEntries((body as { entries: { id: string; body: unknown }[] }).entries.map((e) => [e.id, e.body]));
};

const everythingOf = (phone: Phone, sub: string, name: string) => rowsHolding(db, marksOf(db, phone.person, sub, name));

const expectError = (answer: Answer, status: number, error: string) => {
  expect(answer).toMatchObject({ status, body: { error } });
  expect(() => ApiError.parse(answer.body)).not.toThrow();
};

/** Robin still has the whole account: the backup, the plan, the purchases and Sign in with Apple. */
const expectNothingDeleted = async () => {
  expect((await readBack(robin))[DRINK]).toEqual(drink('Robin'));
  expect(
    rowsHolding(db, ['Robin asks'])
      .map((r) => r.table)
      .sort(),
  ).toEqual(['coach_turns', 'records']);
  expect(outside.customers).toContain(robin.person);
  expect(outside.ended).toEqual([]);
};

beforeEach(async () => {
  stopTheClock();
  log = [];
  for (const m of LOG_METHODS) jest.spyOn(console, m).mockImplementation((...said: unknown[]) => void log.push(format(...said)));
  outside = pretendOutside();
  db = wholeD1();
  robin = await signedInPhone(db, outside, ROBIN, 'Robin');
  robinsOther = await signedInPhone(db, outside, ROBIN, 'Robin');
  kim = await signedInPhone(db, outside, KIM, 'Kim');
  for (const [phone, name] of [
    [robin, 'Robin'],
    [kim, 'Kim'],
  ] as const) {
    await backUpADrink(phone, name);
    addCoachAndPlan(db, phone.person, name);
    haveAnOldLog(db, phone.person, name);
    outside.customers.add(phone.person);
  }
  countTheDay(db);
});
afterEach(() => {
  outside.close();
  jest.useRealTimers();
  jest.restoreAllMocks();
  // Only Apple and RevenueCat are asked, and only where their documents say.
  expect(outside.strangers).toEqual([]);
  // docs/GUARDRAILS.md, section 6: nothing personal in logs. In every test here, also when something goes wrong.
  expect(log.filter((line) => outside.secrets.some((s) => line.includes(s)))).toEqual([]);
});

describe('somebody signed in, on two phones', () => {
  it('[DATA-006] the answer to Delete is 204, with nothing in it', async () => {
    const answer = await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(answer).toEqual({ status: 204, body: '' });
  });

  it('[DATA-006] no table holds anything of them: logs, coach history, counts, plan, phones, name or Apple ID', async () => {
    const marks = marksOf(db, robin.person, ROBIN, 'Robin');
    await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(rowsHolding(db, marks)).toEqual([]);
  });

  it('[DATA-006] two years of logs go too, to the last record', async () => {
    const marks = marksOf(db, robin.person, ROBIN, 'Robin');
    await db.batch(
      Array.from({ length: 5000 }, (_, i) =>
        db
          .prepare(
            `INSERT INTO records (person_id, id, kind, version, edited_at, seq, body, received_at)
             VALUES (?1, ?2, 'water', 1, ?3, ?4, ?5, ?3)`,
          )
          .bind(robin.person, `water:year-${i}`, NOW, i + 10, JSON.stringify(drink('Robin'))),
      ),
    );
    await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(rowsHolding(db, marks)).toHaveLength(0);
  });

  it('[DATA-006] the purchase customer is removed at RevenueCat', async () => {
    await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(outside.customers).not.toContain(robin.person);
  });

  it('[DATA-006] somebody RevenueCat has never heard of is deleted all the same', async () => {
    outside.customers.delete(robin.person);
    const marks = marksOf(db, robin.person, ROBIN, 'Robin');
    const answer = await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(answer.status).toBe(204);
    expect(rowsHolding(db, marks)).toEqual([]);
  });

  it('[DATA-006] Sign in with Apple is ended for them', async () => {
    await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(new Set(outside.ended)).toEqual(new Set([ROBIN]));
  });

  it('[DATA-006] Sign in with Apple is ended also when the key was saved on one line, with \\n', async () => {
    outside.settings.APPLE_PRIVATE_KEY = (outside.settings.APPLE_PRIVATE_KEY ?? '').replace(/\n/g, '\\n');
    await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(new Set(outside.ended)).toEqual(new Set([ROBIN]));
  });

  it.each<[string, string, unknown]>([
    ['GET', '/v1/me', undefined],
    ['GET', '/v1/entries', undefined],
    ['PUT', '/v1/consents', { consents: [{ kind: 'food', granted: true, at: NOW, wording: '2026-12-30' }] }],
    ['POST', '/v1/entries', { changes: [{ id: DRINK, deleted: false, editedAt: NOW, baseVersion: 1, body: drink('Robin') }] }],
    ['DELETE', '/v1/me', { appleCode: null }],
  ])(
    '[DATA-006] the next request with the old token is refused, and leaves nothing behind: %s %s',
    async (method, path, body) => {
      const marks = marksOf(db, robin.person, ROBIN, 'Robin');
      await robin.deleteAccount(outside.freshCode(ROBIN));
      expectError(await robin.send(method, path, body), 401, 'unauthorized');
      expect(rowsHolding(db, marks)).toEqual([]);
    },
  );

  it('[DATA-006] the old token cannot be used to sign in again', async () => {
    await robin.deleteAccount(outside.freshCode(ROBIN));
    const again = { identityToken: outside.identityToken(ROBIN), name: 'Robin' };
    expectError(await robin.send('POST', '/v1/auth/apple', again), 401, 'unauthorized');
    expect(rowsHolding(db, [ROBIN, 'Robin'])).toEqual([]);
  });

  it('[DATA-006] their other phone is refused too', async () => {
    await robin.deleteAccount(outside.freshCode(ROBIN));
    expectError(await robinsOther.send('GET', '/v1/entries'), 401, 'unauthorized');
  });

  it('[DATA-006] it does not matter which of their phones asks', async () => {
    const marks = marksOf(db, robin.person, ROBIN, 'Robin');
    await robinsOther.deleteAccount(outside.freshCode(ROBIN));
    expect(rowsHolding(db, marks)).toEqual([]);
    expectError(await robin.send('GET', '/v1/entries'), 401, 'unauthorized');
  });

  it('[DATA-006] a phone the first server signed in to their account goes too', async () => {
    const old = await namelessPhone(db, outside);
    // Its nameless person has the next test.
    const [, ...itsMarks] = marksOf(db, old.person);
    signInAtTheFirstServer(db, old, robin.person);
    const marks = [...marksOf(db, robin.person, ROBIN, 'Robin'), ...itsMarks];
    const answer = await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(answer.status).toBe(204);
    expect(rowsHolding(db, marks)).toEqual([]);
    expectError(await old.send('GET', '/v1/me'), 401, 'unauthorized');
  });

  // Afterwards no token is left that could delete it. An empty row in `people` names nobody, so it may stay.
  it('[DATA-006] what such a phone had sent before it was signed in goes with it', async () => {
    const old = await namelessPhone(db, outside);
    await old.send('PUT', '/v1/consents', { consents: [{ kind: 'coach', granted: true, at: NOW, wording: '2026-12-30' }] });
    addCoachAndPlan(db, old.person, 'Robin');
    signInAtTheFirstServer(db, old, robin.person);
    const answer = await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(answer.status).toBe(204);
    expect(rowsHolding(db, [old.person, 'Robin']).filter((r) => r.table !== 'people')).toEqual([]);
  });

  // Coach, plan and food tables come with later tasks. Deleting may not wait for them.
  it('[DATA-006] it works with only the tables that the server has shipped', async () => {
    db = emptyD1();
    const phone = await signedInPhone(db, outside, ROBIN, 'Robin');
    await backUpADrink(phone, 'Robin');
    haveAnOldLog(db, phone.person, 'Robin');
    const marks = marksOf(db, phone.person, ROBIN, 'Robin');
    const answer = await phone.deleteAccount(outside.freshCode(ROBIN));
    expect(answer.status).toBe(204);
    expect(rowsHolding(db, marks)).toEqual([]);
  });

  it('[DATA-006] with the same Apple ID on a new token they start again with nothing', async () => {
    await robin.deleteAccount(outside.freshCode(ROBIN));
    const fresh = await signedInPhone(db, outside, ROBIN, 'Robin');
    expect(await readBack(fresh)).toEqual({});
    expect((await fresh.send('GET', '/v1/me')).body).toMatchObject({ plan: 'free', signedIn: true, consents: [] });
  });
});

describe('everybody else', () => {
  it('[DATA-006] somebody else keeps every row, their purchases and Sign in with Apple', async () => {
    const before = everythingOf(kim, KIM, 'Kim');
    const answer = await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(answer.status).toBe(204);
    expect(everythingOf(kim, KIM, 'Kim')).toEqual(before);
    expect(outside.customers).toContain(kim.person);
    expect(outside.ended).not.toContain(KIM);
    expect((await readBack(kim))[DRINK]).toEqual(drink('Kim'));
  });

  it('[DATA-006] a request that names somebody else deletes only the person who sent it', async () => {
    const before = everythingOf(kim, KIM, 'Kim');
    const body = { appleCode: outside.freshCode(ROBIN), person: kim.person, personId: kim.person, account: kim.person };
    const answer = await robin.send('DELETE', `/v1/me?person=${kim.person}&account=${kim.person}`, body);
    expect(answer.status).toBe(204);
    expect(everythingOf(kim, KIM, 'Kim')).toEqual(before);
    expectError(await robin.send('GET', '/v1/me'), 401, 'unauthorized');
  });

  it('[DATA-006] a phone the first server passed on to somebody else stays theirs', async () => {
    const passedOn = await signedInPhone(db, outside, ROBIN, 'Robin');
    signInAtTheFirstServer(db, passedOn, kim.person);
    const answer = await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(answer.status).toBe(204);
    expect(rowsHolding(db, [robin.person, ROBIN, 'Robin'])).toEqual([]);
    expect((await readBack(passedOn))[DRINK]).toEqual(drink('Kim'));
  });

  it('[DATA-006] somebody whose only phone the first server passed on keeps everything when its new person deletes', async () => {
    const passedOn = await signedInPhone(db, outside, LEE, 'Lee');
    await backUpADrink(passedOn, 'Lee');
    addCoachAndPlan(db, passedOn.person, 'Lee');
    outside.customers.add(passedOn.person);
    // The phone itself is Kim's now, and so is the first server's log of it, which cannot be there without the phone.
    const ofThePhone = ['devices', 'entries'];
    const leesRows = () => rowsHolding(db, [passedOn.person, LEE, 'Lee']).filter((r) => !ofThePhone.includes(r.table));
    const before = leesRows();
    signInAtTheFirstServer(db, passedOn, kim.person);
    const answer = await kim.deleteAccount(outside.freshCode(KIM));
    expect(answer.status).toBe(204);
    expect(leesRows()).toEqual(before);
    expect(outside.customers).toContain(passedOn.person);
    expect(outside.ended).not.toContain(LEE);
  });

  // Refused, or deleted without Apple: that is for the owner (docs/build/BLOCKED.md). Either way Kim is left alone.
  it("[DATA-006] an Apple code that is somebody else's does not end Sign in with Apple for them", async () => {
    const before = everythingOf(kim, KIM, 'Kim');
    const answer = await robin.deleteAccount(outside.freshCode(KIM));
    expect([204, 400, 502]).toContain(answer.status);
    expect(outside.ended).not.toContain(KIM);
    expect(everythingOf(kim, KIM, 'Kim')).toEqual(before);
  });

  it("[DATA-006] with somebody else's Apple code nobody is told that all is deleted while it is not", async () => {
    const marks = marksOf(db, robin.person, ROBIN, 'Robin');
    const { status } = await robin.deleteAccount(outside.freshCode(KIM));
    expect([204, 400, 502]).toContain(status);
    const left = [...rowsHolding(db, marks), ...[...outside.customers].filter((c) => c === robin.person)];
    expect(status === 204 ? left : []).toEqual([]);
  });

  it('[DATA-006] the totals of the day, which name nobody, stay', async () => {
    const answer = await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(answer.status).toBe(204);
    expect(db.rows('SELECT times FROM counts')).toEqual([{ times: 4 }]);
    expect(db.rows('SELECT micro_usd FROM spend_days')).toEqual([{ micro_usd: 1234 }]);
  });
});

describe('a phone that never signed in', () => {
  let sam: Phone;
  let marks: string[];

  beforeEach(async () => {
    sam = await namelessPhone(db, outside);
    await sam.send('PUT', '/v1/consents', { consents: [{ kind: 'coach', granted: true, at: NOW, wording: '2026-12-30' }] });
    addCoachAndPlan(db, sam.person, 'Sam');
    outside.customers.add(sam.person);
    marks = marksOf(db, sam.person, 'Sam');
  });

  it('[DATA-006] coach history, answers, counts and plan are gone from every table', async () => {
    const answer = await sam.deleteAccount(null);
    expect(answer).toEqual({ status: 204, body: '' });
    expect(rowsHolding(db, marks)).toEqual([]);
  });

  it('[DATA-006] the purchase customer is removed at RevenueCat', async () => {
    await sam.deleteAccount(null);
    expect(outside.customers).not.toContain(sam.person);
  });

  it('[DATA-006] the next request with the old token is refused', async () => {
    await sam.deleteAccount(null);
    expectError(await sam.send('GET', '/v1/me'), 401, 'unauthorized');
  });

  it('[DATA-006] Apple is not asked, so it works while Apple is down', async () => {
    outside.trouble.appleTokens = 'busy';
    outside.trouble.appleEnds = 'busy';
    const answer = await sam.deleteAccount(null);
    expect(answer.status).toBe(204);
    expect(outside.askedApple).toEqual([]);
  });

  it('[DATA-006] one that has stored nothing yet can be deleted too', async () => {
    const empty = await namelessPhone(db, outside);
    const itsMarks = marksOf(db, empty.person);
    const answer = await empty.deleteAccount(null);
    expect(answer.status).toBe(204);
    expect(rowsHolding(db, itsMarks)).toEqual([]);
  });

  it('[DATA-006] people who signed in keep everything', async () => {
    const answer = await sam.deleteAccount(null);
    expect(answer.status).toBe(204);
    await expectNothingDeleted();
  });
});

describe('a request that is not right', () => {
  it.each<[string, unknown]>([
    ['no body', undefined],
    ['a body that is not JSON', '{"appleCode":'],
    ['no word about the Apple code', {}],
    ['a number for the Apple code', { appleCode: 12345 }],
    ['an Apple code over 2,048 characters', { appleCode: 'a'.repeat(2049) }],
  ])('[DATA-006] %s is refused, and nothing is deleted', async (_, body) => {
    expectError(await robin.send('DELETE', '/v1/me', body), 400, 'bad_request');
    await expectNothingDeleted();
  });

  it('[DATA-006] a body over 8 KB is refused, and nothing is deleted', async () => {
    const body = { appleCode: outside.freshCode(ROBIN), more: 'a'.repeat(8 * 1024) };
    expectError(await robin.send('DELETE', '/v1/me', body), 413, 'too_large');
    await expectNothingDeleted();
  });

  // Null is for a phone that never signed in. Without a code Sign in with Apple cannot be ended.
  it('[DATA-006] somebody signed in who sends no Apple code is refused, and nothing is deleted', async () => {
    expectError(await robin.deleteAccount(null), 400, 'bad_request');
    await expectNothingDeleted();
  });

  it('[DATA-006] without a token nothing is deleted, and with it everything is', async () => {
    const marks = marksOf(db, robin.person, ROBIN, 'Robin');
    const body = { appleCode: outside.freshCode(ROBIN) };
    expectError(await call(db, outside.settings, 'DELETE', '/v1/me', body), 401, 'unauthorized');
    await expectNothingDeleted();
    expect((await robin.send('DELETE', '/v1/me', body)).status).toBe(204);
    expect(rowsHolding(db, marks)).toEqual([]);
  });
});

/**
 * Nobody may be told that all is deleted while it is not. No Apple token is ever stored, so only the person can try
 * again, with a new code. Whether the logs are already gone after the first try is for the owner (docs/build/BLOCKED.md):
 * these tests allow both.
 */
describe('when Apple or RevenueCat does not answer well', () => {
  const troubles: [string, Partial<Record<'appleTokens' | 'appleEnds' | 'purchases', Trouble>>][] = [
    ['Apple is busy', { appleTokens: 'busy', appleEnds: 'busy' }],
    ['Apple cannot be reached', { appleTokens: 'silent', appleEnds: 'silent' }],
    ['Apple takes the code and is then busy', { appleEnds: 'busy' }],
    ['Apple takes the code and is then gone', { appleEnds: 'silent' }],
    ['RevenueCat is busy', { purchases: 'busy' }],
    ['RevenueCat cannot be reached', { purchases: 'silent' }],
    ['RevenueCat refuses our key', { purchases: 'refused' }],
    ['RevenueCat is asked too often', { purchases: 'too often' }],
  ];
  const expectAllDeleted = (marks: string[]) => {
    expect(rowsHolding(db, marks)).toEqual([]);
    expect(outside.customers).not.toContain(robin.person);
    expect(outside.ended).toContain(ROBIN);
  };

  it.each(troubles)('[DATA-006] %s: the answer is upstream, not that it is deleted', async (_, trouble) => {
    Object.assign(outside.trouble, trouble);
    expectError(await robin.deleteAccount(outside.freshCode(ROBIN)), 502, 'upstream');
  });

  it.each(troubles)('[DATA-006] %s: a second try from the same phone finishes it', async (_, trouble) => {
    const marks = marksOf(db, robin.person, ROBIN, 'Robin');
    Object.assign(outside.trouble, trouble);
    await robin.deleteAccount(outside.freshCode(ROBIN));
    Object.assign(outside.trouble, { appleTokens: null, appleEnds: null, purchases: null });
    const answer = await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(answer.status).toBe(204);
    expectAllDeleted(marks);
  });

  it('[DATA-006] a code that was used before does not count as deleted, and a new one finishes it', async () => {
    const marks = marksOf(db, robin.person, ROBIN, 'Robin');
    const first = await robin.deleteAccount('apple-code-used-before');
    expect(['bad_request', 'upstream']).toContain((first.body as { error?: string }).error);
    expect((await robin.deleteAccount(outside.freshCode(ROBIN))).status).toBe(204);
    expectAllDeleted(marks);
  });

  it('[DATA-006] a server without its Apple key does not say that it is deleted, and with the key it is', async () => {
    const marks = marksOf(db, robin.person, ROBIN, 'Robin');
    const key = outside.settings.APPLE_PRIVATE_KEY ?? '';
    delete outside.settings.APPLE_PRIVATE_KEY;
    const first = await robin.deleteAccount(outside.freshCode(ROBIN));
    expect(['upstream', 'server_error']).toContain((first.body as { error?: string }).error);
    outside.settings.APPLE_PRIVATE_KEY = key;
    expect((await robin.deleteAccount(outside.freshCode(ROBIN))).status).toBe(204);
    expectAllDeleted(marks);
  });

  it('[DATA-006] no code or token from Apple is kept for later', async () => {
    outside.trouble.appleEnds = 'busy';
    const code = outside.freshCode(ROBIN);
    const answer = await robin.deleteAccount(code);
    expect(answer.status).toBe(502);
    expect(rowsHolding(db, [code, 'apple-access-', 'apple-refresh-'])).toEqual([]);
  });
});
