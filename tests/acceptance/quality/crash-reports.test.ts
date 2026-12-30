import { SETTINGS } from '@/contracts/settings';
import type { LogAction } from '@/state/logStore';

import { stopTheClock } from '../data/server';
import { Phone } from './crashing-phone';

/**
 * QUAL-010, and the phone's half of DATA-012, by listening: the app crashes, is opened again, and everything it sends
 * about it is read. The other half of DATA-012, the server's log, is in tests/acceptance/data/server-logs.test.ts.
 *
 * Everything below is invented. A report may say what kind of error it was and where in the code, never what the error
 * was about: the text of an error can hold whatever the app had in its hands.
 */
const WEIGHT = '81.437';
const HRV = '47.25';
const FOOD = 'Overnight oats';
const MESSAGE = 'My left knee hurts';
const EMAIL = 'ada.invented@example.test';
const TOKEN = '5e1f'.repeat(16);
const SECRETS = [WEIGHT, HRV, FOOD, MESSAGE, EMAIL, TOKEN];

const PLACE = 'main.jsbundle:12:3456';
/** An error as the app's engine makes it: its message is also the start of its stack. */
const broken = (message: string) => {
  const error = new TypeError(message);
  error.stack = `TypeError: ${message}\n    at waterTotal (address at ${PLACE})\n    at onPress (address at main.jsbundle:12:9876)`;
  return error;
};

/** What went wrong, and the word in it that may not leave. */
const ERRORS: readonly (readonly [what: string, make: () => unknown, secret: string])[] = [
  ['a weight in its message', () => broken(`Cannot read property 'kg' of ${WEIGHT}`), WEIGHT],
  ['a reading on the second line', () => broken(`[\n  { "path": "hrvMs", "received": ${HRV} }\n]`), HRV],
  ['a message to the coach', () => broken(`JSON Parse error: Unexpected token in "${MESSAGE}"`), MESSAGE],
  ['an email', () => broken(`No account for ${EMAIL}`), EMAIL],
  ['a token', () => broken(`401 for Bearer ${TOKEN}`), TOKEN],
  ['a food beside the message', () => Object.assign(broken('Not saved'), { body: { name: FOOD } }), FOOD],
  ['a food in the error below it', () => Object.assign(broken('Not saved'), { cause: broken(FOOD) }), FOOD],
  ['only a text that was thrown', () => `Night with HRV ${HRV} is too short`, HRV],
];
const everySecret = () => broken(SECRETS.join('\n'));

const drink = (id: string, ml: number): LogAction => ({
  type: 'water/add',
  entry: { id, day: '2026-12-30', at: '2026-12-30T17:59:00.000Z', ml, vessel: null },
});

/** The answer of somebody who was never asked. */
const NEVER_ASKED = SETTINGS['privacy.crash'].default;
const ANSWERS = [
  ['no yes', false],
  ['a yes', true],
] as const;

let phone: Phone;
const secretsIn = (texts: readonly string[]) => SECRETS.filter((s) => texts.some((t) => t.includes(s)));

