import type { ConsentKind } from '@/contracts/consent';

import { backupLine } from '../backup';
import {
  BACKUP_KINDS,
  drinkAt,
  EMPTY_LOG,
  hydrate,
  lastDrinkOn,
  logReducer,
  pendingChanges,
  refusedLine,
  syncable,
  waterOn,
  type LogAction,
  type LogState,
} from '../logStore';
import { runSync, SYNC_BATCH, type SyncApi } from '../syncRun';

const DAY = '2026-12-16';
const run = (s: LogState, ...actions: LogAction[]) => actions.reduce((x, a) => logReducer(x, a), s);
const drink = (id: string, ml = 250, day = DAY): LogAction => ({
  type: 'water/add',
  entry: { id, day, at: `${day}T10:00:00.000Z`, ml, vessel: null },
});
const check = (day: string, waterMl: number) => ({ day, viewedAt: null, feel: 4, waterMl });
const say = (granted: boolean, hour: number, kinds: readonly ConsentKind[] = BACKUP_KINDS): LogAction => ({
  type: 'consent',
  kinds,
  granted,
  at: `2026-12-16T${hour}:00:00.000Z`,
  wording: '2026-12-30',
});
const ids = (s: LogState) =>
  syncable(s)
    .map((c) => c.id)
    .sort();

/** The server took everything that waited. */
const taken = (s: LogState): LogAction => {
  const sent = syncable(s).map(({ id, body }) => ({ id, body, mark: s.marks[id]! }));
  return { type: 'synced', sent, accepted: sent.map((c) => c.id), at: '2026-12-16T10:01:00.000Z' };
};
const restored = (...entries: { id: string; body: unknown }[]) => {
  const page = entries.map((e) => ({ ...e, updatedAt: `${DAY}T13:00:00.000Z`, version: 1 }));
  return logReducer(EMPTY_LOG, {
    type: 'restore',
    held: { entries: page, deleted: [], cursor: '9' },
    at: `${DAY}T14:00:00.000Z`,
  });
};

describe('a drink taken now', () => {
  it('goes to the day it is where the person is, not to the one in London', () => {
    // 9 PM on December 16 in Houston. The tests run on UTC, so the phone's own calendar is put in by hand.
    const now = new Date('2026-12-17T03:00:00.000Z');
    Object.assign(now, { getFullYear: () => 2026, getMonth: () => 11, getDate: () => 16 });
    expect(drinkAt(now, 250, 'a')).toEqual({ id: 'a', day: DAY, at: '2026-12-17T03:00:00.000Z', ml: 250, vessel: null });
  });

  it('is the one Undo takes away, and one from another day never is', () => {
    const s = run(EMPTY_LOG, drink('a'), drink('b'), drink('old', 250, '2026-12-15'));
    expect(lastDrinkOn(s, DAY)?.id).toBe('b');
    expect(lastDrinkOn(s, '2026-12-14')).toBeNull();
  });
});

describe('water counted by an older build', () => {
  const old = { checks: [check('2026-12-15', 500), check(DAY, 750), check('2026-12-14', 0)], outbox: {} };

  it('becomes one drink for each day, and running it again changes nothing', () => {
    const s = hydrate(old);
    expect([waterOn(s, '2026-12-15'), waterOn(s, DAY)]).toEqual([500, 750]);
    expect(s.water[1]).toEqual({ id: `w${DAY}`, day: DAY, at: `${DAY}T12:00:00.000Z`, ml: 750, vessel: null });
    expect(s.checks.map((c) => c.waterMl)).toEqual([0, 0, 0]);
    expect(
      pendingChanges(s)
        .map((c) => c.id)
        .sort(),
    ).toEqual(['check:2026-12-14', 'check:2026-12-15', `check:${DAY}`, 'water:w2026-12-15', `water:w${DAY}`]);
    expect(hydrate(s)).toEqual(s);
  });

  it('is counted once when the server holds both the old check and the drink', () => {
    const entry = { id: `w${DAY}`, day: DAY, at: `${DAY}T12:00:00.000Z`, ml: 750, vessel: null };
    const s = restored({ id: `check:${DAY}`, body: check(DAY, 750) }, { id: `water:w${DAY}`, body: entry });
    expect(waterOn(s, DAY)).toBe(750);
    expect(s.checks[0]?.waterMl).toBe(0);
  });

  it('comes back from an old check alone', () => {
    expect(waterOn(restored({ id: `check:${DAY}`, body: check(DAY, 750) }), DAY)).toBe(750);
  });
});

