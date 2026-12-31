import { SetRecord } from '@/contracts/entities/training';
import type { WorkoutSession } from '@/domain/log';

import { drink, lifted, meal, phoneWithBackup, setClock, setsOf, weights, withoutSet, workout, type Phone } from './app';
import { emptyD1, type TestD1 } from './d1';
import { stopTheClock } from './server';

/**
 * DATA-010: a phone that backs up has no signal from 07:00 on December 30. When it is back, every entry reaches the
 * server, once. The server here is the real one, and so is everything on the phone above expo-sqlite and the network.
 */
const at = (clock: string, day = '2026-12-30') => `${day}T${clock}:00.000Z`;

let db: TestD1;
let phone: Phone;

beforeEach(async () => {
  stopTheClock();
  setClock(at('06:00'));
  db = emptyD1();
  phone = await phoneWithBackup(db);
  await phone.does(drink('before', at('06:00')));
  await phone.sync();
  phone.network.calls.length = 0;
  phone.network.offline = true;
  setClock(at('07:00'));
});
afterEach(() => {
  jest.useRealTimers();
});

/** A sync without signal fails. How it says so is not looked at here. */
const tryToSync = () => phone.sync().catch(() => undefined);

async function signalIsBack(clock = at('20:00')) {
  setClock(clock);
  phone.network.offline = false;
  await phone.sync();
}

/** A meal, two drinks, a workout with three sets, a run, how the person felt and a new height. */
async function aDayOfLogging() {
  await phone.does({ type: 'check/put', check: { day: '2026-12-30', viewedAt: at('07:00'), feel: 4, waterMl: 0 } });
  setClock(at('08:00'));
  await phone.does(meal('oats', at('08:00')), drink('morning', at('08:00')));
  await tryToSync();
  setClock(at('12:00'));
  await phone.does({ type: 'session/put', session: workout('lift', at('11:00'), { Squat: [100, 100], 'Pull up': [0] }) });
  await phone.does({ type: 'profile', patch: { heightCm: 171 } });
  await tryToSync();
  setClock(at('18:00'));
  const run: WorkoutSession = { ...workout('run', at('17:00'), {}), kind: 'run', run: { distanceKm: 5, durationSec: 1800 } };
  await phone.does({ type: 'session/put', session: run }, drink('evening', at('18:00'), 500));
  await tryToSync();
}

const DAY = ['check:2026-12-30', 'food:oats', 'profile', 'session:lift', 'session:run', 'water:evening', 'water:morning'];
const idsOf = (kind: string, record: object) => Object.keys(record).filter((id) => id.startsWith(`${kind}:`));

describe('a day without signal', () => {
  it('[DATA-010] every entry is on the server once the signal is back', async () => {
    await aDayOfLogging();
    await signalIsBack();
    const { bodies } = await phone.backup();
    expect(Object.keys(bodies)).toEqual(expect.arrayContaining(DAY));
    const sets = idsOf('set', bodies).map((id) => SetRecord.parse(bodies[id]));
    expect(sets.map((s) => [s.sessionId, s.weightKg, s.reps]).sort()).toEqual([
      ['lift', 0, 5],
      ['lift', 100, 5],
      ['lift', 100, 5],
    ]);
  });

  it('[DATA-010] every entry reached it once: nothing is sent twice, and nothing got a second version', async () => {
    await aDayOfLogging();
    await signalIsBack();
    const sent = phone.network.sent().map((c) => c.id);
    expect(sent).toHaveLength(DAY.length + 3);
    expect(new Set(sent).size).toBe(sent.length);
    const { versions } = await phone.backup();
    const made = DAY.filter((id) => id !== 'profile').concat(idsOf('set', versions));
    expect(made.map((id) => versions[id])).toEqual(made.map(() => 1));
  });

  it('[DATA-010] afterwards nothing is waiting, and the next sync sends nothing', async () => {
    await aDayOfLogging();
    expect(phone.waiting()).toHaveLength(DAY.length + 3);
    await signalIsBack();
    expect(phone.waiting()).toEqual([]);
    phone.network.calls.length = 0;
    await phone.sync();
    expect(phone.network.sent()).toEqual([]);
  });

  it('[DATA-010] everything still waits after the app was closed and opened without signal', async () => {
    await aDayOfLogging();
    const waiting = phone.waiting();
    await phone.open();
    expect(phone.waiting()).toEqual(waiting);
    await signalIsBack();
    expect(Object.keys((await phone.backup()).bodies)).toEqual(expect.arrayContaining(DAY));
    expect(phone.waiting()).toEqual([]);
  });

  it('[DATA-010] entries on both sides of midnight keep their own day', async () => {
    // 11:59 PM and 12:01 AM in Houston. Both are December 31 in UTC.
    setClock(at('06:01', '2026-12-31'));
    await phone.does(
      { type: 'water/add', entry: { id: 'late', day: '2026-12-30', at: at('05:59', '2026-12-31'), ml: 300, vessel: null } },
      { type: 'water/add', entry: { id: 'early', day: '2026-12-31', at: at('06:01', '2026-12-31'), ml: 200, vessel: null } },
    );
    await signalIsBack(at('07:00', '2026-12-31'));
    expect(phone.records('water').map((r) => [r.id, r.day])).toEqual([
      ['before', '2026-12-30'],
      ['early', '2026-12-31'],
      ['late', '2026-12-30'],
    ]);
    const { bodies } = await phone.backup();
    expect(bodies['water:late']).toMatchObject({ day: '2026-12-30' });
    expect(bodies['water:early']).toMatchObject({ day: '2026-12-31' });
  });
});

