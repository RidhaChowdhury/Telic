import type { z } from 'zod';

import type { Consent, ConsentKind } from '@/contracts/consent';
import type { WaterEntry as WaterRecord } from '@/contracts/entities/food';
import { isKind } from '@/contracts/records';
import { placeSets, rejoinSession, splitSession } from '@/contracts/sessionParts';
import {
  DEFAULT_PREFS,
  DEFAULT_PROFILE,
  justAfter,
  sameContent,
  type CoachPrefs,
  type FoodEntry,
  type Profile,
  type RecoveryCheck,
  type WorkoutSession,
} from '@/domain/log';
import { DEFAULT_LIFTING, type Exercise, type LiftingSettings, type Program, type Routine } from '@/domain/lifting/types';

/**
 * Everything the user logs in Telic, as one serialisable object: its shape, where each record goes in it, and a copy
 * saved as JSON read back. It lives here so that storing it needs nothing above `data`. What changes it is in
 * src/state/logStore.ts.
 */
export type Entitlement = 'free' | 'pro';

export type WaterEntry = Readonly<z.infer<typeof WaterRecord>>;

/** What the person said, when, and which text they were shown. */
export type Answer = Readonly<Omit<z.infer<typeof Consent>, 'kind'>>;
export type Consents = Readonly<Partial<Record<ConsentKind, Answer>>>;

/** What this phone knows of one record beside what is in it. The columns of `records` in src/data/db/schema.ts. */
export interface Mark {
  /** The server's version this copy came from. 0: the server never had it, as far as this phone knows. */
  readonly version: number;
  /** When the person made the last edit. Of two copies the later one counts. */
  readonly editedAt: string;
  /** The server does not have this copy yet. */
  readonly dirty: boolean;
  /** Removed here. Nothing but the id is left, and that goes once the server knows. */
  readonly deleted: boolean;
  /** Why the server will not take it. It is not sent again until the person changes it. */
  readonly refused: string | null;
}
export type Marks = Readonly<Record<string, Mark>>;
/** A copy of the profile, the prefs or the lifting settings from before they were changed here, and its edit time. */
export interface Base {
  readonly body: unknown;
  readonly at: string;
}
type Bodies = Readonly<Record<string, unknown>>;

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
  /** One for every record on this phone, by sync id. The profile, prefs and lifting settings get one when first changed. */
  readonly marks: Marks;
  /** Records no list above holds: settings, kinds a newer app wrote, and a set whose workout is not here yet. */
  readonly loose: Bodies;
  /**
   * What the profile, prefs and lifting settings were before they were changed here (a `Base`), to tell which fields
   * that were. And of a workout, until it is known whether they have sets left, the lifts that the later of two copies has not.
   */
  readonly bases: Bodies;
  /** How far this phone has read what the server holds. Null: from the start. */
  readonly cursor: string | null;
  /** Goes up with every change, so a sync follows it. Counts only while the app is open. */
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
  marks: {},
  loose: {},
  bases: {},
  cursor: null,
  rev: 0,
  lastSyncAt: null,
  consents: {},
  consentOutbox: {},
};

/** The parts of the log a person edits. */
export type Change = Pick<
  LogState,
  'profile' | 'prefs' | 'food' | 'water' | 'sessions' | 'checks' | 'routines' | 'programs' | 'customExercises' | 'lifting'
>;

/** Never edited, or nobody knows when: any copy with a time is later. */
export const LONG_AGO = '1970-01-01T00:00:00.000Z';

/** Lists in the log, by the kind of record in them. */
const LISTS = {
  food: 'food',
  water: 'water',
  check: 'checks',
  routine: 'routines',
  program: 'programs',
  exercise: 'customExercises',
} as const;
type ListKind = keyof typeof LISTS;
export const SINGLES = { profile: DEFAULT_PROFILE, prefs: DEFAULT_PREFS, lifting: DEFAULT_LIFTING } as const;
export type SingleKind = keyof typeof SINGLES;
export const isList = (kind: string): kind is ListKind => Object.hasOwn(LISTS, kind);
export const isSingle = (kind: string): kind is SingleKind => Object.hasOwn(SINGLES, kind);