describe('drinks', () => {
  it('are removed one at a time', () => {
    const s = run(EMPTY_LOG, drink('a'), drink('b', 300));
    expect(waterOn(logReducer(s, { type: 'water/remove', id: 'b' }), DAY)).toBe(250);
  });
});

describe('yes and no', () => {
  const used = run(EMPTY_LOG, drink('a'), { type: 'check/put', check: check(DAY, 0) });

  it('"Not now" on a phone that never agreed leaves nothing to tell the server', () => {
    const s = logReducer(used, say(false, 10));
    expect(s.consentOutbox).toEqual({});
    expect(s.consents.food?.granted).toBe(false);
  });

  it('a yes sends everything again, also after a no that deleted it', () => {
    // The profile, prefs and lifting settings were never changed, so there is nothing of them to send.
    const all = ['check:2026-12-16', 'water:a'];
    let s = logReducer(used, say(true, 10));
    expect(ids(s)).toEqual(all);
    s = logReducer(s, taken(s));
    expect(ids(s)).toEqual([]);
    s = logReducer(s, say(false, 11));
    expect(Object.keys(s.consentOutbox).sort()).toEqual([...BACKUP_KINDS].sort());
    expect(ids(logReducer(s, say(true, 12)))).toEqual(all);
  });

  it('a second yes does not send what is already there', () => {
    let s = logReducer(used, say(true, 10));
    s = logReducer(s, taken(s));
    expect(ids(logReducer(s, say(true, 11)))).toEqual([]);
  });

  it('takes over a no from another phone, but not a yes', () => {
    const s = logReducer(used, say(true, 10));
    const answers = [
      { kind: 'food' as const, granted: false, at: '2026-12-16T11:00:00.000Z', wording: 'x' },
      { kind: 'coach' as const, granted: true, at: '2026-12-16T11:00:00.000Z', wording: 'x' },
    ];
    const after = logReducer(s, { type: 'consents/synced', sent: s.consentOutbox, answers });
    expect([after.consents.food?.granted, after.consents.body?.granted, after.consents.coach]).toEqual([false, true, undefined]);
  });
});

/** Every clock stands on noon of that day. */
beforeEach(() => jest.useFakeTimers({ now: new Date(`${DAY}T12:00:00.000Z`) }));
afterEach(() => jest.useRealTimers());

const took = (changes: readonly { id: string }[]) => ({
  accepted: changes.map((c) => c.id),
  versions: {},
  stale: [],
  invalid: [],
});

/** Stands in for the server: keeps every call, and takes what it has a yes for. */
function phone(start: LogState, over: Partial<SyncApi> = {}) {
  let state = start;
  const calls: string[] = [];
  const dispatch = (a: LogAction) => {
    state = logReducer(state, a);
  };
  const api: SyncApi = {
    putConsents: async (rows, mayRegister) => {
      calls.push(`consents ${rows.every((r) => r.granted)} ${mayRegister}`);
      return rows;
    },
    getConsents: async () => {
      calls.push('ask');
      return [];
    },
    pullEntries: async (since) => {
      calls.push(`read ${since}`);
      return { entries: [], deleted: [], cursor: since, more: false };
    },
    pushChanges: async (changes) => {
      calls.push(`push ${changes.length}`);
      return took(changes);
    },
    ...over,
  };
  return {
    calls,
    dispatch,
    state: () => state,
    sync: () => runSync(() => state, dispatch, api),
  };
}

