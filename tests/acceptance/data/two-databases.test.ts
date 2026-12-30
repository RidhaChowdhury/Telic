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
  withNewSet,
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

describe('a set added to a workout that both phones have', () => {
  it('[DATA-009] two phones that each add one without signal both end up with both', async () => {
    await edits(first, '09:00', (p) => withNewSet(p.log, 'w1', 'Squat', 110));
    await edits(second, '10:00', (p) => withNewSet(p.log, 'w1', 'Squat', 120));
    setClock(at('11:00'));
    await settle(first, second);
    // Which of the two comes first is not laid down. It is the same on both phones.
    for (const phone of [first, second])
      expect([...weights(phone.log, 'w1', 'Squat')!].sort((a, b) => a! - b!)).toEqual([100, 100, 100, 110, 120]);
    await expectTheSame();
  });

  it('[DATA-009] comes after the others, and takes the place of none, when the first set was removed before', async () => {
    const session = workout('w2', at('08:30'), { Press: [40, 45, 50] });
    await edits(first, '08:30', () => ({ type: 'session/put', session }));
    await edits(first, '09:00', (p) => withoutSet(p.log, 'w2', 'Press', 0));
    await edits(first, '09:01', (p) => withNewSet(p.log, 'w2', 'Press', 55));
    await first.open();
    expect(weights(first.log, 'w2', 'Press')).toEqual([45, 50, 55]);
    await settle(first, second);
    expect(weights(second.log, 'w2', 'Press')).toEqual([45, 50, 55]);
    await expectTheSame();
  });

  it('[DATA-009] is not mistaken for the last set, which was removed here and changed on the other phone', async () => {
    await edits(first, '09:00', (p) => withoutSet(p.log, 'w1', 'Row', 1));
    await edits(first, '09:01', (p) => withNewSet(p.log, 'w1', 'Row', 70));
    await edits(second, '10:00', (p) => lifted(p.log, 'w1', 'Row', 1, 65));
    setClock(at('11:00'));
    await settle(first, second);
    for (const phone of [first, second])
      expect([...weights(phone.log, 'w1', 'Row')!].sort((a, b) => a! - b!)).toEqual([60, 65, 70]);
    await expectTheSame();
  });

  it('[DATA-009] the sets that were there keep their id and their place number, whatever is removed or added', async () => {
    const named = () =>
      first
        .records('set')
        .filter((s) => s.deleted === 0 && (s.body as { weightKg: number }).weightKg >= 100)
        .map((s) => ({ id: s.id, order: (s.body as { order: number }).order }))
        .sort((a, b) => a.order - b.order);
    const before = named();
    expect(before).toHaveLength(3);
    await edits(first, '09:00', (p) => withoutSet(p.log, 'w1', 'Squat', 0));
    expect(named()).toEqual(before.slice(1));
    await edits(first, '09:01', (p) => withNewSet(p.log, 'w1', 'Squat', 110));
    const after = named();
    expect(after.slice(0, 2)).toEqual(before.slice(1));
    expect(before.map((s) => s.id)).not.toContain(after[2]?.id);
  });
});

