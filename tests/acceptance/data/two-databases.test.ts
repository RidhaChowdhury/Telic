import type { WorkoutSession } from '@/domain/log';
import { waterOn } from '@/state/logStore';

import {
  drink,
  heldBy,
  lifted,
  meal,
  newPhone,
  phoneWithBackup,
  setClock,
  setsOf,
  settle,
  twoPhones,
  weights,
  withoutSet,
  workout,
  type Phone,
} from './app';
import { emptyD1, type TestD1 } from './d1';
import { stopTheClock } from './server';

/**
 * DATA-009, on the phones. The server's half is in two-places.test.ts: the later edit wins, and a phone that sent an
 * older one is answered `stale` with the winner. Here two whole phones hold the workout w1, and each has to take what it
 * is given. Once both have synced, both databases hold the same and nothing waits.
 */
const DAY = '2026-12-30';
const at = (clock: string) => `${DAY}T${clock}:00.000Z`;

let db: TestD1;
let first: Phone;
let second: Phone;

beforeEach(async () => {
  stopTheClock();
  setClock(at('06:00'));
  db = emptyD1();
  ({ first, second } = await twoPhones(db));
  setClock(at('08:00'));
  await first.does({ type: 'session/put', session: workout('w1', at('07:00'), { Squat: [100, 100, 100], Row: [60, 60] }) });
  await settle(first, second);
});
afterEach(() => {
  jest.useRealTimers();
});

/** Something a person does on one phone at a time of day, without telling the server yet. */
async function edits(phone: Phone, clock: string, change: (p: Phone) => Parameters<Phone['does']>[0]) {
  setClock(at(clock));
  await phone.does(change(phone));
}

/** Both phones are the same, on the screens and in their databases, also after the app opens again. */
async function expectTheSame() {
  expect(heldBy(first)).toEqual(heldBy(second));
  expect([first.waiting(), second.waiting()]).toEqual([[], []]);
  for (const phone of [first, second]) await phone.open();
  expect(first.log.sessions).toEqual(second.log.sessions);
  expect(first.log.water).toEqual(second.log.water);
  expect(first.log.food).toEqual(second.log.food);
  expect(first.log.profile).toEqual(second.log.profile);
}

describe('what one phone logged', () => {
  it('[DATA-009] is on the other one after both synced, a workout with every set', async () => {
    expect(setsOf(second.log, 'w1')).toEqual(setsOf(first.log, 'w1'));
    expect(weights(second.log, 'w1', 'Squat')).toEqual([100, 100, 100]);
    expect(second.records('set')).toHaveLength(5);
    await expectTheSame();
  });

  it('[DATA-009] is shown there at once, before the app opens again', async () => {
    await edits(first, '09:00', () => drink('d1', at('09:00'), 500));
    await settle(first, second);
    expect(waterOn(second.log, DAY)).toBe(500);
  });

  it('[DATA-009] is removed there too when it is removed here, and leaves no trace on either', async () => {
    await edits(first, '09:00', () => drink('d1', at('09:00')));
    await edits(first, '09:00', () => meal('f1', at('09:00')));
    await settle(first, second);
    await edits(first, '10:00', () => ({ type: 'water/remove', id: 'd1' }));
    await edits(second, '10:01', () => ({ type: 'food/remove', id: 'f1' }));
    await settle(first, second);
    expect([first.log.water, first.log.food, second.log.water, second.log.food]).toEqual([[], [], [], []]);
    expect([...first.records('water'), ...first.records('food')]).toEqual([]);
    await expectTheSame();
  });

  it('[DATA-009] a whole workout removed on one phone goes from the other with all its sets', async () => {
    await edits(first, '09:00', () => ({ type: 'session/remove', id: 'w1' }));
    await settle(first, second);
    expect(second.log.sessions).toEqual([]);
    expect(second.records('set')).toEqual([]);
    await expectTheSame();
  });
});