describe('a sync', () => {
  let many: LogState;
  beforeEach(() => {
    many = run(EMPTY_LOG, ...Array.from({ length: SYNC_BATCH + 50 }, (_, i) => drink(`d${i}`, 10)));
  });

  it('makes no call without a yes, or after "Not now"', async () => {
    for (const s of [many, logReducer(many, say(false, 10))]) {
      const p = phone(s);
      await p.sync();
      expect(p.calls).toEqual([]);
      expect(p.state().lastSyncAt).toBeNull();
    }
  });

  it('sends the answer first, then reads, then sends everything', async () => {
    const p = phone(logReducer(many, say(true, 10)));
    await p.sync();
    expect(p.calls).toEqual(['consents true true', 'read 0', `push ${SYNC_BATCH}`, 'push 50']);
    expect(pendingChanges(p.state())).toEqual([]);
    expect(p.state()).toMatchObject({ consentOutbox: {}, lastSyncAt: '2026-12-16T12:00:00.000Z' });
  });

  it('sends no records when the answer did not arrive', async () => {
    const pushChanges = jest.fn();
    const p = phone(logReducer(many, say(true, 10)), { putConsents: () => Promise.reject(new Error('offline')), pushChanges });
    await expect(p.sync()).rejects.toThrow('offline');
    expect(pushChanges).not.toHaveBeenCalled();
    expect(Object.keys(p.state().consentOutbox)).toHaveLength(4);
  });

  it('a no between two batches stops the rest and is sent, without making the phone known', async () => {
    const pushed: number[] = [];
    const p = phone(logReducer(many, say(true, 10)), {
      pushChanges: async (changes) => {
        pushed.push(changes.length);
        p.dispatch(say(false, 11));
        return took(changes);
      },
    });
    await p.sync();
    expect(pushed).toEqual([SYNC_BATCH]);
    expect(p.calls).toEqual(['consents true true', 'read 0', 'consents false false']);
    expect(p.state().lastSyncAt).toBeNull();
    expect(p.state().water).toHaveLength(SYNC_BATCH + 50);
  });

  it('keeps what was refused, says no backup happened, and does not go round in circles', async () => {
    const p = phone(run(EMPTY_LOG, drink('a'), say(true, 10, ['food'])), {
      pushChanges: async (changes) => {
        p.calls.push(`push ${changes.length}`);
        return { ...took([]), invalid: changes.map((c) => ({ id: c.id, reason: 'no_consent' })) };
      },
    });
    await p.sync();
    // Once more after the yes was told again, and then no more.
    expect(p.calls).toEqual(['consents true true', 'read 0', 'push 1', 'consents true true', 'push 1']);
    await p.sync();
    expect(p.calls.slice(5)).toEqual(['ask', 'read 0']);
    expect(ids(p.state())).toEqual(['water:a']);
    expect(p.state().lastSyncAt).toBeNull();
  });

  it('says what is too large, sends the rest, and does not call it backed up', async () => {
    const routine = { id: 'r', name: 'Everything', order: 0, exercises: [] };
    const p = phone(run(EMPTY_LOG, drink('a'), { type: 'routine/put', routine }, say(true, 10)), {
      pushChanges: async (changes) => {
        const [big, rest] = [changes.filter((c) => c.id === 'routine:r'), changes.filter((c) => c.id !== 'routine:r')];
        return { ...took(rest), invalid: big.map((c) => ({ id: c.id, reason: 'too_large' })) };
      },
    });
    expect(refusedLine(p.state())).toBeNull();
    await p.sync();
    expect(refusedLine(p.state())).toBe('A routine, Everything, is too large to back up. It is only on this iPhone.');
    expect(backupLine(p.state(), false, () => 'today')).not.toMatch(/^Backed up/);
    p.dispatch({ type: 'routine/put', routine: { ...routine, name: 'Less' } });
    expect(refusedLine(p.state())).toBeNull();
    p.dispatch(drink('b'));
    expect(ids(p.state())).toEqual(['routine:r', 'water:b']);
  });

  it('sends a change made while it ran', async () => {
    let once = true;
    const p = phone(run(EMPTY_LOG, drink('a'), say(true, 10, ['food'])), {
      pushChanges: async (changes) => {
        p.calls.push(changes.map((c) => c.id).join());
        if (once) p.dispatch(drink('b'));
        once = false;
        return took(changes);
      },
    });
    await p.sync();
    expect(p.calls.slice(2)).toEqual(['water:a', 'water:b']);
    expect(pendingChanges(p.state())).toEqual([]);
  });
});

