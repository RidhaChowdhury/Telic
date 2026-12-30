import { addDays } from '@/domain/dates';
import { moveSport } from '@/domain/sports';

import { stopTheClock } from '../data/server';
import { ABOUT_YOU, atHealth, atTheDate, newPhone, NewPhone, sport, typedAll } from './new-phone';

/**
 * From Apple Health to the last step. `openFirstRun`, and the phone it runs on, are explained in new-phone.ts. The same steps
 * on the screens are in .maestro/accept/first-run.yml.
 */
beforeEach(() => {
  stopTheClock();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const THREE = [sport('climb', 'Climbing'), sport('swim', 'Swimming'), sport('custom:slackline', 'Slackline')];
const TODAY = '2026-12-30';
/** A Watch worn on the last `count` nights, last night too. */
function wornFor(phone: NewPhone, count: number) {
  for (let ago = 0; ago < count; ago += 1) {
    const day = addDays(TODAY, -ago);
    phone.health.asleep(`${addDays(day, -1)}T23:00:00.000Z`, `${day}T06:45:00.000Z`);
    phone.health.reading('hrv', `${day}T04:00:00.000Z`, 50);
    phone.health.reading('restingHeartRate', `${day}T07:00:00.000Z`, 55);
  }
}
const connected = async (prepare: (phone: NewPhone) => void) => {
  const phone = await atHealth();
  prepare(phone);
  return phone.does((run) => run.connectHealth());
};

describe('Apple Health', () => {
  it("[ONB-003] Continue opens Apple's sheet once", async () => {
    const phone = await connected(() => undefined);

    expect(phone.heard.filter((h) => h === 'Apple Health sheet')).toHaveLength(1);
  });

  it('[ONB-003] what Health gives leads to what was found', async () => {
    expect((await connected((phone) => wornFor(phone, 10))).step).toBe('found');
  });

  it('[ONB-003] only one type turned on goes on too', async () => {
    const phone = await connected(({ health }) => {
      health.reading('bodyMass', '2026-12-29T07:00:00.000Z', 77.8);
      health.reading('steps', '2026-12-29T09:00:00.000Z', 6200);
      health.allowOnly('steps');
    });

    expect(phone.step).toBe('found');
  });

  it('[ONB-003] a sheet that fails is no dead end', async () => {
    const phone = await connected((p) => {
      p.healthIsBroken = true;
    });
    expect(phone.step).toBe('denied');
    await phone.does((run) => run.typeInstead());

    expect(phone.step).toBe('about-you');
  });

  it('[ONB-005] nothing turned on leads to Open Health settings and Type it in', async () => {
    const phone = await connected((p) => {
      wornFor(p, 10);
      p.health.allowOnly();
    });

    expect(phone.step).toBe('denied');
  });

  it('[ONB-005] Type it in leads to About you', async () => {
    const phone = await connected(() => undefined);
    await phone.does((run) => run.typeInstead());

    expect(phone.step).toBe('about-you');
  });

  it('[ONB-005] somebody who turned Health on in its settings and opens the app again can go on with it', async () => {
    const phone = await connected((p) => {
      wornFor(p, 10);
      p.health.allowOnly();
    });
    phone.health.allowOnly('sleep', 'hrv', 'restingHeartRate');
    await phone.open();
    if (phone.step !== 'found') await phone.does((run) => run.connectHealth());

    expect(phone.step).toBe('found');
  });
});

describe('what Health found', () => {
  it('[ONB-007] the first recovery score of a week and a half with a Watch', async () => {
    const phone = await connected((p) => wornFor(p, 10));

    expect(phone.found?.recovery).toMatchObject({ score: expect.any(Number), firstScoreOn: null });
  });

  it('[ONB-008] three nights and last night: 3 of 7, and the day of the first score', async () => {
    // Wednesday, December 30.
    const phone = await connected((p) => wornFor(p, 4));

    expect(phone.found?.recovery).toEqual({ score: null, nights: 3, firstScoreOn: 'Sunday' });
  });

  it('[ONB-009] without a tracker it asks for the weight, and Looks right goes on without one', async () => {
    const phone = await connected((p) => p.health.reading('steps', '2026-12-29T09:00:00.000Z', 6200));
    expect(phone.found?.asksWeight).toBe(true);
    await phone.does((run) => run.looksRight());

    expect(phone.step).toBe('sports');
    expect(phone.log.profile.weightKg).toBeNull();
  });

  it('[ONB-009] a weight typed there is saved', async () => {
    const phone = await connected((p) => p.health.reading('steps', '2026-12-29T09:00:00.000Z', 6200));
    await phone.does((run) => run.looksRight({ lb: '171.6' }));

    expect(phone.step).toBe('sports');
    expect(phone.log.profile.weightKg).toBeCloseTo(77.84, 1);
  });

  it('[SPORT-002] sports of the last 30 days are already in the order', async () => {
    const phone = await connected((p) => {
      p.health.workout({ type: 'climbing', start: '2026-12-28T17:00:00.000Z', end: '2026-12-28T18:30:00.000Z' });
      p.health.workout({ type: 'rowing', start: '2026-10-28T17:00:00.000Z', end: '2026-10-28T18:30:00.000Z' });
    });
    await phone.does((run) => run.looksRight());

    expect(phone.sports.map((s) => s.id)).toEqual(['climb']);
  });
});

describe('typing it all', () => {
  it('[ONB-006] saves the height, weight and sex, and keeps the birth year without asking again', async () => {
    const phone = await typedAll();

    expect(phone.step).toBe('sports');
    expect(phone.log.profile).toMatchObject({ sex: 'female', birthYear: 1990 });
    expect(phone.log.profile.heightCm).toBeCloseTo(177.8, 1);
    expect(phone.log.profile.weightKg).toBeCloseTo(77.84, 1);
  });

  it('[ONB-006] a weight out of range is not saved, and the step stays', async () => {
    const phone = await connected(() => undefined);
    await phone.does((run) => run.typeInstead());
    await phone.does((run) => run.aboutYou({ ...ABOUT_YOU, weight: { lb: '50' } }));

    expect(phone.step).toBe('about-you');
    expect(phone.log.profile.weightKg).toBeNull();
  });

  it('[ONB-012] works from the first to the last step when nothing answers, and asks no server anything', async () => {
    // Every request on this phone fails, as it does without a signal.
    const phone = await typedAll();
    await phone.does((run) => run.chooseSports(THREE));
    await phone.does((run) => run.setupDone());
    await phone.does((run) => run.answerCrashReports(false));

    expect(phone.step).toBe('over');
    expect(phone.heard.filter((h) => h.startsWith('network'))).toEqual([]);
  });
});

describe('what do you do', () => {
  it('[SPORT-001] two picked sports are saved in their order, and setup goes on', async () => {
    const phone = await typedAll();
    await phone.does((run) => run.chooseSports(THREE.slice(0, 2)));

    expect(phone.step).toBe('goal');
    expect(phone.records('sports')).toEqual({ sports: { sports: THREE.slice(0, 2) } });
  });

  it('[SPORT-004] an order that was changed is the same after a restart', async () => {
    const phone = await typedAll();
    await phone.does((run) => run.chooseSports(moveSport(THREE, 2, 0)));
    await phone.open();

    expect(phone.sports.map((s) => s.name)).toEqual(['Slackline', 'Climbing', 'Swimming']);
  });

  it('[SPORT-005] with nothing picked setup goes on, and nothing is planned', async () => {
    const phone = await typedAll();
    await phone.does((run) => run.chooseSports([]));

    expect(phone.step).toBe('goal');
    expect(phone.sports).toEqual([]);
    expect(phone.records('week')).toEqual({});
    expect(phone.records('planned')).toEqual({});
  });
});

describe('closed half way', () => {
  it('[ONB-010] on Welcome or at the date it starts there again, with no date kept', async () => {
    const phone = await newPhone();
    await phone.open();
    expect(phone.step).toBe('welcome');

    const atDate = await atTheDate();
    await atDate.open();
    expect(['welcome', 'age']).toContain(atDate.step);
  });

  it('[ONB-010] at Apple Health the birth date is not asked again', async () => {
    const phone = await atHealth();
    await phone.open();

    expect(phone.step).toBe('health');
    expect(phone.log.profile.birthYear).toBe(1990);
  });

  it('[ONB-010] at About you', async () => {
    const phone = await connected(() => undefined);
    await phone.does((run) => run.typeInstead());
    await phone.open();

    expect(phone.step).toBe('about-you');
    expect(phone.log.profile.birthYear).toBe(1990);
  });

  it('[ONB-010] at what Health found, which is there again', async () => {
    const phone = await connected((p) => wornFor(p, 4));
    await phone.open();

    expect(phone.step).toBe('found');
    expect(phone.found?.recovery).toMatchObject({ nights: 3 });
  });

  it('[ONB-010] at What do you do?, with everything typed before it', async () => {
    const phone = await typedAll();
    await phone.open();

    expect(phone.step).toBe('sports');
    expect(phone.log.profile).toMatchObject({ sex: 'female', birthYear: 1990 });
    expect(phone.log.profile.weightKg).toBeCloseTo(77.84, 1);
  });

  it('[ONB-010] at the goal, with the sports', async () => {
    const phone = await typedAll();
    await phone.does((run) => run.chooseSports(THREE));
    await phone.open();

    expect(phone.step).toBe('goal');
    expect(phone.sports).toEqual(THREE);
  });
});
