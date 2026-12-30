import type { z } from 'zod';

import type { Consent, ConsentKind } from '@/contracts/consent';
import type { WaterEntry as WaterRecord } from '@/contracts/entities/food';
import { readSyncId, RECORDS, type Kind } from '@/contracts/records';
import { dayKey } from '@/domain/dates';
import {
  DEFAULT_PREFS,
  DEFAULT_PROFILE,
  type CoachPrefs,
  type FoodEntry,
  type FoodItem,
  type Profile,
  type RecoveryCheck,
  type WorkoutSession,
} from '@/domain/log';
import { removeDay } from '@/domain/lifting/programEdit';
import { DEFAULT_LIFTING, type Exercise, type LiftingSettings, type Program, type Routine } from '@/domain/lifting/types';
import type { DayKey } from '@/domain/types';

/**
 * Everything the user logs in Telic, as one serialisable object. Pure reducer
 * so it can be tested without React; LogContext.tsx persists it and syncs it.
 */
export type Entitlement = 'free' | 'pro';

export type WaterEntry = Readonly<z.infer<typeof WaterRecord>>;

/** What the person said, when, and which text they were shown. */
export type Answer = Readonly<Omit<z.infer<typeof Consent>, 'kind'>>;
export type Consents = Readonly<Partial<Record<ConsentKind, Answer>>>;

export interface LogState {
  readonly version: 1;
  readonly profile: Profile;
  readonly prefs: CoachPrefs;
  readonly food: readonly FoodEntry[];
  /** Every drink, in the order it was added. The day's total is `waterOn`. */
  readonly water: readonly WaterEntry[];
  readonly sessions: readonly WorkoutSession[];
  readonly checks: readonly RecoveryCheck[];
  readonly routines: readonly Routine[];
  readonly programs: readonly Program[];
  /** Exercises the user created; library ones ship with the app. */
  readonly customExercises: readonly Exercise[];
  readonly lifting: LiftingSettings;
  /** Paywall is stubbed: this is a local preview switch, not a purchase. */
  readonly entitlement: Entitlement;
  /** Ids changed since the last successful sync, with a revision so a change made mid-sync is kept. */
  readonly outbox: Readonly<Record<string, number>>;
  /** Ids that came from the server and were not changed here since. The copy on this phone may be an old one. */
  readonly received: Readonly<Record<string, true>>;
  readonly rev: number;
  readonly lastSyncAt: string | null;
  /** Nothing leaves the phone without a yes here. A kind that is missing was never asked. */
  readonly consents: Consents;
  /** Answers the server does not have yet, with the revision they were given at. */
  readonly consentOutbox: Readonly<Record<string, number>>;
}

export const EMPTY_LOG: LogState = {
  version: 1,
  profile: DEFAULT_PROFILE,
  prefs: DEFAULT_PREFS,
  food: [],
  water: [],
  sessions: [],
  checks: [],
  routines: [],
  programs: [],
  customExercises: [],
  lifting: DEFAULT_LIFTING,
  entitlement: 'free',
  outbox: {},
  received: {},
  rev: 0,
  lastSyncAt: null,
  consents: {},
  consentOutbox: {},
};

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
  | { type: 'synced'; sent: Readonly<Record<string, number>>; at: string }
  | { type: 'consent'; kinds: readonly ConsentKind[]; granted: boolean; at: string; wording: string }
  /** The server has these answers. `answers` is what it holds now, which a newer no from another phone may have changed. */
  | {
      type: 'consents/synced';
      sent: Readonly<Record<string, number>>;
      answers: readonly z.infer<typeof Consent>[];
      /** Every id the server knows, deleted ones too. Needed when `yesAgain` names a kind. */
      known?: readonly string[];
    }
  /** What the server keeps of this person, before a yes. Added to what is here, never in place of it. */
  | { type: 'restore'; entries: readonly { id: string; body: unknown }[]; at: string }
  /** The server says it has no yes for these kinds, so tell it again. */
  | { type: 'consents/again'; kinds: readonly ConsentKind[] };

type OwnReducer = 'load' | 'restore' | 'entitlement' | 'synced' | 'consent' | 'consents/synced' | 'consents/again';
type Change = Omit<LogState, 'outbox' | 'received' | 'rev' | 'consents' | 'consentOutbox'>;