/** "food:a" in two. Also for a kind only a newer app knows. */
export function idParts(syncId: string): [kind: string, id: string] {
  const i = syncId.indexOf(':');
  return i < 0 ? [syncId, syncId] : [syncId.slice(0, i), syncId.slice(i + 1)];
}
const listKey = (x: { readonly id: string } | { readonly day: string }) => ('id' in x ? x.id : x.day);

export type Split = ReturnType<typeof splitSession>;
export type OneSet = Split['sets'][number];
interface Parts {
  readonly head: Split['session'];
  readonly sets: ReadonlyMap<string, OneSet>;
}
/** A workout never changes in place, so it is taken apart once. */
const taken = new WeakMap<WorkoutSession, Parts>();
export function partsOf(session: WorkoutSession): Parts {
  let parts = taken.get(session);
  if (!parts) {
    const { session: head, sets } = splitSession(session);
    parts = { head, sets: new Map(sets.map((x) => [x.id, x])) };
    taken.set(session, parts);
  }
  return parts;
}
export const setIds = (session: WorkoutSession) => [...partsOf(session).sets.keys()].map((id) => `set:${id}`);
export type LiftHead = Split['session']['exercises'][number];
export const liftsIn = (head: unknown): readonly LiftHead[] => (head as Split['session'] | undefined)?.exercises ?? [];
export const sessionOf = (body: unknown) => (body as OneSet).sessionId;

/** Finds what is in a record by its sync id. Undefined when there is none. */
export function bodyReader(s: LogState): (syncId: string) => unknown {
  const lists = new Map<string, ReadonlyMap<string, unknown>>();
  const listOf = (kind: string): ReadonlyMap<string, unknown> => {
    if (isList(kind)) return new Map(s[LISTS[kind]].map((x) => [listKey(x), x]));
    if (kind === 'session') return new Map(s.sessions.map((x) => [x.id, partsOf(x).head]));
    if (kind === 'set') return new Map(s.sessions.flatMap((x) => [...partsOf(x).sets]));
    return new Map();
  };
  return (syncId) => {
    const [kind, id] = idParts(syncId);
    if (isSingle(kind)) return s[kind];
    let list = lists.get(kind);
    if (!list) lists.set(kind, (list = listOf(kind)));
    return list.get(id) ?? s.loose[syncId];
  };
}

export const byTime = <T extends { readonly id: string }>(list: readonly T[], at: (x: T) => string) =>
  [...list].sort((a, b) => (at(a) === at(b) ? (a.id < b.id ? -1 : 1) : at(a) < at(b) ? -1 : 1));

/**
 * The log with these records in it, or out of it where there is no body. The only place that knows where a record goes,
 * so what was read from the database and what came from the server are put away the same way.
 */
export function withBodies(s: LogState, bodies: ReadonlyMap<string, unknown>): LogState {
  if (bodies.size === 0) return s;
  const byKind = new Map<string, Map<string, unknown>>();
  for (const [syncId, body] of bodies) {
    const [kind, id] = idParts(syncId);
    const same = byKind.get(kind);
    if (same) same.set(id, body);
    else byKind.set(kind, new Map([[id, body]]));
  }
  const next: Record<string, unknown> = {};
  const loose: Record<string, unknown> = { ...s.loose };
  for (const [kind, changed] of byKind) {
    if (kind === 'session' || kind === 'set') continue;
    if (isSingle(kind)) next[kind] = { ...SINGLES[kind], ...(changed.get(kind) as object | undefined) };
    else if (isList(kind)) {
      const list: readonly ({ readonly id: string } | { readonly day: string })[] = s[LISTS[kind]];
      const known = new Set(list.map(listKey));
      next[LISTS[kind]] = [
        ...list.map((x) => (changed.has(listKey(x)) ? changed.get(listKey(x)) : x)),
        ...[...changed].flatMap(([id, body]) => (known.has(id) ? [] : [body])),
      ].filter((x) => x !== undefined);
    } else
      for (const [id, body] of changed) {
        const syncId = kind === id ? kind : `${kind}:${id}`;
        if (body === undefined) delete loose[syncId];
        else loose[syncId] = body;
      }
  }
  const out: LogState = { ...s, ...(next as Partial<Change>), loose };
  return {
    ...out,
    food: next.food ? byTime(out.food, (x) => x.at) : s.food,
    water: next.water ? byTime(out.water, (x) => x.at) : s.water,
    checks: next.checks ? [...out.checks].sort((a, b) => (a.day < b.day ? -1 : 1)) : s.checks,
    sessions: withParts(s, loose, byKind.get('session') ?? new Map(), byKind.get('set') ?? new Map()),
  };
}

