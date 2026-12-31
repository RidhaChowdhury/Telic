import { DEFAULT_PROFILE, type FoodItem } from '@/domain/log';

import type { Program } from '@/domain/lifting';

import { logEdits } from '../logActions';
import { EMPTY_LOG, hydrate, logReducer, pendingChanges, recentFoods, type LogState, type Page } from '../logStore';

const item = (key: string, kcal = 100): FoodItem => ({
  key,
  name: key,
  brand: null,
  servingLabel: '1 serving',
  perServing: { kcal, proteinG: 10, carbsG: null, fatG: null },
  barcode: null,
});

const waiting = (s: LogState) =>
  pendingChanges(s)
    .map((c) => c.id)
    .sort();
/** As a phone that asks the server for everything. */
const restored = (entries: readonly { id: string; body: unknown }[], from = EMPTY_LOG) => {
  const at = '2026-12-20T12:00:00.000Z';
  const held: Page = { entries: entries.map((e) => ({ ...e, updatedAt: at, version: 1 })), deleted: [], cursor: '9' };
  return logReducer(from, { type: 'restore', held, at });
};
/** The server took everything that waited. */
const backedUp = (s: LogState) => {
  const sent = pendingChanges(s).map(({ id, body }) => ({ id, body, mark: s.marks[id]! }));
  return logReducer(s, { type: 'synced', sent, accepted: sent.map((c) => c.id), at: '2026-12-16T08:01:00Z' });
};

const add = (s: LogState, id: string, key: string, at: string) =>
  logReducer(s, {
    type: 'food/add',
    entry: { id, day: at.slice(0, 10), at, meal: 'lunch', item: item(key), quantity: 1, source: 'search' },
  });

describe('log store', () => {
  it('syncs routines and programs, and a removed routine leaves its program', () => {
    const program: Program = {
      id: 'p',
      name: 'Split',
      kind: 'block',
      days: ['a', null, 'b', 'c'],
      position: 2,
      lastDay: null,
      block: { weeks: 6, week: 2, done: [0, 2] },
    };
    const routines = ['a', 'b', 'c'].map((id, order) => ({ id, name: id, order, exercises: [] }));
    let s = logReducer(EMPTY_LOG, {
      type: 'bulk',
      add: { routines, programs: [program] },
      lifting: { seeded: true, activeProgramId: 'p' },
    });
    expect(waiting(s)).toEqual(['lifting', 'program:p', 'routine:a', 'routine:b', 'routine:c']);
    s = logReducer(backedUp(s), { type: 'routine/remove', id: 'a' });
    expect(s.programs[0]).toMatchObject({ days: [null, 'b', 'c'], position: 1, block: { done: [1] } });
    expect(Object.fromEntries(pendingChanges(s).map((c) => [c.id, c.deleted]))).toEqual({
      'routine:a': true,
      'program:p': false,
    });
    const back = restored(pendingChanges(s, ['program:p', 'routine:b', 'lifting']));
    expect(back.programs).toEqual(s.programs);
    expect(back.lifting.activeProgramId).toBe('p');
  });
  it('ends the block week when the last routine left to do is deleted', () => {
    const routines = ['a', 'b'].map((id, order) => ({ id, name: id, order, exercises: [] }));
    const program = {
      id: 'p',
      name: 'P',
      kind: 'block' as const,
      days: ['a', 'b'],
      position: 0,
      lastDay: null,
      block: { weeks: 6, week: 2, done: [0] },
    };
    const s = logReducer(logReducer(EMPTY_LOG, { type: 'bulk', add: { routines, programs: [program] } }), {
      type: 'routine/remove',
      id: 'b',
    });
    expect(s.programs[0]).toMatchObject({ days: ['a'], block: { week: 3, done: [] } });
  });
  it('queues every change for sync and keeps a change made mid-sync', () => {
    let s = add(EMPTY_LOG, 'a', 'oats', '2026-12-16T08:00:00Z');
    const sent = pendingChanges(s).map(({ id, body }) => ({ id, body, mark: s.marks[id]! }));
    s = logReducer(s, { type: 'profile', patch: { goal: 'lose' } });
    // The food entry is edited again (here: removed) before the server answers.
    s = logReducer(s, { type: 'food/remove', id: 'a' });
    s = logReducer(s, { type: 'synced', sent, accepted: ['food:a'], versions: { 'food:a': 1 }, at: '2026-12-16T08:01:00Z' });
    expect(waiting(s)).toEqual(['food:a', 'profile']);
    const del = pendingChanges(s).find((c) => c.id === 'food:a');
    expect(del).toMatchObject({ deleted: true, baseVersion: 1 });
  });

  it('lists recent foods newest first without duplicates', () => {
    let s = add(EMPTY_LOG, 'a', 'oats', '2026-12-15T08:00:00Z');
    s = add(s, 'b', 'eggs', '2026-12-16T08:00:00Z');
    s = add(s, 'c', 'oats', '2026-12-16T09:00:00Z');
    expect(recentFoods(s).map((f) => f.key)).toEqual(['oats', 'eggs']);
  });

  it('keeps one recovery check per day', () => {
    let s = logReducer(EMPTY_LOG, { type: 'check/put', check: { day: '2026-12-16', viewedAt: null, feel: 2, waterMl: 0 } });
    s = logReducer(s, { type: 'check/put', check: { day: '2026-12-16', viewedAt: null, feel: 4, waterMl: 250 } });
    expect(s.checks.length).toBe(1);
    expect(s.checks[0]?.feel).toBe(4);
  });

  it('fills fields missing from older saved state', () => {
    const s = hydrate({ profile: { goal: 'gain' }, outbox: ['old'] });
    expect(s.profile.goal).toBe('gain');
    expect(s.profile.weightUnit).toBe(DEFAULT_PROFILE.weightUnit);
    // The list said nothing that can be trusted, so the profile counts as older than any other copy.
    expect(pendingChanges(s)).toEqual([expect.objectContaining({ id: 'profile', editedAt: '1970-01-01T00:00:00.000Z' })]);
    expect(hydrate(null)).toEqual(EMPTY_LOG);
  });
});