/** The kinds one yes on the backup screen covers. */
export const BACKUP_KINDS = ['training', 'food', 'recovery', 'body'] as const satisfies readonly ConsentKind[];

export const hasYes = (s: LogState, kind: ConsentKind) => s.consents[kind]?.granted === true;

export function logReducer(s: LogState, a: LogAction): LogState {
  if (a.type === 'load') return a.state;
  if (a.type === 'restore') return restored(s, a.entries, a.at);
  if (a.type === 'entitlement') return { ...s, entitlement: a.value };
  if (a.type === 'synced') return { ...s, outbox: without(s.outbox, a.sent), lastSyncAt: a.at };
  if (a.type === 'consent') return answered(s, a);
  if (a.type === 'consents/synced') return consentsSynced(s, a);
  if (a.type === 'consents/again') {
    const waiting = Object.fromEntries(a.kinds.filter((k) => s.consents[k]).map((k) => [k, s.rev]));
    return { ...s, consentOutbox: { ...waiting, ...s.consentOutbox } };
  }
  const [next, changed] = apply(s, a);
  const rev = s.rev + 1;
  const outbox: Record<string, number> = { ...s.outbox };
  const received = { ...s.received };
  for (const id of typeof changed === 'string' ? [changed] : changed) {
    outbox[id] = rev;
    delete received[id];
  }
  return { ...s, ...next, rev, outbox, received };
}

/** What is still waiting: everything that was not sent, or changed again after it was. */
function without(waiting: Readonly<Record<string, number>>, sent: Readonly<Record<string, number>>): Record<string, number> {
  return Object.fromEntries(Object.entries(waiting).filter(([id, rev]) => sent[id] !== rev));
}

function answered(s: LogState, a: Extract<LogAction, { type: 'consent' }>): LogState {
  const rev = s.rev + 1;
  const consents: Partial<Record<ConsentKind, Answer>> = { ...s.consents };
  const consentOutbox: Record<string, number> = { ...s.consentOutbox };
  for (const kind of a.kinds) {
    // A no on a phone that never backed up has nothing to take back, so the server never hears of it. An older
    // build did back up without asking: `lastSyncAt` is set then, and the no deletes that copy.
    if (a.granted || hasYes(s, kind) || kind in s.consentOutbox || s.lastSyncAt !== null) consentOutbox[kind] = rev;
    consents[kind] = { granted: a.granted, at: a.at, wording: a.wording };
  }
  // The server holds nothing of a kind before its yes, and deletes it after a no. So everything goes, not only what is new.
  if (a.granted)
    return {
      ...s,
      rev,
      consents,
      consentOutbox,
      outbox: { ...s.outbox, ...allOf(s, new Set(a.kinds.filter((k) => !hasYes(s, k))), rev) },
    };
  // Not only once the server has answered: its answer can get lost, and the next one may be a yes from another phone.
  const stopped = new Set(a.kinds.filter((k) => hasYes(s, k)));
  return { ...s, rev, consents, consentOutbox, outbox: { ...ownOf(s, stopped, rev), ...s.outbox } };
}

/**
 * The kinds another phone gave a later yes for. Most often that is only a second phone. But there may have been a no
 * before it, and that deleted what this phone had sent. Only what the server holds tells the two apart.
 */
export function yesAgain(
  s: LogState,
  a: Pick<Extract<LogAction, { type: 'consents/synced' }>, 'sent' | 'answers'>,
): ReadonlySet<ConsentKind> {
  const waiting = without(s.consentOutbox, a.sent);
  return new Set(
    a.answers
      .filter(({ kind, granted, at }) => {
        const mine = s.consents[kind];
        return granted && mine?.granted && !(kind in waiting) && Date.parse(at) > Date.parse(mine.at);
      })
      .map((x) => x.kind),
  );
}

/**
 * The server's answers, after telling it ours or only asking. What is not waiting to be sent has been delivered, so
 * there the server is right: a no, from any phone, counts here too. A yes from another phone was not given on this one.
 */