beforeEach(() => {
  stopTheClock();
  phone = new Phone();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('a crash without a yes to crash reports', () => {
  it('[QUAL-010] sends no report when nobody was asked', async () => {
    await phone.open(NEVER_ASKED);
    phone.crash(everySecret());
    await phone.open(NEVER_ASKED);
    expect(phone.reports).toEqual([]);
  });

  it('[QUAL-010] sends no report when the app had not finished opening', async () => {
    await phone.startsToOpen();
    phone.crash(everySecret());
    await phone.open(NEVER_ASKED);
    expect(phone.reports).toEqual([]);
  });

  it('[QUAL-010] sends no report after a no', async () => {
    await phone.open(NEVER_ASKED);
    await phone.answers(false);
    phone.crash(everySecret());
    await phone.open(false);
    expect(phone.reports).toEqual([]);
  });

  it('[QUAL-010] sends no report after a yes that was taken back', async () => {
    await phone.open(true);
    await phone.answers(false);
    phone.crash(everySecret());
    await phone.open(false);
    expect(phone.reports).toEqual([]);
  });

  it('[QUAL-010] sends no report that still waited for signal when the yes was taken back', async () => {
    await phone.open(true);
    phone.offline = true;
    phone.goesWrong(everySecret());
    await phone.answers(false);
    phone.offline = false;
    await phone.open(false);
    expect(phone.reports).toEqual([]);
  });

  it('[QUAL-010] is not reported later either, when the yes comes after it', async () => {
    await phone.open(false);
    phone.crash(broken('Before the yes'));
    await phone.open(false);
    await phone.answers(true);
    await phone.open(true);
    expect(phone.reports.filter((r) => r.includes(PLACE))).toEqual([]);
  });
});

describe('a crash with a yes to crash reports', () => {
  it('[QUAL-010] sends a report when the app opens again', async () => {
    await phone.open(true);
    phone.crash(everySecret());
    await phone.open(true);
    expect(phone.reports).not.toEqual([]);
  });

  it('[QUAL-010] sends a report also when the yes was given in the same visit', async () => {
    await phone.open(NEVER_ASKED);
    await phone.answers(true);
    phone.crash(everySecret());
    await phone.open(true);
    expect(phone.reports).not.toEqual([]);
  });

  it('[QUAL-010] says what kind of error it was and where in the code', async () => {
    await phone.open(true);
    phone.crash(broken('Not a number'));
    await phone.open(true);
    expect(phone.reports.some((r) => r.includes('TypeError') && r.includes(PLACE))).toBe(true);
  });

  it.each(ERRORS)('[QUAL-010] sends a report without what the error held: %s', async (_, make, secret) => {
    await phone.open(true);
    phone.crash(make());
    await phone.open(true);
    expect(phone.reports).not.toEqual([]);
    expect(phone.reports.filter((r) => r.includes(secret))).toEqual([]);
  });
});

describe.each(ANSWERS)('after a crash, with %s to crash reports', (_, agreed) => {
  it('[QUAL-010] the last thing that was logged is there when the app opens again', async () => {
    await phone.open(agreed);
    await phone.logs(drink('morning', 250));
    await phone.logs(drink('last', 473.176));
    phone.crash(everySecret());
    await phone.open(agreed);
    expect(phone.log.water.map((w) => [w.id, w.ml])).toEqual([
      ['morning', 250],
      ['last', 473.176],
    ]);
  });

  it('[QUAL-010] the app has closed, and does not go on half broken', async () => {
    await phone.open(agreed);
    phone.crash(everySecret());
    expect(phone.running).toBe(false);
  });

  it.each(ERRORS)('[QUAL-010] the request for an update does not hold it either: %s', async (_what, make, secret) => {
    await phone.open(agreed);
    phone.updateRequests.length = 0;
    phone.crash(make());
    await phone.open(agreed);
    expect(phone.updateRequests).not.toEqual([]);
    expect(phone.updateRequests.filter((r) => r.includes(secret))).toEqual([]);
  });

  it('[QUAL-010] an update that waits is downloaded when the app opens again', async () => {
    await phone.open(agreed);
    phone.crash(everySecret());
    phone.updateWaits = true;
    await phone.open(agreed);
    expect(phone.downloads).toBe(1);
  });

  it('[QUAL-010] without signal the app still opens', async () => {
    await phone.open(agreed);
    phone.crash(everySecret());
    phone.offline = true;
    await expect(phone.open(agreed)).resolves.toBeUndefined();
  });
});

it('[QUAL-010] a crash in the first run asks for no update when the app opens again', async () => {
  await phone.open(NEVER_ASKED, { firstRunOver: false });
  phone.crash(everySecret());
  await phone.open(NEVER_ASKED, { firstRunOver: false });
  expect(phone.updateRequests).toEqual([]);
});

describe('the reports of a test day, with a yes', () => {
  it.each(ERRORS)('[DATA-012] an error that does not close the app is reported without it: %s', async (_, make, secret) => {
    await phone.open(true);
    phone.goesWrong(make());
    expect(phone.reports).not.toEqual([]);
    expect(phone.reports.filter((r) => r.includes(secret))).toEqual([]);
  });

  it('[DATA-012] a crash before the log is read holds no health value, message, token or email', async () => {
    await phone.open(true);
    await phone.startsToOpen();
    phone.crash(everySecret());
    await phone.open(true);
    expect(secretsIn(phone.reports)).toEqual([]);
  });

  it('[DATA-012] the words of a food search are not in them', async () => {
    await phone.open(true);
    phone.asks(`https://telic.test/v1/foods/search?q=${FOOD}`);
    phone.crash(broken('Not a number'));
    await phone.open(true);
    expect(phone.reports).not.toEqual([]);
    expect(secretsIn(phone.reports)).toEqual([]);
  });
});
