import { DEFAULT_PROFILE } from '@/domain/log';

import { stopTheClock } from '../data/server';
import { ABOUT_YOU, atHealth, atTheDate, BORN, NewPhone, typedAll } from './new-phone';

/**
 * Somebody under 18: setup ends, and nothing of them stays. `openFirstRun`, and the phone it runs on, are explained in
 * new-phone.ts. The screen itself, the swipe and the link are in .maestro/accept/first-run-under.yml.
 */
beforeEach(() => {
  stopTheClock();
  for (const level of ['log', 'info', 'debug', 'warn', 'error'] as const)
    jest.spyOn(console, level).mockImplementation((...said: unknown[]) => void written.push(said.map(String).join(' ')));
});
let written: string[] = [];
afterEach(() => {
  written = [];
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const CHILD = { month: '05', day: '17', year: '2012' };
/** The ways this date could be written down: as typed, as a date, or as the time of a computer. */
const THE_DATE = [
  /\b2012(\b|0517)/,
  /\b0?5[-/.]17\b/,
  new RegExp(String(Date.UTC(2012, 4, 17) / 1000)),
  /birthYear\W+[1-9]/,
  /\bstopped\b|ageStop|under ?18/i,
];
const kept = (phone: NewPhone) => `${phone.everythingKept()}\n${written.join('\n')}`;
const typedAChild = async () => (await atTheDate()).does((run) => run.born(CHILD));

/** The phone of a child on which a grown-up date was typed, and whose Apple Health holds a weight. */
async function healthKnowsBetter() {
  const phone = await atHealth();
  phone.birthDateInHealth = new Date(2012, 4, 17);
  phone.health.reading('bodyMass', '2026-12-29T07:00:00.000Z', 48.37);
  phone.health.reading('restingHeartRate', '2026-12-29T07:00:00.000Z', 67.25);
  return phone.does((run) => run.connectHealth());
}

describe('a typed date under 18', () => {
  it('[ONB-013] shows the stop screen', async () => {
    expect((await typedAChild()).step).toBe('stopped');
  });

  it('[ONB-013] keeps no profile', async () => {
    const phone = await typedAChild();

    expect(phone.log.profile).toEqual(DEFAULT_PROFILE);
  });

  it.each(THE_DATE)('[ONB-017] leaves no trace on disk or in the logs: %s', async (trace) => {
    expect(kept(await typedAChild())).not.toMatch(trace);
  });

  it('[ONB-017] sends nothing to anybody', async () => {
    expect((await typedAChild()).heard).toEqual([]);
  });

  it('[ONB-017] is not kept anywhere, so the app opens as new after it was closed', async () => {
    const phone = await typedAChild();
    await phone.open();

    expect(phone.step).toBe('welcome');
  });
});

describe('a date under 18 in Apple Health, after a grown-up one was typed', () => {
  it('[ONB-013] shows the stop screen', async () => {
    expect((await healthKnowsBetter()).step).toBe('stopped');
  });

  it('[ONB-013] deletes what was typed and what was read', async () => {
    const phone = await healthKnowsBetter();

    expect(phone.log.profile).toEqual(DEFAULT_PROFILE);
    for (const trace of [...THE_DATE, /\b1990\b/, /48\.37/, /67\.25/]) expect(kept(phone)).not.toMatch(trace);
  });

  it('[ONB-013] a birth year alone that may still be 17 goes by the whole date', async () => {
    const phone = await atHealth();
    phone.birthDateInHealth = new Date(2008, 11, 31);
    await phone.does((run) => run.connectHealth());

    expect(phone.step).toBe('stopped');
  });

  it('[ONB-013] a grown-up date in Apple Health goes on', async () => {
    const phone = await atHealth();
    phone.birthDateInHealth = new Date(2008, 11, 30);
    phone.health.reading('steps', '2026-12-29T09:00:00.000Z', 6200);
    await phone.does((run) => run.connectHealth());

    expect(phone.step).toBe('found');
  });

  it('[ONB-013] the app opens as new after it was closed', async () => {
    const phone = await healthKnowsBetter();
    await phone.open();

    expect(phone.step).toBe('welcome');
  });
});

describe('the stop screen', () => {
  it('[ONB-017] stays, whatever else of the setup is called', async () => {
    const phone = await typedAChild();
    for (const tap of [
      (run) => run.start(),
      (run) => run.born(BORN),
      (run) => run.connectHealth(),
      (run) => run.typeInstead(),
      (run) => run.aboutYou(ABOUT_YOU),
      (run) => run.looksRight(),
      (run) => run.chooseSports([]),
      (run) => run.setupDone(),
      (run) => run.answerCrashReports(true),
    ] satisfies Parameters<NewPhone['does']>[0][]) {
      await phone.does(tap);
      expect(phone.step).toBe('stopped');
    }
    expect(phone.heard).toEqual([]);
    expect(phone.log.profile).toEqual(DEFAULT_PROFILE);
  });

  it('[ONB-013] is not for somebody who is 18 today', async () => {
    const phone = await atTheDate();
    await phone.does((run) => run.born({ month: '12', day: '30', year: '2008' }));

    expect(phone.step).toBe('health');
  });

  it('[ONB-013] never comes to somebody of age who types everything', async () => {
    expect((await typedAll()).step).toBe('sports');
  });
});