describe('restore from the server', () => {
  it('rebuilds profile, food, sessions and checks from synced entries', () => {
    const s = restored([
      { id: 'profile', body: { weightKg: 90, goal: 'gain' } },
      { id: 'food:a1', body: { id: 'a1', day: '2026-12-20' } },
      { id: 'session:s1', body: { id: 's1', day: '2026-12-20', startedAt: '2026-12-20T10:00:00.000Z', exercises: [] } },
      { id: 'check:2026-12-20', body: { day: '2026-12-20', feel: 4, waterMl: 0 } },
    ]);
    expect(s.profile.weightKg).toBe(90);
    expect(s.profile.goal).toBe('gain');
    expect(s.profile.weightUnit).toBe('lb');
    expect(s.food).toHaveLength(1);
    expect(s.sessions).toHaveLength(1);
    expect(s.checks).toHaveLength(1);
    expect(waiting(s)).toEqual([]);
  });
});

describe('a change to a recovery check', () => {
  it('keeps what the change does not name', () => {
    let s = EMPTY_LOG;
    const edits = logEdits(
      (a) => {
        s = logReducer(s, a);
      },
      () => s,
    );
    edits.putCheck({ feel: 4 }, '2026-12-16');
    edits.putCheck({ viewedAt: '2026-12-16T07:00:00.000Z' }, '2026-12-16');
    expect(s.checks).toEqual([{ day: '2026-12-16', viewedAt: '2026-12-16T07:00:00.000Z', feel: 4, waterMl: 0 }]);
    edits.putCheck({ feel: 2 }, '2026-12-16');
    expect(s.checks).toEqual([{ day: '2026-12-16', viewedAt: '2026-12-16T07:00:00.000Z', feel: 2, waterMl: 0 }]);
  });
});