/**
 * The workouts with these heads and sets. A set whose workout or lift is not here goes to `loose`, which this changes,
 * and comes out of it once that is.
 */
function withParts(
  s: LogState,
  loose: Record<string, unknown>,
  heads: ReadonlyMap<string, unknown>,
  sets: ReadonlyMap<string, unknown>,
): readonly WorkoutSession[] {
  if (heads.size === 0 && sets.size === 0) return s.sessions;
  const all = new Map(s.sessions.map((x) => [x.id, x]));
  /** What changes in each workout: a set, or undefined for one that goes. */
  const changes = new Map<string, Map<string, OneSet | undefined>>([...heads.keys()].map((id) => [id, new Map()]));
  const change = (session: string, id: string, set: OneSet | undefined) => {
    const same = changes.get(session);
    if (same) same.set(id, set);
    else changes.set(session, new Map([[id, set]]));
  };
  // Of a set that goes only the id is known, so its workout has to be looked for.
  const gone = [...sets].flatMap(([id, body]) => (body === undefined ? [id] : []));
  const homes = new Map(
    gone.length > 0 ? s.sessions.flatMap((x) => [...partsOf(x).sets.keys()].map((id) => [id, x.id] as const)) : [],
  );
  for (const id of gone) {
    const home = homes.get(id);
    if (home !== undefined) change(home, id, undefined);
    delete loose[`set:${id}`];
  }
  for (const [id, body] of sets) if (body !== undefined) change(sessionOf(body), id, body as OneSet);

  const waiting = new Map<string, [string, OneSet][]>();
  for (const [syncId, body] of Object.entries(loose)) {
    if (!syncId.startsWith('set:') || !changes.has(sessionOf(body))) continue;
    waiting.set(sessionOf(body), [...(waiting.get(sessionOf(body)) ?? []), [idParts(syncId)[1], body as OneSet]]);
    delete loose[syncId];
  }
  for (const [session, changed] of changes) {
    const now = all.get(session);
    const parts = now ? partsOf(now) : null;
    const head = (heads.has(session) ? heads.get(session) : parts?.head) as Parts['head'] | undefined;
    const lifts = new Set(head?.exercises.map((e) => e.key));
    const mine = new Map<string, OneSet | undefined>([...(parts?.sets ?? []), ...(waiting.get(session) ?? []), ...changed]);
    const here: OneSet[] = [];
    for (const [id, set] of mine) {
      if (set === undefined) continue;
      if (lifts.has(set.exerciseKey)) here.push(set);
      else loose[`set:${id}`] = set;
    }
    if (head) all.set(session, rejoinSession(head, here) as WorkoutSession);
    else all.delete(session);
  }
  return byTime([...all.values()], (x) => x.startedAt);
}

/** The sets of a workout, also those that wait for it. */
export const setsWith = (s: LogState, session: string) => [
  ...s.sessions.filter((x) => x.id === session).flatMap(setIds),
  ...Object.keys(s.loose).filter((id) => id.startsWith('set:') && sessionOf(s.loose[id]) === session),
];

/**
 * Whether the server, or the phone's last backup, had the copy with this mark, so that a later copy can be held against
 * it field by field. A copy that waits is one of those after a no and after the update to this build. Not one that was
 * changed and not backed up before the update: what had changed in it is not known, so it counts as a whole.
 */
export const wasShared = (mark: Mark | undefined, lastSyncAt: string | null) =>
  !mark?.dirty || mark.version > 0 || (lastSyncAt !== null && mark.editedAt <= lastSyncAt);

