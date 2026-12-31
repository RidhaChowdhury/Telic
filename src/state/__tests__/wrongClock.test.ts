import type { LogAction } from '@/state/logStore';

import {
  BACKUP,
  drink,
  heldBy,
  meal,
  newPhone,
  setClock,
  settle,
  withNewSet,
  withoutSet,
  workout,
  type Phone,
} from '../../../tests/acceptance/data/app';
import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';
import { stopTheClock } from '../../../tests/acceptance/data/server';

/** Two whole phones of one person and the real server, which has the right time. Each phone has a clock of its own. */
const HOUR = 3_600_000;
const START = Date.parse('2026-12-28T08:00:00.000Z');
/** Seconds that are not round, so that two clocks an hour apart never say the same by chance. */
let time = START;
let db: TestD1;
beforeEach(() => {
  stopTheClock();
  time = START;
  db = emptyD1();
});
afterEach(() => {
  jest.useRealTimers();
});

class Clocked {
  constructor(
    readonly phone: Phone,
    readonly wrongBy: number,
  ) {
    phone.network.meanwhile = () => setClock(new Date(time).toISOString());
    phone.network.losesAnswer = () => {
      this.look();
      return false;
    };
  }
  look() {
    setClock(new Date(time + this.wrongBy).toISOString());
  }
  async turn<T>(work: (p: Phone) => Promise<T>): Promise<T> {
    time += 60_000 + 7;
    this.look();
    return work(this.phone);
  }
  does = (make: LogAction | ((p: Phone) => LogAction)) => this.turn((p) => p.does(typeof make === 'function' ? make(p) : make));
  sync = () => this.turn((p) => p.sync());
  /** As in LogContext.tsx: an answer never looks older than the one before it. */
  answer = (granted: boolean) =>
    this.turn((p) => {
      const at = new Date(Math.max(Date.now(), Date.parse(p.log.consents.food?.at ?? '') + 1 || 0)).toISOString();
      return p.does({ type: 'consent', kinds: BACKUP, granted, at, wording: '2026-12-30' });
    });
}

async function pair(wrongBy: number) {
  const make = async (by: number) => {
    // Apple's word has Apple's time on it, so the clock goes wrong only after the sign-in.
    setClock(new Date(time).toISOString());
    const phone = await newPhone(db);
    await phone.signIn('000000.test');
    const c = new Clocked(phone, by);
    await c.answer(true);
    await c.sync();
    return c;
  };
  return { a: await make(0), b: await make(wrongBy) };
}
const rest = async (...phones: Clocked[]) => {
  for (let i = 0; i < 3; i++) for (const p of phones) await p.sync();
};
const routine = (name: string): LogAction => ({
  type: 'routine/put',
  routine: { id: 'r', name, order: 0, exercises: [] },
});

function expectTheSame(a: Phone, b: Phone) {
  expect(heldBy(a)).toEqual(heldBy(b));
  expect([a.waiting(), b.waiting()]).toEqual([[], []]);
}
/** What both show is what the server holds. */
async function expectBackedUp(a: Phone) {
  const { bodies } = await a.backup();
  expect(
    a
      .records()
      .map((r) => (r.kind === r.id ? r.kind : `${r.kind}:${r.id}`))
      .sort(),
  ).toEqual(Object.keys(bodies).sort());
  for (const r of a.records()) expect(r.body).toEqual(bodies[r.kind === r.id ? r.kind : `${r.kind}:${r.id}`]);
}

describe.each([
  ['an hour behind', -HOUR],
  ['an hour ahead', HOUR],
])('a phone whose clock is %s', (_, wrongBy) => {
  it('keeps its later edits when everything is read again, because a removed workout came back', async () => {
    const { a, b } = await pair(wrongBy);
    await a.does(routine('old name'));
    await a.does(meal('f1', new Date(time).toISOString()));
    await a.does({ type: 'session/put', session: workout('w', new Date(time).toISOString(), { Squat: [60, 80] }) });
    await rest(a, b);
    await b.does(routine('new name'));
    await b.does({ type: 'food/remove', id: 'f1' });
    await b.does({ type: 'session/remove', id: 'w' });
    // An hour and a half later, so that this is the later edit by every clock.
    time += 1.5 * HOUR;
    await a.does((p) => ({ type: 'session/put', session: { ...p.log.sessions[0]!, notes: 'Felt good' } }));
    await a.sync();
    await b.sync();
    await rest(a, b);
    for (const { phone } of [a, b]) {
      expect(phone.log.routines.map((r) => r.name)).toEqual(['new name']);
      expect(phone.log.food).toEqual([]);
      expect(phone.log.sessions.map((s) => s.notes)).toEqual(['Felt good']);
    }
    expectTheSame(a.phone, b.phone);
    await expectBackedUp(a.phone);
  });

  it('its deletion holds when the other phone stops backup and starts it again', async () => {
    const { a, b } = await pair(wrongBy);
    await a.does(drink('d', new Date(time).toISOString()));
    await rest(a, b);
    await b.does({ type: 'water/remove', id: 'd' });
    await b.sync();
    await a.answer(false);
    await a.sync();
    await a.answer(true);
    await a.sync();
    expect(a.phone.log.water).toEqual([]);
    await expectBackedUp(a.phone);
  });
});

