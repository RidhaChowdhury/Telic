import type { ConsentKind } from '@/contracts/consent';

import { backupLine } from '../backup';
import {
  BACKUP_KINDS,
  carryWater,
  drinkAt,
  EMPTY_LOG,
  hydrate,
  lastDrinkOn,
  logReducer,
  stateFromEntries,
  syncable,
  waterOn,
  type LogAction,
  type LogState,
} from '../logStore';
import { runSync, SYNC_BATCH, type SyncApi } from '../syncRun';

const DAY = '2026-12-16';
const run = (s: LogState, ...actions: LogAction[]) => actions.reduce(logReducer, s);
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
  const old: LogState = { ...EMPTY_LOG, checks: [check('2026-12-15', 500), check(DAY, 750), check('2026-12-14', 0)] };

  it('becomes one drink for each day, and running it again changes nothing', () => {
    const s = carryWater(old);
    expect([waterOn(s, '2026-12-15'), waterOn(s, DAY)]).toEqual([500, 750]);
    expect(s.water[1]).toEqual({ id: `w${DAY}`, day: DAY, at: `${DAY}T12:00:00.000Z`, ml: 750, vessel: null });
    expect(s.checks.map((c) => c.waterMl)).toEqual([0, 0, 0]);
    expect(Object.keys(s.outbox).sort()).toEqual(['check:2026-12-15', `check:${DAY}`, 'water:w2026-12-15', `water:w${DAY}`]);
    expect(carryWater(s)).toBe(s);
  });

  it('is counted once when the server holds both the old check and the drink', () => {
    const entry = { id: `w${DAY}`, day: DAY, at: `${DAY}T12:00:00.000Z`, ml: 750, vessel: null };
    const s = stateFromEntries([
      { id: `check:${DAY}`, body: check(DAY, 750) },
      { id: `water:w${DAY}`, body: entry },
    ]);
    expect(waterOn(s, DAY)).toBe(750);
    expect(s.checks[0]?.waterMl).toBe(0);
  });

  it('comes back from an old check alone', () => {
    expect(waterOn(stateFromEntries([{ id: `check:${DAY}`, body: check(DAY, 750) }]), DAY)).toBe(750);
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
    const all = ['check:2026-12-16', 'lifting', 'prefs', 'profile', 'water:a'];
    let s = logReducer(used, say(true, 10));
    expect(ids(s)).toEqual(all);
    s = logReducer(s, { type: 'synced', sent: s.outbox, at: '2026-12-16T10:01:00.000Z' });
    expect(ids(s)).toEqual([]);
    s = logReducer(s, say(false, 11));
    expect(Object.keys(s.consentOutbox).sort()).toEqual([...BACKUP_KINDS].sort());
    expect(ids(logReducer(s, say(true, 12)))).toEqual(all);
  });

  it('a second yes does not send what is already there', () => {
    let s = logReducer(used, say(true, 10));
    s = logReducer(s, { type: 'synced', sent: s.outbox, at: '2026-12-16T10:01:00.000Z' });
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
    knownIds: async () => {
      calls.push('ids');
      return [];
    },
    pushChanges: async (changes) => {
      calls.push(`push ${changes.length}`);
      return { accepted: changes.map((c) => c.id), invalid: [] };
    },
    ...over,
  };
  return {
    calls,
    dispatch,
    state: () => state,
    sync: () =>
      runSync(
        () => state,
        dispatch,
        api,
        () => '2026-12-16T12:00:00.000Z',
      ),
  };
}

describe('a sync', () => {
  const many = run(EMPTY_LOG, ...Array.from({ length: SYNC_BATCH + 50 }, (_, i) => drink(`d${i}`, 10)));

  it('makes no call without a yes, or after "Not now"', async () => {
    for (const s of [many, logReducer(many, say(false, 10))]) {
      const p = phone(s);
      await p.sync();
      expect(p.calls).toEqual([]);
      expect(p.state().lastSyncAt).toBeNull();
    }
  });

  it('sends the answer first, then everything', async () => {
    const p = phone(logReducer(many, say(true, 10)));
    await p.sync();
    expect(p.calls).toEqual(['consents true true', `push ${SYNC_BATCH}`, 'push 53']);
    expect(p.state()).toMatchObject({ outbox: {}, consentOutbox: {}, lastSyncAt: '2026-12-16T12:00:00.000Z' });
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
        return { accepted: changes.map((c) => c.id), invalid: [] };
      },
    });
    await p.sync();
    expect(pushed).toEqual([SYNC_BATCH]);
    expect(p.calls).toEqual(['consents true true', 'consents false false']);
    expect(p.state().lastSyncAt).toBeNull();
    expect(p.state().water).toHaveLength(SYNC_BATCH + 50);
  });

  it('keeps what was refused, says no backup happened, and does not go round in circles', async () => {
    const p = phone(run(EMPTY_LOG, drink('a'), say(true, 10, ['food'])), {
      pushChanges: async (changes) => {
        p.calls.push(`push ${changes.length}`);
        return { accepted: [], invalid: changes.map((c) => ({ id: c.id, reason: 'no_consent' })) };
      },
    });
    await p.sync();
    expect(p.calls).toEqual(['consents true true', 'push 1', 'consents true true']);
    expect(ids(p.state())).toEqual(['water:a']);
    expect(p.state().lastSyncAt).toBeNull();
  });

  it('sends a change made while it ran', async () => {
    let once = true;
    const p = phone(run(EMPTY_LOG, drink('a'), say(true, 10, ['food'])), {
      pushChanges: async (changes) => {
        p.calls.push(changes.map((c) => c.id).join());
        if (once) p.dispatch(drink('b'));
        once = false;
        return { accepted: changes.map((c) => c.id), invalid: [] };
      },
    });
    await p.sync();
    expect(p.calls.slice(1)).toEqual(['water:a', 'water:b']);
    expect(p.state().outbox).toEqual({});
  });
});

describe('the backup line', () => {
  const line = (s: LogState, failed = false) => backupLine(s, failed, () => 'today');
  const yes = logReducer(EMPTY_LOG, say(true, 10));
  const done: LogState = { ...yes, outbox: {}, consentOutbox: {}, lastSyncAt: '2026-12-16T12:00:00.000Z' };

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