describe('the same set changed on both phones', () => {
  it.each([
    ['the older edit reaches the server first', [0, 1]],
    ['the later edit reaches the server first', [1, 0]],
  ])('[DATA-009] both phones show the later edit when %s', async (_, order) => {
    await edits(first, '09:00', (p) => lifted(p.log, 'w1', 'Squat', 0, 105));
    await edits(second, '10:00', (p) => lifted(p.log, 'w1', 'Squat', 0, 110));
    setClock(at('11:00'));
    await settle(...order.map((i) => [first, second][i]!));
    expect(weights(first.log, 'w1', 'Squat')).toEqual([110, 100, 100]);
    expect(weights(second.log, 'w1', 'Squat')).toEqual([110, 100, 100]);
    await expectTheSame();
  });

  it('[DATA-009] the phone whose older edit was refused takes the winner in that same sync, and does not send its own again', async () => {
    await edits(first, '09:00', (p) => lifted(p.log, 'w1', 'Squat', 0, 105));
    await edits(second, '10:00', (p) => lifted(p.log, 'w1', 'Squat', 0, 110));
    setClock(at('11:00'));
    await second.sync();
    await first.sync();
    expect(weights(first.log, 'w1', 'Squat')).toEqual([110, 100, 100]);
    expect(first.waiting()).toEqual([]);
    first.network.calls.length = 0;
    await first.sync();
    expect(first.network.sent()).toEqual([]);
  });

  it('[DATA-009] after taking the winner the person can change the set again, and that counts', async () => {
    await edits(first, '09:00', (p) => lifted(p.log, 'w1', 'Squat', 0, 105));
    await edits(second, '10:00', (p) => lifted(p.log, 'w1', 'Squat', 0, 110));
    setClock(at('11:00'));
    await settle(second, first);
    await edits(first, '12:00', (p) => lifted(p.log, 'w1', 'Squat', 0, 107.5));
    await settle(first, second);
    expect(weights(second.log, 'w1', 'Squat')).toEqual([107.5, 100, 100]);
    await expectTheSame();
  });

  it('[DATA-009] the other sets of the workout are untouched, and keep the version they had', async () => {
    const others = (phone: Phone) =>
      phone.records('set').filter((r) => {
        const { sessionId, order, weightKg } = r.body as { sessionId: string; order: number; weightKg: number };
        return sessionId === 'w1' && !(order === 0 && weightKg >= 100);
      });
    const before = others(first);
    await edits(first, '09:00', (p) => lifted(p.log, 'w1', 'Squat', 0, 105));
    await edits(second, '10:00', (p) => lifted(p.log, 'w1', 'Squat', 0, 110));
    setClock(at('11:00'));
    await settle(first, second);
    expect(before).toHaveLength(4);
    expect(others(first)).toEqual(before);
    expect(weights(first.log, 'w1', 'Row')).toEqual([60, 60]);
  });
});

describe('different sets of one workout', () => {
  it('[DATA-009] both changes are kept on both phones, whichever phone syncs last', async () => {
    await edits(first, '10:00', (p) => lifted(p.log, 'w1', 'Squat', 0, 105));
    await edits(second, '09:00', (p) => lifted(p.log, 'w1', 'Squat', 1, 90));
    await edits(second, '09:01', (p) => lifted(p.log, 'w1', 'Row', 1, 65));
    setClock(at('11:00'));
    await settle(first, second);
    for (const phone of [first, second])
      expect([weights(phone.log, 'w1', 'Squat'), weights(phone.log, 'w1', 'Row')]).toEqual([
        [105, 90, 100],
        [60, 65],
      ]);
    await expectTheSame();
  });
});

describe('a set removed on one phone and changed on the other', () => {
  it.each([
    ['is gone on both when it was removed last', '09:00', '10:00', [100, 100]],
    ['is on both when it was changed last', '10:00', '09:00', [105, 100, 100]],
  ])('[DATA-009] %s', async (_, changed, removed, squats) => {
    const todo = [
      { clock: changed, phone: first, change: (p: Phone) => lifted(p.log, 'w1', 'Squat', 0, 105) },
      { clock: removed, phone: second, change: (p: Phone) => withoutSet(p.log, 'w1', 'Squat', 0) },
    ].sort((a, b) => (a.clock < b.clock ? -1 : 1));
    for (const { clock, phone, change } of todo) await edits(phone, clock, change);
    setClock(at('11:00'));
    await settle(first, second);
    expect(weights(first.log, 'w1', 'Squat')).toEqual(squats);
    expect(weights(second.log, 'w1', 'Squat')).toEqual(squats);
    await expectTheSame();
  });

  it('[DATA-009] a set removed from the middle takes no other set with it', async () => {
    // The sets after it may not be numbered anew: that would be a later edit of them, and undo what the other phone did.
    await edits(first, '09:00', (p) => lifted(p.log, 'w1', 'Squat', 2, 120));
    await edits(second, '10:00', (p) => withoutSet(p.log, 'w1', 'Squat', 1));
    setClock(at('11:00'));
    await settle(first, second);
    expect(weights(first.log, 'w1', 'Squat')).toEqual([100, 120]);
    expect(weights(second.log, 'w1', 'Squat')).toEqual([100, 120]);
    await expectTheSame();
  });
});

describe('one record changed as a whole', () => {
  it('[DATA-009] the later profile wins on both phones', async () => {
    await edits(first, '09:00', () => ({ type: 'profile', patch: { heightCm: 171 } }));
    await edits(second, '10:00', () => ({ type: 'profile', patch: { heightCm: 172 } }));
    setClock(at('11:00'));
    await settle(first, second);
    expect([first.log.profile.heightCm, second.log.profile.heightCm]).toEqual([172, 172]);
    await expectTheSame();
  });
});

