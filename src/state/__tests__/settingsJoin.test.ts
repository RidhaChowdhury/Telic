import { readFileSync } from 'node:fs';

import type { LogAction } from '@/state/logStore';

import { BACKUP, newPhone, Phone, setClock, settle } from '../../../tests/acceptance/data/app';
import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';
import { stopTheClock } from '../../../tests/acceptance/data/server';

/** The profile, the prefs and the lifting settings come together field by field, whatever happened to backup between. */
let db: TestD1;
let t: number;
const tick = () => setClock(new Date((t += 60_007)).toISOString());
beforeEach(() => {
  stopTheClock();
  t = Date.parse('2026-12-28T08:00:00.000Z');
  tick();
  db = emptyD1();
});
afterEach(() => {
  jest.useRealTimers();
});

const step = async (phone: Phone, ...actions: LogAction[]) => {
  await phone.does(...actions);
  tick();
};
const sync = async (...phones: Phone[]) => {
  for (const p of phones) {
    await p.sync();
    tick();
  }
};
const agree = async (phone: Phone) => {
  await phone.agrees('000000.test');
  tick();
  await sync(phone);
};
const stop = async (phone: Phone) => {
  await phone.answer(false, BACKUP);
  tick();
  await sync(phone);
};
const everybody = async (a: Phone, b: Phone) => {
  await settle(a, b);
  tick();
  await settle(a, b);
  tick();
};

async function pair() {
  const a = await newPhone(db);
  await agree(a);
  await step(a, { type: 'profile', patch: { heightCm: 170, birthYear: 1990 } });
  await sync(a);
  const b = await newPhone(db);
  await agree(b);
  await sync(a);
  return { a, b };
}

const prefs = (over: object): LogAction => ({
  type: 'prefs',
  prefs: { onSkippedWorkout: null, onMissedFood: null, snoozed: {}, ...over },
});

const answers = (p: Phone) => {
  const { profile, lifting } = p.log;
  return [profile.heightCm, profile.noLossTargets, profile.workoutTime, lifting.askEffort, lifting.sound];
};

it.each([
  ['the phone that stopped comes back first', true],
  ['the other one comes back first', false],
])('keeps what each phone changed while one had stopped backup: %s', async (_, aFirst) => {
  const { a, b } = await pair();
  await stop(a);
  await sync(b);
  await step(a, { type: 'profile', patch: { heightCm: 182, noLossTargets: true } });
  await step(a, { type: 'lifting', patch: { askEffort: false } });
  await step(b, { type: 'profile', patch: { workoutTime: '06:30' } });
  await step(b, { type: 'lifting', patch: { sound: false } });
  for (const p of aFirst ? [a, b] : [b, a]) await agree(p);
  await everybody(a, b);

  const both = [182, true, '06:30', false, false];
  expect([answers(a), answers(b)]).toEqual([both, both]);
  expect((await a.backup()).bodies.profile).toMatchObject({ heightCm: 182, noLossTargets: true, workoutTime: '06:30' });
});

it('does the same for the prefs', async () => {
  const { a, b } = await pair();
  await step(a, prefs({ onSkippedWorkout: 'push' }));
  await everybody(a, b);
  await stop(a);
  await sync(b);
  await step(a, prefs({ onSkippedWorkout: 'adjust' }));
  await step(b, prefs({ onSkippedWorkout: 'push', onMissedFood: 'let-go' }));
  await agree(a);
  await agree(b);
  await everybody(a, b);
  expect([a.log.prefs, b.log.prefs]).toMatchObject([
    { onSkippedWorkout: 'adjust', onMissedFood: 'let-go' },
    { onSkippedWorkout: 'adjust', onMissedFood: 'let-go' },
  ]);
});

it('keeps the newer answer when an older copy fills the backup again', async () => {
  const { a, b } = await pair();
  await step(a, { type: 'profile', patch: { heightCm: 182 } });
  // B never hears of it.
  await sync(a);
  await stop(a);
  await step(a, { type: 'profile', patch: { workoutTime: '05:55' } });
  await sync(b);
  await agree(b);
  await agree(a);
  await everybody(a, b);
  expect([a.log.profile.heightCm, b.log.profile.heightCm]).toEqual([182, 182]);
});

/** Two phones with the same log of the build before this one, both updated and signed in. */
async function updated(unsent = false) {
  t = Date.parse('2026-12-16T08:00:00.000Z');
  tick();
  const phones: Phone[] = [];
  for (let i = 0; i < 2; i++) {
    const p = new Phone(db);
    p.database.file.exec(readFileSync('tests/acceptance/data/phone-v1.sql', 'utf8'));
    // The first of them has an answer in its profile that its last backup never got.
    if (unsent && i === 0)
      p.database.file.exec(
        `UPDATE kv SET value = json_set(value, '$.v.noLossTargets', json('true')) WHERE key = 'profile';
         UPDATE kv SET value = json_set(value, '$.v.profile', 23) WHERE key = 'outbox'`,
      );
    await p.open();
    await p.signIn('000000.test');
    tick();
    phones.push(p);
  }
  return phones as [Phone, Phone];
}

it('keeps what each of two updated phones changed before either had synced', async () => {
  const [a, b] = await updated();
  await step(a, { type: 'profile', patch: { heightCm: 199 } });
  await step(b, { type: 'profile', patch: { workoutTime: '05:55' } });
  await everybody(a, b);
  for (const p of [a, b]) expect([p.log.profile.heightCm, p.log.profile.workoutTime]).toEqual([199, '05:55']);
});

it('does not give up an answer that waited at the update for an older copy of the other phone', async () => {
  const [a, b] = await updated(true);
  await step(b, { type: 'profile', patch: { workoutTime: '05:55' } });
  await sync(b);
  await step(a, { type: 'profile', patch: { heightCm: 199 } });
  await everybody(a, b);
  expect([a.log.profile.noLossTargets, b.log.profile.noLossTargets]).toEqual([true, true]);
});