function consentsSynced(s: LogState, a: Extract<LogAction, { type: 'consents/synced' }>): LogState {
  const consentOutbox = without(s.consentOutbox, a.sent);
  const consents: Partial<Record<ConsentKind, Answer>> = { ...s.consents };
  const again = yesAgain(s, a);
  /** The no that emptied the server of these kinds, heard for the first time. */
  const emptied = new Set<ConsentKind>();
  for (const { kind, ...theirs } of a.answers) {
    const mine = consents[kind];
    // Without the ids nothing can be filled up, so this answer stays unread until the next sync asks for them.
    if (!mine || kind in consentOutbox || (again.has(kind) && !a.known)) continue;
    if (!theirs.granted && (mine.granted || kind in a.sent)) emptied.add(kind);
    if (!theirs.granted) consents[kind] = theirs;
    // The server's time and not ours. With a clock that runs ahead, a yes told twice would beat a no given in between,
    // and with one that is behind, the next no would look too old.
    else consents[kind] = { ...mine, at: theirs.at };
  }
  // A no to everything, delivered: the server deleted its copy, so no backup is left to speak of. Not if it still
  // holds a yes: another phone's, or one that looks later because this phone's clock is behind.
  const kept = new Set(a.answers.filter((x) => x.granted).map((x) => x.kind));
  const gone = BACKUP_KINDS.every((k) => consents[k]?.granted === false && !(k in consentOutbox) && !kept.has(k));
  // What was made here waits again, or a later restore would take an old copy from another phone for the newer one.
  // What only came from the server does not: this phone cannot know that its copy is still the last.
  const own = ownOf(s, emptied, s.rev + 1);
  const outbox = { ...own, ...s.outbox };
  const next = {
    ...s,
    rev: Object.keys(own).length > 0 ? s.rev + 1 : s.rev,
    outbox,
    consents,
    consentOutbox,
    lastSyncAt: gone ? null : s.lastSyncAt,
  };
  if (again.size === 0 || !a.known) return next;
  // Only what the server never heard of. The rest may have been changed or deleted on the other phone since.
  const known = new Set(a.known);
  const rev = s.rev + 1;
  const missing = Object.entries(allOf(s, again, rev)).filter(([id]) => !known.has(id));
  return { ...next, rev, outbox: { ...outbox, ...Object.fromEntries(missing) } };
}

/** Every record of these kinds, waiting to be sent. */
const allOf = (s: LogState, kinds: ReadonlySet<ConsentKind>, rev: number) =>
  Object.fromEntries(
    allIds(s)
      .filter((id) => kinds.has(consentFor(id) as ConsentKind))
      .map((id) => [id, rev]),
  );

/** The same without what only came from the server: this phone cannot know that its copy of that is still the last. */
const ownOf = (s: LogState, kinds: ReadonlySet<ConsentKind>, rev: number) =>
  Object.fromEntries(Object.entries(allOf(s, kinds, rev)).filter(([id]) => !(id in s.received)));

/** The sync id of every record on this phone. */
const allIds = (s: LogState): string[] => [
  'profile',
  'prefs',
  'lifting',
  ...s.food.map((x) => `food:${x.id}`),
  ...s.water.map((x) => `water:${x.id}`),
  ...s.sessions.map((x) => `session:${x.id}`),
  ...s.checks.map((x) => `check:${x.day}`),
  ...s.routines.map((x) => `routine:${x.id}`),
  ...s.programs.map((x) => `program:${x.id}`),
  ...s.customExercises.map((x) => `exercise:${x.id}`),
];