/** Builds before release 1 kept the ids that waited, and those that had come from the server, and no edit times. */
interface OldLog extends Partial<LogState> {
  readonly outbox?: unknown;
  readonly received?: Readonly<Record<string, true>>;
}

/**
 * A log saved as one piece of JSON: on the web, on a phone without SQLite, and by the first builds of all. Missing
 * fields are filled with defaults. One without marks gets them the way step 2 of the database makes them
 * (src/data/db/migrations.ts).
 */
export function hydrate(raw: unknown, now: string = new Date().toISOString()): LogState {
  if (!raw || typeof raw !== 'object') return EMPTY_LOG;
  const { outbox, received: fromServer = {}, ...r } = raw as OldLog;
  const s: LogState = {
    ...EMPTY_LOG,
    ...r,
    version: 1,
    profile: { ...DEFAULT_PROFILE, ...(r.profile ?? {}) },
    prefs: { ...DEFAULT_PREFS, ...(r.prefs ?? {}) },
    lifting: { ...DEFAULT_LIFTING, ...(r.lifting ?? {}) },
  };
  return r.marks ? s : withFirstMarks(s, outbox, fromServer, now);
}

function withFirstMarks(s: LogState, outbox: unknown, fromServer: Readonly<Record<string, true>>, now: string): LogState {
  // v0 drafts stored the outbox as a list; start clean rather than guess.
  const waiting = outbox && typeof outbox === 'object' && !Array.isArray(outbox) ? Object.keys(outbox) : [];
  const unsent = new Set(waiting);
  const marks: Record<string, Mark> = {};
  /** `at` is the time in the record itself, where there is one. */
  const mark = (id: string, at: string | null, deleted = false) => {
    // It had not been sent yet, so it changed after the last backup.
    const since = s.lastSyncAt === null ? (at ?? now) : justAfter(s.lastSyncAt);
    const changed = at !== null && at > since ? at : since;
    const sent = at ?? (id in fromServer ? LONG_AGO : (s.lastSyncAt ?? LONG_AGO));
    marks[id] = { version: 0, editedAt: unsent.has(id) ? changed : sent, dirty: true, deleted, refused: null };
  };
  const drinks = s.checks.flatMap((c): WaterEntry[] => {
    const known = c.waterMl <= 0 || unsent.has(`water:w${c.day}`) || s.water.some((x) => x.id === `w${c.day}`);
    return known ? [] : [{ id: `w${c.day}`, day: c.day, at: `${c.day}T12:00:00.000Z`, ml: c.waterMl, vessel: null }];
  });
  const water = byTime([...drinks, ...s.water], (x) => x.at);
  const checks = s.checks.map((c) => (c.waterMl > 0 ? { ...c, waterMl: 0 } : c));
  const sessions = s.sessions.map((x) => placeSets(x) as WorkoutSession);

  for (const kind of Object.keys(SINGLES) as SingleKind[])
    if (unsent.has(kind) || !sameContent(s[kind], SINGLES[kind])) mark(kind, null);
  for (const x of s.food) mark(`food:${x.id}`, x.at);
  for (const x of water) mark(`water:${x.id}`, x.at);
  for (const x of checks) {
    const id = `check:${x.day}`;
    mark(id, x.viewedAt ?? `${x.day}T12:00:00.000Z`);
    // Made by opening Recovery. It says nothing, so it loses to any other.
    if (x.viewedAt === null && x.feel === null) marks[id] = { ...marks[id]!, editedAt: LONG_AGO };
  }
  for (const x of sessions) {
    mark(`session:${x.id}`, x.endedAt ?? x.startedAt);
    for (const id of setIds(x)) marks[id] = marks[`session:${x.id}`]!;
  }
  for (const x of s.routines) mark(`routine:${x.id}`, null);
  for (const x of s.programs) mark(`program:${x.id}`, null);
  for (const x of s.customExercises) mark(`exercise:${x.id}`, null);
  for (const id of waiting) if (!marks[id] && !isSingle(id) && isKind(idParts(id)[0])) mark(id, null, true);
  return { ...s, sessions, checks, water, marks };
}