describe('a phone with a wrong clock', () => {
  it.each([
    ['made without having seen it', false],
    ['made after reading it', true],
  ])('[DATA-009] an edit from a clock that runs years ahead loses to a later one %s', async (_, seen) => {
    setClock('2031-01-01T00:00:00.000Z');
    await first.does(lifted(first.log, 'w1', 'Squat', 0, 105));
    setClock(at('09:00'));
    await first.sync();
    if (seen) await second.sync();
    await edits(second, '10:00', (p) => lifted(p.log, 'w1', 'Squat', 0, 110));
    setClock(at('11:00'));
    await settle(second, first);
    expect(weights(first.log, 'w1', 'Squat')).toEqual([110, 100, 100]);
    expect(weights(second.log, 'w1', 'Squat')).toEqual([110, 100, 100]);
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

  it('[DATA-009] a new phone of the same person ends up with the same log, and changes nothing on the others', async () => {
    await edits(first, '09:00', () => drink('d1', at('09:00'), 500));
    await first.does(
      { type: 'profile', patch: { heightCm: 171, weightKg: 64, goal: 'gain' } },
      { type: 'prefs', prefs: { ...first.log.prefs, onSkippedWorkout: 'adjust' } },
      { type: 'lifting', patch: { askEffort: !first.log.lifting.askEffort, warmupRestSec: 45 } },
    );
    await settle(first, second);
    const { profile, prefs, lifting } = first.log;
    setClock(at('10:00'));
    const third = await phoneWithBackup(db);
    await settle(third, first, second);
    expect(heldBy(third)).toEqual(heldBy(first));
    expect(waterOn(third.log, DAY)).toBe(500);
    for (const { log } of [first, second, third])
      expect({ profile: log.profile, prefs: log.prefs, lifting: log.lifting }).toEqual({ profile, prefs, lifting });
    await expectTheSame();
  });
});

describe('what this version does not know', () => {
  const setAt = (phone: Phone, id: string) => phone.records('set').find((r) => r.id === id)?.body;

  /** A phone with a newer app adds a field to the first squat at 09:00, and both phones read it. */
  async function withFieldFromANewerApp() {
    const set = first.records('set').find((r) => {
      const { order, weightKg } = r.body as { order: number; weightKg: number };
      return order === 0 && weightKg === 100;
    })!;
    const newer = { ...(set.body as object), fromALaterApp: { tempo: '3-1-1' } };
    setClock(at('09:00'));
    const withNewerApp = await newPhone(db);
    await withNewerApp.signIn('000000.test');
    const change = { id: `set:${set.id}`, deleted: false, editedAt: at('09:00'), baseVersion: set.version, body: newer };
    await withNewerApp.network.push(change);
    await settle(first, second);
    return { id: set.id, newer };
  }

  it('[DATA-009] a field written by a newer app is kept when a set beside it is changed here', async () => {
    const { id, newer } = await withFieldFromANewerApp();
    await edits(second, '10:00', (p) => lifted(p.log, 'w1', 'Squat', 1, 90));
    await settle(second, first);
    expect([setAt(first, id), setAt(second, id)]).toEqual([newer, newer]);
  });

  it('[DATA-009] a field written by a newer app is kept when that same set is changed here', async () => {
    const { id, newer } = await withFieldFromANewerApp();
    await edits(second, '10:00', (p) => lifted(p.log, 'w1', 'Squat', 0, 105));
    await settle(second, first);
    const changed = { ...newer, weightKg: 105 };
    expect([setAt(first, id), setAt(second, id)]).toEqual([changed, changed]);
  });
});

describe('two phones used at random', () => {
  /** The same "random" numbers on every run. */
  const dice = (seed: number) => () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };

  /**
   * What a person would write down with a pen: for each set, drink and height, the last thing done to it on either
   * phone. No weight is used twice, so the weight a phone shows says which set it is.
   */
  class Notebook {
    height = 0;
    readonly drinks = new Map<string, number | null>();
    private readonly sets = new Map<string, number | null>();
    private readonly setWith = new Map<number, string>();

    set(name: string, weight: number) {
      this.sets.set(name, weight);
      this.setWith.set(weight, name);
    }
    change(from: number, to: number) {
      this.set(this.setWith.get(from)!, to);
    }
    remove(weight: number) {
      this.sets.set(this.setWith.get(weight)!, null);
    }
    get weights() {
      return [...this.sets.values()].filter((w) => w !== null).sort((a, b) => a - b);
    }
  }

  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    '[DATA-009] end up the same, with the last change to each thing, after 60 turns with signal that comes and goes (run %i)',
    async (run) => {
      const next = dice(run);
      const pick = (n: number) => Math.floor(next() * n);
      const noted = new Notebook();
      await first.does({ type: 'session/put', session: workout('w2', at('08:30'), { Press: [1, 2, 3] }) });
      [1, 2, 3].forEach((kg) => noted.set(`set ${kg}`, kg));
      await settle(first, second);
      expect(weights(second.log, 'w2', 'Press')).toEqual([1, 2, 3]);

      for (let i = 0; i < 60; i++) {
        const now = new Date(Date.parse(at('09:00')) + i * 60_000).toISOString();
        setClock(now);
        const phone = [first, second][pick(2)]!;
        const sets = weights(phone.log, 'w2', 'Press')!.map(Number);
        // Picked by weight: two sets added on two phones may stand in either order.
        const picked = [...sets].sort((a, b) => a - b)[pick(sets.length)]!;
        const turn = pick(8);
        if (turn <= 1) {
          // No signal, signal but the answer to one call gets lost, or all is well.
          const signal = pick(4);
          const lost = pick(3);
          let calls = 0;
          phone.network.offline = signal === 0;
          phone.network.losesAnswer = () => signal === 1 && calls++ === lost;
          await phone.sync().catch(() => undefined);
          phone.network.offline = false;
          phone.network.losesAnswer = () => false;
        } else if (turn === 2 && sets.length > 0) {
          await phone.does(lifted(phone.log, 'w2', 'Press', sets.indexOf(picked), 50 + i));
          noted.change(picked, 50 + i);
        } else if (turn === 3 && sets.length > 1) {
          await phone.does(withoutSet(phone.log, 'w2', 'Press', sets.indexOf(picked)));
          noted.remove(picked);
        } else if (turn === 4) {
          await phone.does(withNewSet(phone.log, 'w2', 'Press', 50 + i));
          noted.set(`set of turn ${i}`, 50 + i);
        } else if (turn === 5 && phone.log.water.length > 0) {
          const { id } = phone.log.water[pick(phone.log.water.length)]!;
          await phone.does({ type: 'water/remove', id });
          noted.drinks.set(id, null);
        } else if (turn === 6) {
          await phone.does({ type: 'profile', patch: { heightCm: 150 + i } });
          noted.height = 150 + i;
        } else {
          await phone.does(drink(`d${i}`, now, 100 + i));
          noted.drinks.set(`d${i}`, 100 + i);
        }
      }
      setClock(at('12:00'));
      await settle(first, second);
      await expectTheSame();
      expect(
        weights(first.log, 'w2', 'Press')!
          .map(Number)
          .sort((a, b) => a - b),
      ).toEqual(noted.weights);
      expect(new Map(first.log.water.map((w) => [w.id, w.ml]))).toEqual(
        new Map([...noted.drinks].filter(([, ml]) => ml !== null)),
      );
      expect(first.log.profile.heightCm).toBe(noted.height);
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