it('an edit from a clock that was years ahead and is right again gets the time the server gave it', async () => {
  const { a } = await pair(0);
  setClock('2031-01-01T00:00:00.000Z');
  await a.phone.does(routine('made in the future'));
  await a.sync();
  const stored = db.rows("SELECT edited_at FROM records WHERE id = 'routine:r'")[0]?.edited_at;
  expect(stored).toBe(new Date(time).toISOString());
  expect(a.phone.records('routine').map((r) => r.edited_at)).toEqual([stored]);
});

/** The same "random" numbers on every run. */
const dice = (seed: number) => () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed / 2_147_483_648;
};

/** More of them, to look for a case nobody thought of: TELIC_RUNS=500 npm test -- wrongClock */
const RUNS = Number(process.env.TELIC_RUNS ?? 6);
it.each(Array.from({ length: RUNS }, (_, i) => i + 1))(
  'two phones, one with a wrong clock, end up the same and as the server has it, whatever is done (run %i)',
  async (run) => {
    const next = dice(run * 7919);
    const pick = (n: number) => Math.floor(next() * n);
    const { a, b } = await pair([-HOUR, HOUR, -10 * 60_000][run % 3]!);
    const phones = [a, b];
    await a.does({ type: 'session/put', session: workout('w', new Date(time).toISOString(), { Press: [1, 2, 3] }) });
    await rest(a, b);
    for (let i = 0; i < 40; i++) {
      const it = phones[pick(2)]!;
      const { log } = it.phone;
      const w = log.sessions.find((s) => s.id === 'w');
      const turn = pick(12);
      if (turn <= 2) await it.sync();
      else if (turn === 3) await it.does(routine(`name ${i}`));
      else if (turn === 4) await it.does({ type: 'routine/remove', id: 'r' });
      else if (turn === 5) await it.does(drink(`d${i}`, new Date(time).toISOString(), 100 + i));
      else if (turn === 6 && log.water.length > 0)
        await it.does({ type: 'water/remove', id: log.water[pick(log.water.length)]!.id });
      else if (turn === 7 && w) await it.does(pick(2) ? withNewSet(log, 'w', 'Press', 50 + i) : withoutSet(log, 'w', 'Press', 0));
      else if (turn === 8)
        await it.does(w && pick(2) ? { type: 'session/remove', id: 'w' } : { type: 'profile', patch: { heightCm: 150 + i } });
      else if (turn === 9 && w) await it.does({ type: 'session/put', session: { ...w, notes: `note ${i}` } });
      // The screen offers only the answer that was not given.
      else if (turn === 10) await it.answer(!log.consents.food?.granted);
      else if (w) {
        // A lift comes or goes, with its sets.
        const lift = { name: `Lift ${i}`, sets: [{ weightKg: 50 + i, reps: 5, done: true }] };
        const exercises = pick(3) ? [...w.exercises, lift] : w.exercises.slice(0, -1);
        await it.does({ type: 'session/put', session: { ...w, exercises } });
      }
    }
    // Backup is on again on both, whatever was answered in between.
    for (let i = 0; i < 2; i++)
      for (const it of phones) {
        await it.sync();
        if (!it.phone.log.consents.food?.granted) await it.answer(true);
        await it.sync();
      }
    await rest(a, b);
    expectTheSame(a.phone, b.phone);
    await expectBackedUp(a.phone);
    // Every set there is can be seen: its lift is in the workout.
    expect(Object.keys(a.phone.log.loose)).toEqual([]);
  },
);