describe('changes to the same thing without signal', () => {
  it('[DATA-010] a set changed five times is sent once, as it is at the end', async () => {
    await phone.does({ type: 'session/put', session: workout('lift', at('07:00'), { Squat: [100, 100, 100] }) });
    for (const [i, kg] of [102.5, 105, 107.5, 110, 112.5].entries()) {
      setClock(at(`09:0${i}`));
      await phone.does(lifted(phone.log, 'lift', 'Squat', 1, kg));
    }
    await signalIsBack();
    const sets = phone.network.sent().filter((c) => c.id.startsWith('set:'));
    expect(sets.map((c) => (c.body as { weightKg: number }).weightKg).sort()).toEqual([100, 100, 112.5]);
    expect(setsOf(phone.log, 'lift')?.[0]?.sets.map(([kg]) => kg)).toEqual([100, 112.5, 100]);
  });

  it('[DATA-010] only the set that was changed is sent, not the rest of its workout', async () => {
    await phone.does({ type: 'session/put', session: workout('lift', at('07:00'), { Squat: [100, 100, 100] }) });
    await signalIsBack(at('09:00'));
    phone.network.calls.length = 0;
    phone.network.offline = true;
    await phone.does(lifted(phone.log, 'lift', 'Squat', 2, 90));
    await signalIsBack();
    expect(phone.network.sent().map((c) => [c.id.split(':')[0], (c.body as { weightKg?: number }).weightKg])).toEqual([
      ['set', 90],
    ]);
  });

  it('[DATA-010] what was logged and removed again is not on the server', async () => {
    await phone.does(meal('mistake', at('08:00')), drink('kept', at('08:00')));
    setClock(at('08:05'));
    await phone.does({ type: 'food/remove', id: 'mistake' });
    await signalIsBack();
    const { bodies } = await phone.backup();
    expect(bodies).toHaveProperty(['water:kept']);
    expect(bodies).not.toHaveProperty(['food:mistake']);
    expect(phone.waiting()).toEqual([]);
  });

  it('[DATA-010] a removal reaches the server too, and the phone keeps no trace of it afterwards', async () => {
    await phone.does({ type: 'session/put', session: workout('lift', at('07:00'), { Squat: [100, 100] }) });
    await signalIsBack(at('09:00'));
    phone.network.offline = true;
    setClock(at('10:00'));
    await phone.does({ type: 'water/remove', id: 'before' }, withoutSet(phone.log, 'lift', 'Squat', 0));
    expect(phone.records().filter((r) => r.deleted === 1)).toHaveLength(2);
    await signalIsBack();
    const { bodies } = await phone.backup();
    expect(bodies).not.toHaveProperty(['water:before']);
    expect(idsOf('set', bodies)).toHaveLength(1);
    expect(phone.records().filter((r) => r.deleted === 1)).toEqual([]);
  });
});

