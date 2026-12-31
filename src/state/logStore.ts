import type { z } from 'zod';

import type { Consent, ConsentKind } from '@/contracts/consent';
import { placeSets } from '@/contracts/sessionParts';
import {
  bodyReader,
  idParts,
  isList,
  isSingle,
  LONG_AGO,
  setIds,
  setsWith,
  wasShared,
  withBodies,
  type Change,
  type Entitlement,
  type LogState,
  type Mark,
  type WaterEntry,
} from '@/data/logModel';
import {
  editTime,
  sameContent,
  type CoachPrefs,
  type FoodEntry,
  type Profile,
  type RecoveryCheck,
  type WorkoutSession,
} from '@/domain/log';
import { removeDay } from '@/domain/lifting/programEdit';
import type { Exercise, LiftingSettings, Program, Routine } from '@/domain/lifting/types';

import { answered, consentsSynced, received, synced, type Page, type Pushed } from './serverMerge';

/**
 * Every change to the log, as a pure reducer so it can be tested without React. LogContext.tsx holds the result in the
 * store, saves it and syncs it. This file is the whole face of the log for tests and for `state`: what it is made of is
 * in src/data/logModel.ts, what the server says in serverMerge.ts, what is sent in outgoing.ts, and what is read out of
 * it in food.ts, water.ts and training.ts.
 */
export {
  bodyReader,
  EMPTY_LOG,
  hydrate,
  idParts,
  withBodies,
  type Answer,
  type Consents,
  type Entitlement,
  type LogState,
  type Mark,
  type WaterEntry,
} from '@/data/logModel';
export { foodOn, recentFoods } from './food';
export * from './outgoing';
export { yesAgain, type Page, type Pushed } from './serverMerge';
export { activeProgram, checkOn, openSession } from './training';
export { drinkAt, lastDrinkOn, waterOn } from './water';

export type LogAction =
  | { type: 'load'; state: LogState }
  | { type: 'profile'; patch: Partial<Profile> }
  | { type: 'prefs'; prefs: CoachPrefs }
  | { type: 'food/add'; entry: FoodEntry }
  | { type: 'food/remove'; id: string }
  | { type: 'water/add'; entry: WaterEntry }
  | { type: 'water/remove'; id: string }
  | { type: 'session/put'; session: WorkoutSession }
  | { type: 'session/remove'; id: string }
  | { type: 'check/put'; check: RecoveryCheck }
  | { type: 'routine/put'; routine: Routine }
  | { type: 'routine/remove'; id: string }
  | { type: 'program/put'; program: Program }
  | { type: 'program/remove'; id: string }
  | { type: 'exercise/put'; exercise: Exercise }
  | { type: 'lifting'; patch: Partial<LiftingSettings> }
  /** Several records at once: the starter split, or an import. Records with a known id are replaced. */
  | {
      type: 'bulk';
      add: Partial<Pick<LogState, 'sessions' | 'routines' | 'programs' | 'customExercises'>>;
      lifting?: Partial<LiftingSettings>;
    }
  | { type: 'entitlement'; value: Entitlement }
  /** Records no list holds, by sync id: a goal, the week, the food target. One without a body is removed. */
  | { type: 'records/put'; bodies: Readonly<Record<string, unknown>> }
  /** The server's answer to what was sent. With nothing sent: there was nothing left to send. */
  | ({ type: 'synced'; at: string } & Partial<Pushed>)
  /** A page of what changed on the server, for a phone that has a yes. */
  | { type: 'pulled'; page: Page }
  | { type: 'consent'; kinds: readonly ConsentKind[]; granted: boolean; at: string; wording: string }
  /** The server has these answers. `answers` is what it holds now, which a newer no from another phone may have changed. */
  | {
      type: 'consents/synced';
      sent: Readonly<Record<string, number>>;
      answers: readonly z.infer<typeof Consent>[];
      /** Everything the server holds. Needed when `yesAgain` names a kind. */
      held?: Page;
    }
  /** What the server keeps of this person, before a yes. Added to what is here, never in place of it. */
  | { type: 'restore'; held: Page; at: string }
  /** The server says it has no yes for these kinds, so tell it again. */
  | { type: 'consents/again'; kinds: readonly ConsentKind[] };