describe('the backup line', () => {
  const line = (s: LogState, failed = false) => backupLine(s, failed, () => 'today');
  const yes = logReducer(EMPTY_LOG, say(true, 10));
  const done: LogState = { ...yes, consentOutbox: {}, lastSyncAt: '2026-12-16T12:00:00.000Z' };

  it('says what is true', () => {
    expect(line(EMPTY_LOG)).toBe('Not backed up. Everything is on this iPhone.');
    expect(line(logReducer(EMPTY_LOG, say(false, 10)), true)).toBe('Not backed up. Everything is on this iPhone.');
    expect(line(hydrate({ lastSyncAt: '2026-12-16T12:00:00.000Z' }))).toBe(
      "Not backed up. Everything is on this iPhone. A copy may still be on Telic's server.",
    );
    expect(line(yes)).toBe('Waiting to back up.');
    expect(line(yes, true)).toBe('Backup did not go through. Telic tries again by itself.');
    expect(line(done)).toBe('Backed up. Last backup today.');
    expect(line(run(done, drink('a')))).toBe('Waiting to back up.');
  });

  it('names a refused record once nothing else waits, and never says it is backed up', () => {
    const sent = run(done, drink('a'));
    const invalid = syncable(sent).map((c) => ({ id: c.id, body: c.body, mark: sent.marks[c.id]! }));
    const refused = run(sent, {
      type: 'synced',
      sent: invalid,
      accepted: [],
      invalid: [{ id: 'water:a', reason: 'too_large' }],
      at: '2026-12-16T12:00:00.000Z',
    });
    const words = 'A drink is too large to back up. It is only on this iPhone.';
    expect(line(refused)).toBe(words);
    expect(line({ ...refused, lastSyncAt: null })).toBe(words);
    expect(line(refused, true)).toBe('Backup did not go through. Telic tries again by itself.');
    // Something else is still on its way, a record or an answer: that comes first.
    expect(line(run(refused, drink('b')))).toBe('Waiting to back up.');
    expect(line({ ...refused, consentOutbox: { food: 1 } })).toBe('Waiting to back up.');
  });

  it('waits until the first backup went through', () => {
    expect(line({ ...done, lastSyncAt: null })).toBe('Waiting to back up.');
  });

  it('after stopping, names the copy until the server has the no', () => {
    const s = logReducer(done, say(false, 11));
    expect(line(s)).toMatch(/A copy may still be/);
    expect(line(logReducer(s, { type: 'consents/synced', sent: s.consentOutbox, answers: [] }))).toBe(
      'Not backed up. Everything is on this iPhone.',
    );
  });

  it('after a no the server did not follow, still names the copy', () => {
    const s = logReducer(done, say(false, 11));
    const theirs = { kind: 'food', granted: true, at: '2026-12-16T11:05:00.000Z', wording: '2026-12-30' } as const;
    expect(line(logReducer(s, { type: 'consents/synced', sent: s.consentOutbox, answers: [theirs] }))).toMatch(
      /A copy may still be/,
    );
  });
});