describe('a phone that was away', () => {
  const many = (): WorkoutSession[] =>
    Array.from({ length: 130 }, (_, i) =>
      workout(`old-${i}`, new Date(Date.parse('2026-01-01T07:00:00.000Z') + i * 86_400_000).toISOString(), {
        Squat: [60, 70, 80, 90, 100],
        Row: [40, 45, 50, 55, 60],
      }),
    );

  it('[DATA-009] gets everything it missed, more than fits in one answer', async () => {
    setClock(at('09:00'));
    await first.does({ type: 'bulk', add: { sessions: many() } });
    await settle(first, second);
    expect(second.log.sessions).toHaveLength(131);
    expect(second.records('set')).toHaveLength(1305);
    await expectTheSame();
  });

  it('[DATA-009] misses nothing when the signal drops while it is reading', async () => {
    setClock(at('09:00'));
    await first.does({ type: 'bulk', add: { sessions: many() } });
    await first.sync();
    let reads = 0;
    second.network.losesAnswer = (c) => c.method === 'GET' && c.path.startsWith('/v1/entries') && ++reads === 2;
    await second.sync().catch(() => undefined);
    expect(reads).toBeGreaterThanOrEqual(2);
    setClock(at('09:30'));
    await settle(second, first);
    expect(second.records('set')).toHaveLength(1305);
    await expectTheSame();
  });

  it('[DATA-009] a new phone of the same person ends up with the same log', async () => {
    await edits(first, '09:00', () => drink('d1', at('09:00'), 500));
    await settle(first, second);
    setClock(at('10:00'));
    const third = await phoneWithBackup(db);
    await settle(third);
    expect(setsOf(third.log, 'w1')).toEqual(setsOf(first.log, 'w1'));
    expect(waterOn(third.log, DAY)).toBe(500);
  });
});

describe('what this version does not know', () => {
  it('[DATA-009] a field written by a newer app is kept, also when a set beside it is changed here', async () => {
    const set = first.records('set').find((r) => (r.body as { exerciseKey: string; order: number }).order === 0)!;
    const newer = { ...(set.body as object), fromALaterApp: { tempo: '3-1-1' } };
    setClock(at('09:00'));
    const change = { id: `set:${set.id}`, deleted: false, editedAt: at('09:00'), baseVersion: set.version, body: newer };
    const withNewerApp = await newPhone(db);
    await withNewerApp.signIn('000000.test');
    await withNewerApp.network.push(change);
    await settle(first, second);
    await edits(second, '10:00', (p) => lifted(p.log, 'w1', 'Squat', 1, 90));
    await settle(second, first);
    expect(first.records('set').find((r) => r.id === set.id)?.body).toEqual(newer);
    expect(second.records('set').find((r) => r.id === set.id)?.body).toEqual(newer);
  });
});

describe('two phones used at random', () => {
  /** The same "random" numbers on every run. */
  const dice = (seed: number) => () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };

  it.each([1, 2, 3, 4, 5, 6])(
    '[DATA-009] end up the same after 40 changes with signal that comes and goes (run %i)',
    async (run) => {
      const next = dice(run);
      const pick = (n: number) => Math.floor(next() * n);
      for (let i = 0; i < 40; i++) {
        const now = new Date(Date.parse(at('09:00')) + i * 60_000).toISOString();
        setClock(now);
        const phone = [first, second][pick(2)]!;
        const squats = weights(phone.log, 'w1', 'Squat')?.length ?? 0;
        const drinks = phone.log.water;
        const turn = pick(6);
        if (turn === 0) await phone.sync();
        else if (turn === 1 && squats > 0) await phone.does(lifted(phone.log, 'w1', 'Squat', pick(squats), 50 + i));
        else if (turn === 2 && squats > 1) await phone.does(withoutSet(phone.log, 'w1', 'Squat', pick(squats)));
        else if (turn === 3 && drinks.length > 0) await phone.does({ type: 'water/remove', id: drinks[pick(drinks.length)]!.id });
        else if (turn === 4) await phone.does({ type: 'profile', patch: { heightCm: 150 + i } });
        else await phone.does(drink(`d${i}`, now, 100 + i));
      }
      setClock(at('12:00'));
      await settle(first, second);
      await expectTheSame();
    },
  );
});

it('[DATA-009] a phone of somebody else gets nothing of this', async () => {
  const stranger = await newPhone(db);
  await stranger.signIn('000001.test');
  await stranger.answer(true);
  await settle(stranger, first);
  expect([stranger.log.sessions, stranger.records('set')]).toEqual([[], []]);
});