describe('signal that comes and goes', () => {
  it('[DATA-010] an answer lost on the way back does no harm: the same entries again get no second version', async () => {
    await aDayOfLogging();
    let lost = 0;
    phone.network.losesAnswer = (c) => c.method === 'POST' && c.path === '/v1/entries' && lost++ === 0;
    setClock(at('20:00'));
    phone.network.offline = false;
    await tryToSync();
    expect(lost).toBeGreaterThan(0);
    setClock(at('20:05'));
    await phone.sync();
    const { versions } = await phone.backup();
    const made = DAY.filter((id) => id !== 'profile').concat(idsOf('set', versions));
    expect(made).toHaveLength(DAY.length - 1 + 3);
    expect(made.map((id) => versions[id])).toEqual(made.map(() => 1));
    expect(phone.waiting()).toEqual([]);
  });

  it('[DATA-010] a large import that is cut off in the middle carries on, and each of its 1,320 records arrives once', async () => {
    const sessions = Array.from({ length: 120 }, (_, i) =>
      workout(`import-${i}`, new Date(Date.parse(at('07:00', '2026-01-01')) + i * 86_400_000).toISOString(), {
        Squat: [60, 70, 80, 90, 100],
        'Bench press': [40, 45, 50, 55, 60],
      }),
    );
    await phone.does({ type: 'bulk', add: { sessions } });
    let sends = 0;
    phone.network.meanwhile = (c) => {
      if (c.method === 'POST' && c.path === '/v1/entries' && ++sends === 2) phone.network.offline = true;
    };
    setClock(at('20:00'));
    phone.network.offline = false;
    await tryToSync();
    expect(phone.waiting().length).toBeGreaterThan(0);
    await signalIsBack(at('21:00'));
    const { bodies, versions } = await phone.backup();
    expect(idsOf('session', bodies)).toHaveLength(120);
    expect(idsOf('set', bodies)).toHaveLength(1200);
    expect(new Set([...idsOf('session', bodies), ...idsOf('set', bodies)].map((id) => versions[id]))).toEqual(new Set([1]));
    expect(phone.waiting()).toEqual([]);
  });

  it('[DATA-010] a change made while the older one is on its way still goes up', async () => {
    await phone.does({ type: 'session/put', session: workout('lift', at('07:00'), { Squat: [100] }) });
    let once = true;
    phone.network.meanwhile = (c) => {
      if (!once || c.method !== 'POST' || c.path !== '/v1/entries') return;
      once = false;
      setClock(at('20:01'));
      phone.doesAtOnce(lifted(phone.log, 'lift', 'Squat', 0, 105));
    };
    await signalIsBack();
    setClock(at('20:02'));
    await phone.sync();
    expect(weights(phone.log, 'lift', 'Squat')).toEqual([105]);
    const { bodies } = await phone.backup();
    expect(idsOf('set', bodies).map((id) => (bodies[id] as { weightKg: number }).weightKg)).toEqual([105]);
    expect(phone.waiting()).toEqual([]);
  });
});

describe('an entry the server will not take', () => {
  it.each(['bad_body', 'unsafe', 'no_consent'] as const)(
    '[DATA-010] answered with %s, it stays on the phone, does not hold up the others and is not sent again',
    async (reason) => {
      phone.network.refuses.set('food:odd', reason);
      await phone.does(meal('odd', at('08:00')), drink('fine', at('08:00')));
      await signalIsBack();
      expect((await phone.backup()).bodies).toHaveProperty(['water:fine']);
      expect(phone.log.food.map((f) => f.id)).toContain('odd');

      phone.network.calls.length = 0;
      await phone.open();
      await phone.sync();
      expect(phone.network.sent()).toEqual([]);
      expect(phone.log.food.map((f) => f.id)).toContain('odd');
    },
  );

  it('[DATA-010] it is sent again once the person changed it', async () => {
    phone.network.refuses.set('profile', 'bad_body');
    await phone.does({ type: 'profile', patch: { heightCm: 171 } });
    await signalIsBack();
    phone.network.refuses.clear();
    setClock(at('21:00'));
    await phone.does({ type: 'profile', patch: { heightCm: 172 } });
    await phone.sync();
    expect((await phone.backup()).bodies.profile).toMatchObject({ heightCm: 172 });
    expect(phone.waiting()).toEqual([]);
  });
});