const isPlaced = (kind: string) => isSingle(kind) || isList(kind) || kind === 'session' || kind === 'set';

type OwnReducer = 'records/put' | 'load' | 'restore' | 'entitlement' | 'synced' | 'pulled' | 'consent' | 'consents/synced' | 'consents/again';

/** The time is the phone's own, or the test's. An edit is worth as much as its time says. */
export function logReducer(s: LogState, a: LogAction, now: string = new Date().toISOString()): LogState {
  switch (a.type) {
    case 'load':
      return a.state;
    case 'entitlement':
      return { ...s, entitlement: a.value };
    case 'restore': {
      const next = received(s, a.held, now, true);
      // The server holds a copy, so the backup line must not say that everything is only on this iPhone.
      return { ...next, rev: s.rev + 1, lastSyncAt: a.held.entries.length > 0 ? a.at : s.lastSyncAt };
    }
    case 'pulled':
      return received(s, a.page, now, false);
    case 'synced':
      return synced(s, a, now);
    case 'consent':
      return answered(s, a);
    case 'consents/synced':
      return consentsSynced(s, a, now);
    case 'consents/again': {
      const waiting = Object.fromEntries(a.kinds.filter((k) => s.consents[k]).map((k) => [k, s.rev]));
      return { ...s, consentOutbox: { ...waiting, ...s.consentOutbox } };
    }
    case 'records/put': {
      // What has a list or a place of its own is changed by its own action, which knows what else moves with it.
      const ids = Object.keys(a.bodies).filter((id) => !isPlaced(idParts(id)[0]));
      return marked(s, withBodies(s, new Map(ids.map((id) => [id, a.bodies[id]]))), ids, now);
    }
    default: {
      const [next, ids] = apply(s, a);
      return marked(s, { ...s, ...next }, ids, now);
    }
  }
}

/** Notes the edit on each record that is not what it was. Every edit made on this phone gets its time here. */
function marked(s: LogState, next: LogState, ids: readonly string[], now: string): LogState {
  // A set comes with its workout, so only those are taken apart. Two years of them for every set ticked is slow.
  const named = new Set(ids);
  const only = (x: LogState) => ({ ...x, sessions: x.sessions.filter(({ id }) => named.has(`session:${id}`)) });
  const [was, is] = [bodyReader(only(s)), bodyReader(only(next))];
  const marks: Record<string, Mark> = { ...s.marks };
  const bases: Record<string, unknown> = { ...s.bases };
  const loose: Record<string, unknown> = { ...next.loose };
  for (const id of named) {
    const mark = marks[id];
    const [before, after] = [was(id), is(id)];
    const [kind, key] = idParts(id);
    // Removed is noted also for what was not here: the server may hold it, such as a drink from an old count.
    if (after === undefined ? mark?.deleted : !mark?.deleted && sameContent(before, after)) continue;
    if (isSingle(kind) && !bases[id] && wasShared(mark, s.lastSyncAt))
      bases[id] = { body: before, at: mark?.editedAt ?? LONG_AGO };
    marks[id] = {
      version: mark?.version ?? 0,
      editedAt: editTime(now, mark?.editedAt),
      dirty: true,
      deleted: after === undefined,
      refused: null,
    };
    if (kind !== 'session' || after !== undefined) continue;
    // A workout takes its sets along, here and on the server. What it leaves behind is its own id.
    for (const set of setsWith(s, key)) {
      delete marks[set];
      delete loose[set];
    }
  }
  return { ...next, rev: s.rev + 1, marks, bases, loose };
}

/** Replace records with the same id, add the rest. */
function upsert<T extends { readonly id: string }>(list: readonly T[], items: readonly T[]): readonly T[] {
  if (items.length === 0) return list;
  const incoming = new Map(items.map((x) => [x.id, x]));
  const kept = list.map((x) => {
    const next = incoming.get(x.id);
    incoming.delete(x.id);
    return next ?? x;
  });
  return [...kept, ...incoming.values()];
}