/** The yes a record needs before it may leave the phone. Null for a kind this version does not know. */
export function consentFor(syncId: string): ConsentKind | null {
  const read = readSyncId(syncId);
  return read ? RECORDS[read.kind].consent : null;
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

function apply(s: LogState, a: Exclude<LogAction, { type: OwnReducer }>): [Partial<Change>, string | readonly string[]] {
  switch (a.type) {
    case 'profile':
      return [{ profile: { ...s.profile, ...a.patch } }, 'profile'];
    case 'prefs':
      return [{ prefs: a.prefs }, 'prefs'];
    case 'food/add':
      return [{ food: [...s.food, a.entry] }, `food:${a.entry.id}`];
    case 'food/remove':
      return [{ food: s.food.filter((f) => f.id !== a.id) }, `food:${a.id}`];
    case 'water/add':
      return [{ water: upsert(s.water, [a.entry]) }, `water:${a.entry.id}`];
    case 'water/remove':
      return [{ water: s.water.filter((w) => w.id !== a.id) }, `water:${a.id}`];
    case 'session/put': {
      const exists = s.sessions.some((x) => x.id === a.session.id);
      const sessions = exists ? s.sessions.map((x) => (x.id === a.session.id ? a.session : x)) : [...s.sessions, a.session];
      return [{ sessions }, `session:${a.session.id}`];
    }
    case 'session/remove':
      return [{ sessions: s.sessions.filter((x) => x.id !== a.id) }, `session:${a.id}`];
    case 'check/put':
      return [{ checks: [...s.checks.filter((c) => c.day !== a.check.day), a.check] }, `check:${a.check.day}`];
    case 'routine/put':
      return [{ routines: upsert(s.routines, [a.routine]) }, `routine:${a.routine.id}`];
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
      return [{ programs: upsert(s.programs, [a.program]) }, `program:${a.program.id}`];
    case 'program/remove':
      return [{ programs: s.programs.filter((p) => p.id !== a.id) }, `program:${a.id}`];
    case 'exercise/put':
      return [{ customExercises: upsert(s.customExercises, [a.exercise]) }, `exercise:${a.exercise.id}`];
    case 'lifting':
      return [{ lifting: { ...s.lifting, ...a.patch } }, 'lifting'];
    case 'bulk': {
      const { sessions = [], routines = [], programs = [], customExercises = [] } = a.add;
      return [
        {
          sessions: upsert(s.sessions, sessions),
          routines: upsert(s.routines, routines),
          programs: upsert(s.programs, programs),
          customExercises: upsert(s.customExercises, customExercises),
          lifting: a.lifting ? { ...s.lifting, ...a.lifting } : s.lifting,
        },
        [
          ...sessions.map((x) => `session:${x.id}`),
          ...routines.map((x) => `routine:${x.id}`),
          ...programs.map((x) => `program:${x.id}`),
          ...customExercises.map((x) => `exercise:${x.id}`),
          ...(a.lifting ? ['lifting'] : []),
        ],
      ];
    }
  }
}

/** Older or partial saved state: fill missing fields with defaults. */
export function hydrate(raw: unknown): LogState {
  if (!raw || typeof raw !== 'object') return EMPTY_LOG;
  const r = raw as Partial<LogState>;
  return {
    ...EMPTY_LOG,
    ...r,
    version: 1,
    // v0 drafts stored the outbox as a list; start clean rather than guess.
    outbox: r.outbox && !Array.isArray(r.outbox) ? r.outbox : {},
    profile: { ...DEFAULT_PROFILE, ...(r.profile ?? {}) },
    prefs: { ...DEFAULT_PREFS, ...(r.prefs ?? {}) },
    lifting: { ...DEFAULT_LIFTING, ...(r.lifting ?? {}) },
  };
}

export const foodOn = (s: LogState, day: DayKey) => s.food.filter((f) => f.day === day);
/** Everything drunk on a day, in milliliters. Every screen reads this one. */
export const waterOn = (s: LogState, day: DayKey) => s.water.reduce((sum, w) => (w.day === day ? sum + w.ml : sum), 0);
/** The drink added last on a day. Undo takes this one away. */
export const lastDrinkOn = (s: LogState, day: DayKey) => s.water.filter((w) => w.day === day).at(-1) ?? null;
/** A drink taken now, on the day it is where the person is. */
export const drinkAt = (now: Date, ml: number, id: string): WaterEntry => ({
  id,
  day: dayKey(now),
  at: now.toISOString(),
  ml,
  vessel: null,
});
export const checkOn = (s: LogState, day: DayKey) => s.checks.find((c) => c.day === day) ?? null;
export const activeProgram = (s: LogState): Program | null =>
  s.programs.find((p) => p.id === s.lifting.activeProgramId) ?? s.programs[0] ?? null;
export const openSession = (s: LogState) => s.sessions.find((x) => x.endedAt === null) ?? null;

/** Distinct foods, most recently logged first. */
export function recentFoods(s: LogState, limit = 20): FoodItem[] {
  const seen = new Set<string>();
  const out: FoodItem[] = [];
  for (const e of [...s.food].sort((a, b) => b.at.localeCompare(a.at))) {
    if (seen.has(e.item.key)) continue;
    seen.add(e.item.key);
    out.push(e.item);
    if (out.length >= limit) break;
  }
  return out;
}

/** Entities named in the outbox, ready for the sync API. Removed ones come back as deletions. */
export function pendingChanges(
  s: LogState,
  ids: readonly string[] = Object.keys(s.outbox),
): { id: string; deleted: boolean; body: unknown }[] {
  return ids.map((id) => {
    const [kind, key] = id.split(':') as [string, string | undefined];
    const body =
      kind === 'profile'
        ? s.profile
        : kind === 'prefs'
          ? s.prefs
          : kind === 'food'
            ? s.food.find((f) => f.id === key)
            : kind === 'water'
              ? s.water.find((w) => w.id === key)
              : kind === 'session'
                ? s.sessions.find((x) => x.id === key)
                : kind === 'check'
                  ? s.checks.find((c) => c.day === key)
                  : kind === 'routine'
                    ? s.routines.find((r) => r.id === key)
                    : kind === 'program'
                      ? s.programs.find((p) => p.id === key)
                      : kind === 'exercise'
                        ? s.customExercises.find((e) => e.id === key)
                        : kind === 'lifting'
                          ? s.lifting
                          : undefined;
    return { id, deleted: body === undefined, body: body ?? null };
  });
}

/** What may be sent now: pending changes whose kind has a yes. Without one they wait, and only their ids are kept. */
export const syncable = (s: LogState) => pendingChanges(s, syncableIds(s));

/** The ids alone. Finding every body in a large import is slow, and most callers need few of them. */
export const syncableIds = (s: LogState): string[] =>
  Object.keys(s.outbox).filter((id) => {
    const kind = consentFor(id);
    return kind !== null && hasYes(s, kind);
  });

/**
 * Earlier builds counted a day's water in one number on the recovery check. Turns each into one drink.
 * The id says "already counted" and the zero says "already emptied", so running it again changes nothing.
 * Not part of `hydrate`: the caller must see a difference from what is on disk, or the drink is never saved.
 */
export function carryWater(s: LogState): LogState {
  const old = s.checks.filter((c) => c.waterMl > 0);
  if (old.length === 0) return s;
  const known = new Set(s.water.map((w) => w.id));
  const drinks = old
    .map((c) => ({ id: `w${c.day}`, day: c.day, at: `${c.day}T12:00:00.000Z`, ml: c.waterMl, vessel: null }))
    .filter((w) => !known.has(w.id));
  const rev = s.rev + 1;
  const outbox: Record<string, number> = { ...s.outbox };
  for (const c of old) outbox[`check:${c.day}`] = outbox[`water:w${c.day}`] = rev;
  return {
    ...s,
    water: [...drinks, ...s.water],
    checks: s.checks.map((c) => (c.waterMl > 0 ? { ...c, waterMl: 0 } : c)),
    outbox,
    rev,
  };
}

let counter = 0;
export const newId = () => `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/**
 * Rebuilds a log from the server's entries (restore on a new phone). The
 * inverse of pendingChanges: ids are "kind:key", bodies are the phone's JSON.
 */
export function stateFromEntries(entries: readonly { id: string; body: unknown }[], base: LogState = EMPTY_LOG): LogState {
  let profile = base.profile;
  let prefs = base.prefs;
  const food: FoodEntry[] = [];
  const water: WaterEntry[] = [];
  const sessions: WorkoutSession[] = [];
  const checks: RecoveryCheck[] = [];
  const routines: Routine[] = [];
  const programs: Program[] = [];
  const customExercises: Exercise[] = [];
  let lifting = base.lifting;
  for (const e of entries) {
    const kind = e.id.split(':')[0];
    if (kind === 'profile') profile = { ...base.profile, ...(e.body as Partial<Profile>) };
    else if (kind === 'prefs') prefs = e.body as CoachPrefs;
    else if (kind === 'food') food.push(e.body as FoodEntry);
    else if (kind === 'water') water.push(e.body as WaterEntry);
    else if (kind === 'session') sessions.push(e.body as WorkoutSession);
    else if (kind === 'check') checks.push(e.body as RecoveryCheck);
    else if (kind === 'routine') routines.push(e.body as Routine);
    else if (kind === 'program') programs.push(e.body as Program);
    else if (kind === 'exercise') customExercises.push(e.body as Exercise);
    else if (kind === 'lifting') lifting = { ...DEFAULT_LIFTING, ...(e.body as Partial<LiftingSettings>) };
  }
  water.sort((a, b) => a.at.localeCompare(b.at));
  // An older build may have backed up water as a number on the check.
  return carryWater({
    ...base,
    profile,
    prefs,
    food,
    water,
    sessions,
    checks,
    routines,
    programs,
    customExercises,
    lifting,
    outbox: {},
  });
}

/** `mine` where it was set on this phone, `theirs` for whatever is still as a new phone has it. */
const setHere = <T extends object>(mine: T, theirs: T, start: T): T =>
  Object.fromEntries(
    Object.entries(mine).map(([k, v]) => [
      k,
      JSON.stringify(v) === JSON.stringify(start[k as keyof T]) ? (theirs[k as keyof T] ?? v) : v,
    ]),
  ) as T;

/**
 * A phone that is about to back up gets back what the server keeps. Whatever was logged or built here stays. For a record
 * both have, the one here wins only if it was changed here since the server last had it, which is what the outbox says:
 * otherwise a phone that was restored a while ago would send old values over the newer ones of another phone.
 * What was removed here, and not told yet, stays removed.
 */
function restored(s: LogState, entries: readonly { id: string; body: unknown }[], at: string): LogState {
  if (entries.length === 0) return s;
  const here = new Set(allIds(s));
  const removed = (id: string) => id in s.outbox && !here.has(id);
  const theirs = stateFromEntries(entries.filter((e) => !removed(e.id)));
  const join = <T>(kind: Kind, mine: readonly T[], more: readonly T[], key: (x: T) => string) => {
    const sent = new Map(more.map((x) => [key(x), x]));
    const kept = mine.map((x) => (`${kind}:${key(x)}` in s.outbox ? x : (sent.get(key(x)) ?? x)));
    const known = new Set(mine.map(key));
    return [...kept, ...more.filter((x) => !known.has(key(x)))];
  };
  const one = <T extends object>(kind: Kind, mine: T, more: T, start: T) =>
    kind in s.outbox ? setHere(mine, more, start) : entries.some((e) => e.id === kind) ? more : mine;
  const byId = (x: { readonly id: string }) => x.id;
  return {
    ...s,
    rev: s.rev + 1,
    received: { ...s.received, ...Object.fromEntries(entries.filter((e) => !(e.id in s.outbox)).map((e) => [e.id, true])) },
    // The server holds a copy, so the backup line must not say that everything is only on this iPhone.
    lastSyncAt: at,
    profile: one('profile', s.profile, theirs.profile, DEFAULT_PROFILE),
    prefs: one('prefs', s.prefs, theirs.prefs, DEFAULT_PREFS),
    lifting: one('lifting', s.lifting, theirs.lifting, DEFAULT_LIFTING),
    food: join('food', s.food, theirs.food, byId).sort((a, b) => a.at.localeCompare(b.at)),
    // A day's water from an old check has the same id every time, so a drink that was undone here stays undone.
    water: join(
      'water',
      s.water,
      theirs.water.filter((w) => !removed(`water:${w.id}`)),
      byId,
    ).sort((a, b) => a.at.localeCompare(b.at)),
    sessions: join('session', s.sessions, theirs.sessions, byId),
    // Opening Recovery makes an empty check, which must not hide how the person felt that day.
    checks: join(
      'check',
      s.checks.map((c) => {
        const t = theirs.checks.find((x) => x.day === c.day);
        return t && `check:${c.day}` in s.outbox ? { ...t, viewedAt: c.viewedAt ?? t.viewedAt, feel: c.feel ?? t.feel } : c;
      }),
      theirs.checks,
      (c) => c.day,
    ),
    routines: join('routine', s.routines, theirs.routines, byId),
    programs: join('program', s.programs, theirs.programs, byId),
    customExercises: join('exercise', s.customExercises, theirs.customExercises, byId),
  };
}