/** Workouts with a name on every lift and set. The ids are those of the workouts and of all sets they have or had. */
function putSessions(s: LogState, sessions: readonly WorkoutSession[]): [Pick<Change, 'sessions'>, readonly string[]] {
  const before = new Map(s.sessions.map((x) => [x.id, x]));
  const placed = sessions.map((x) => placeSets(x, before.get(x.id) ?? null, newId) as WorkoutSession);
  const ids = placed.flatMap((x) => {
    const was = before.get(x.id);
    return [`session:${x.id}`, ...setIds(x), ...(was ? setIds(was) : [])];
  });
  return [{ sessions: upsert(s.sessions, placed) }, ids];
}

/** What an edit makes of the log, and the ids it may have changed. `marked` finds out which of them did. */
function apply(s: LogState, a: Exclude<LogAction, { type: OwnReducer }>): [Partial<Change>, readonly string[]] {
  switch (a.type) {
    case 'profile':
      return [{ profile: { ...s.profile, ...a.patch } }, ['profile']];
    case 'prefs':
      return [{ prefs: a.prefs }, ['prefs']];
    case 'food/add':
      return [{ food: upsert(s.food, [a.entry]) }, [`food:${a.entry.id}`]];
    case 'food/remove':
      return [{ food: s.food.filter((f) => f.id !== a.id) }, [`food:${a.id}`]];
    case 'water/add':
      return [{ water: upsert(s.water, [a.entry]) }, [`water:${a.entry.id}`]];
    case 'water/remove':
      return [{ water: s.water.filter((w) => w.id !== a.id) }, [`water:${a.id}`]];
    case 'session/put':
      return putSessions(s, [a.session]);
    case 'session/remove':
      return [{ sessions: s.sessions.filter((x) => x.id !== a.id) }, [`session:${a.id}`]];
    case 'check/put':
      return [{ checks: [...s.checks.filter((c) => c.day !== a.check.day), a.check] }, [`check:${a.check.day}`]];
    case 'routine/put':
      return [{ routines: upsert(s.routines, [a.routine]) }, [`routine:${a.routine.id}`]];
    case 'routine/remove': {
      // Take the routine out of every program too, so no day points at nothing.
      const touched = s.programs.filter((p) => p.days.includes(a.id));
      const programs = s.programs.map((p) =>
        touched.includes(p) ? p.days.reduceRight((q, d, i) => (d === a.id ? removeDay(q, i) : q), p) : p,
      );
      return [
        { routines: s.routines.filter((r) => r.id !== a.id), programs },
        [`routine:${a.id}`, ...touched.map((p) => `program:${p.id}`)],
      ];
    }
    case 'program/put':
      return [{ programs: upsert(s.programs, [a.program]) }, [`program:${a.program.id}`]];
    case 'program/remove':
      return [{ programs: s.programs.filter((p) => p.id !== a.id) }, [`program:${a.id}`]];
    case 'exercise/put':
      return [{ customExercises: upsert(s.customExercises, [a.exercise]) }, [`exercise:${a.exercise.id}`]];
    case 'lifting':
      return [{ lifting: { ...s.lifting, ...a.patch } }, ['lifting']];
    case 'bulk': {
      const { sessions = [], routines = [], programs = [], customExercises = [] } = a.add;
      const [workouts, parts] = putSessions(s, sessions);
      return [
        {
          ...workouts,
          routines: upsert(s.routines, routines),
          programs: upsert(s.programs, programs),
          customExercises: upsert(s.customExercises, customExercises),
          lifting: a.lifting ? { ...s.lifting, ...a.lifting } : s.lifting,
        },
        [
          ...parts,
          ...routines.map((x) => `routine:${x.id}`),
          ...programs.map((x) => `program:${x.id}`),
          ...customExercises.map((x) => `exercise:${x.id}`),
          ...(a.lifting ? ['lifting'] : []),
        ],
      ];
    }
  }
}

let counter = 0;
export const newId = () => `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;
