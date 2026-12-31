import type { z } from 'zod';

import type { Consent, ConsentKind } from '@/contracts/consent';
import type { WaterEntry as WaterRecord } from '@/contracts/entities/food';
import { isKind, readSyncId, RECORDS } from '@/contracts/records';
import { placeSets, rejoinSession, splitSession } from '@/contracts/sessionParts';
import { dayKey } from '@/domain/dates';
import {
  DEFAULT_PREFS,
  DEFAULT_PROFILE,
  editTime,
  fillCheck,
  justAfter,
  mergeFields,
  sameContent,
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
type Marks = Readonly<Record<string, Mark>>;
/** A copy of the profile, the prefs or the lifting settings from before they were changed here, and its edit time. */
interface Base {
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

/** What the server holds, or the part of it that changed. */
export interface Page {
  readonly entries: readonly {
    readonly id: string;
    readonly body: unknown;
    readonly updatedAt: string;
    readonly version?: number;
  }[];
  /** Ids alone: the server does not say when. */
  readonly deleted: readonly string[];
  readonly cursor: string | null;
  /** There is another page after this one. */
  readonly more?: boolean;
}

/** What was sent, with the marks it had then, and what the server said to each. */
export interface Pushed {
  readonly sent: readonly { readonly id: string; readonly body: unknown; readonly mark: Mark }[];
  readonly accepted: readonly string[];
  readonly versions: Readonly<Record<string, number>>;
  /** Edited later elsewhere, with that edit. */
  readonly stale: readonly {
    readonly id: string;
    readonly version: number;
    readonly editedAt: string;
    readonly deleted: boolean;
    readonly body: unknown;
  }[];
  readonly invalid: readonly { readonly id: string; readonly reason: string }[];
}

type OwnReducer = 'load' | 'restore' | 'entitlement' | 'synced' | 'pulled' | 'consent' | 'consents/synced' | 'consents/again';
type Change = Pick<
  LogState,
  'profile' | 'prefs' | 'food' | 'water' | 'sessions' | 'checks' | 'routines' | 'programs' | 'customExercises' | 'lifting'
>;

/** The kinds one yes on the backup screen covers. */
export const BACKUP_KINDS = ['training', 'food', 'recovery', 'body'] as const satisfies readonly ConsentKind[];

export const hasYes = (s: LogState, kind: ConsentKind) => s.consents[kind]?.granted === true;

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
    default: {
      const [next, ids] = apply(s, a);
      return marked(s, { ...s, ...next }, ids, now);
    }
  }
}

/** Never edited, or nobody knows when: any copy with a time is later. */
const LONG_AGO = '1970-01-01T00:00:00.000Z';

// ---------- records ----------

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
const SINGLES = { profile: DEFAULT_PROFILE, prefs: DEFAULT_PREFS, lifting: DEFAULT_LIFTING } as const;
type SingleKind = keyof typeof SINGLES;
const isList = (kind: string): kind is ListKind => Object.hasOwn(LISTS, kind);
const isSingle = (kind: string): kind is SingleKind => Object.hasOwn(SINGLES, kind);

/** "food:a" in two. Also for a kind only a newer app knows. */
export function idParts(syncId: string): [kind: string, id: string] {
  const i = syncId.indexOf(':');
  return i < 0 ? [syncId, syncId] : [syncId.slice(0, i), syncId.slice(i + 1)];
}
const listKey = (x: { readonly id: string } | { readonly day: string }) => ('id' in x ? x.id : x.day);

type Split = ReturnType<typeof splitSession>;
type OneSet = Split['sets'][number];
interface Parts {
  readonly head: Split['session'];
  readonly sets: ReadonlyMap<string, OneSet>;
}
/** A workout never changes in place, so it is taken apart once. */
const taken = new WeakMap<WorkoutSession, Parts>();
function partsOf(session: WorkoutSession): Parts {
  let parts = taken.get(session);
  if (!parts) {
    const { session: head, sets } = splitSession(session);
    parts = { head, sets: new Map(sets.map((x) => [x.id, x])) };
    taken.set(session, parts);
  }
  return parts;
}
const setIds = (session: WorkoutSession) => [...partsOf(session).sets.keys()].map((id) => `set:${id}`);
type LiftHead = Split['session']['exercises'][number];
const liftsIn = (head: unknown): readonly LiftHead[] => (head as Split['session'] | undefined)?.exercises ?? [];
const sessionOf = (body: unknown) => (body as OneSet).sessionId;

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

const byTime = <T extends { readonly id: string }>(list: readonly T[], at: (x: T) => string) =>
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
const setsWith = (s: LogState, session: string) => [
  ...s.sessions.filter((x) => x.id === session).flatMap(setIds),
  ...Object.keys(s.loose).filter((id) => id.startsWith('set:') && sessionOf(s.loose[id]) === session),
];

/**
 * Whether the server, or the phone's last backup, had the copy with this mark, so that a later copy can be held against
 * it field by field. A copy that waits is one of those after a no and after the update to this build. Not one that was
 * changed and not backed up before the update: what had changed in it is not known, so it counts as a whole.
 */
const wasShared = (mark: Mark | undefined, lastSyncAt: string | null) =>
  !mark?.dirty || mark.version > 0 || (lastSyncAt !== null && mark.editedAt <= lastSyncAt);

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

// ---------- what the server says ----------

/** Which copy the server has now, and when it was edited. */
type Theirs = Pick<Mark, 'version' | 'editedAt'>;
/**
 * How it was heard. `next`: in a page of what changed. `all`: in a reading of everything the server holds. `lost`: as
 * the answer to our own copy, which the server held against this one and found older.
 */
type Heard = 'next' | 'all' | 'lost';

/**
 * Puts away what came from the server. A copy that was not changed here gives way. One that was is held against theirs
 * by the time of the edit: the later one stays, and if that is ours it is sent, as made from their version.
 */
function desk(s: LogState, now: string) {
  const marks: Record<string, Mark> = { ...s.marks };
  const bases: Record<string, unknown> = { ...s.bases };
  const changes = new Map<string, unknown>();
  const read = bodyReader(s);
  const bodyOf = (id: string) => (changes.has(id) ? changes.get(id) : read(id));
  const drinks: { drink: WaterEntry; editedAt: string }[] = [];
  let fromTheStart = false;

  const setsOf = (session: string) => [
    ...setsWith(s, session),
    ...[...changes].flatMap(([id, body]) =>
      id.startsWith('set:') && body !== undefined && sessionOf(body) === session ? [id] : [],
    ),
  ];
  const drop = (id: string) => {
    const [kind, key] = idParts(id);
    for (const x of kind === 'session' ? [id, ...setsOf(key)] : [id]) {
      if (!marks[x]?.deleted) changes.set(x, undefined);
      delete marks[x];
      delete bases[x];
    }
  };
  const take = (id: string, body: unknown, theirs: Theirs) => {
    changes.set(id, body);
    marks[id] = { ...theirs, dirty: false, deleted: false, refused: null };
    delete bases[id];
  };
  /** The two copies as one, for a record that holds more than one answer. */
  const joined = (id: string, body: unknown, theirs: Theirs, mineIsLater: boolean): unknown => {
    const mine = bodyOf(id);
    if (idParts(id)[0] === 'check') {
      const [later, earlier] = mineIsLater ? [mine, body] : [body, mine];
      return fillCheck(later as RecoveryCheck, earlier as RecoveryCheck);
    }
    if (!isSingle(id)) return mineIsLater ? mine : body;
    const kept = bases[id] as Base | undefined;
    // A phone that never spoke to the server started from an empty profile.
    const unused = marks[id]?.version === 0 && s.lastSyncAt === null ? SINGLES[id] : null;
    // A copy older than the one mine was made from has not seen it. It fills a server that a no had emptied.
    const base = kept ? (theirs.editedAt >= kept.at ? kept.body : null) : unused;
    const both = base ? mergeFields(mine as object, body as object, base, mineIsLater) : mineIsLater ? mine : body;
    return { ...SINGLES[id], ...(both as object) };
  };

  /**
   * A workout is one record, so the later copy gives the list of lifts. A lift that only the other copy has may still
   * have sets, which are records of their own: it was added there, or a set was done after it was removed here. That is
   * known only when everything was read, so until then the lift is kept aside. See `withLiftsOf`.
   */
  const hearWorkout = (id: string, body: unknown, theirs: Theirs, how: Heard) => {
    const lifts = [...((bases[id] as readonly LiftHead[] | undefined) ?? []), ...liftsIn(bodyOf(id)), ...liftsIn(body)];
    hear(id, body, theirs, how);
    const has = new Set(liftsIn(bodyOf(id)).map((l) => l.key));
    const left = lifts.filter(({ key }) => !has.has(key) && has.add(key));
    if (left.length > 0) bases[id] = left;
    else delete bases[id];
  };

  const hear = (id: string, sent: unknown, theirs: Theirs, how: Heard) => {
    // Builds before water had a record of its own counted it on the check.
    const counted = idParts(id)[0] === 'check' && (sent as RecoveryCheck).waterMl > 0 ? (sent as RecoveryCheck) : null;
    const body = counted ? { ...counted, waterMl: 0 } : sent;
    const mine = marks[id];
    if (!mine) take(id, body, theirs);
    else if (!mine.dirty) {
      // A no deleted what the server had, and a phone that was away filled it with an older copy.
      const refilled = how === 'all' && mine.version !== theirs.version && mine.editedAt > theirs.editedAt;
      const known = mine.version === theirs.version && mine.editedAt === theirs.editedAt && !counted;
      if (refilled) marks[id] = { ...mine, version: theirs.version, dirty: true };
      // The server takes two edits of one moment for the same one, and says yes to both. It holds only one of them.
      else if (!known || !sameContent(body, bodyOf(id))) take(id, body, theirs);
    } else {
      const mineIsLater = how !== 'lost' && mine.editedAt > theirs.editedAt;
      const both = mine.deleted ? (mineIsLater ? undefined : body) : joined(id, body, theirs, mineIsLater);
      if (both === undefined) marks[id] = { ...mine, version: theirs.version };
      else if (sameContent(both, body)) {
        take(id, body, theirs);
        // The sets of a workout that comes back went with it. The server named them long ago, so everything is read again.
        if (mine.deleted && id.startsWith('session:')) fromTheStart = true;
      } else {
        const asIs = sameContent(both, bodyOf(id));
        if (!asIs) changes.set(id, both);
        const editedAt = mineIsLater ? mine.editedAt : justAfter(theirs.editedAt);
        const refused = asIs ? mine.refused : null;
        marks[id] = { version: theirs.version, editedAt, dirty: true, deleted: false, refused };
        if (isSingle(id)) bases[id] = { body, at: theirs.editedAt };
      }
    }
    if (!counted) return;
    const { day, waterMl: ml } = counted;
    const drink = { id: `w${day}`, day, at: `${day}T12:00:00.000Z`, ml, vessel: null };
    drinks.push({ drink, editedAt: theirs.editedAt });
    const mark = marks[id];
    if (mark && !mark.dirty) marks[id] = { ...mark, editedAt: justAfter(theirs.editedAt), dirty: true };
  };

  /** The server says this was removed. */
  const hearGone = (id: string, how: Heard) => {
    const mine = marks[id];
    if (!mine) return;
    if (mine.deleted || how === 'lost' || (how === 'next' && !mine.dirty)) return drop(id);
    // Changed here, or nobody can say which came last, because a removal comes without its time. Sent, the server decides.
    marks[id] = { ...mine, dirty: true };
    const [kind, key] = idParts(id);
    if (kind !== 'session') return;
    // If the workout comes back, the server has it without its sets. It takes them only as a new edit.
    for (const set of setsOf(key)) {
      const m = marks[set];
      if (m && !m.deleted) marks[set] = { ...m, editedAt: editTime(now, m.editedAt), dirty: true, refused: null };
    }
  };

  return {
    marks,
    bases,
    drop,
    hear: (id: string, body: unknown, theirs: Theirs, how: Heard) =>
      (id.startsWith('session:') ? hearWorkout : hear)(id, body, theirs, how),
    hearGone,
    /** The log with all of it in. `more`: there is more to read before anybody can say which lifts are left. */
    done(cursor: string | null, more: boolean, gone: ReadonlySet<string> = new Set()): LogState {
      for (const { drink, editedAt } of drinks) {
        const id = `water:${drink.id}`;
        if (marks[id] || gone.has(id)) continue;
        changes.set(id, drink);
        marks[id] = { version: 0, editedAt, dirty: true, deleted: false, refused: null };
      }
      const next = { ...withBodies(s, changes), marks, bases, cursor: fromTheStart ? null : cursor };
      return more || fromTheStart ? next : withLiftsOf(next);
    },
  };
}

/**
 * A set that is left without its lift was logged by somebody, so the lift goes back into the workout, after the others.
 * Whether a set is left may be for the server to say. Its lift waits until then. The rest was removed.
 */
function withLiftsOf(s: LogState): LogState {
  const waiting = Object.keys(s.bases).filter((id) => id.startsWith('session:'));
  if (waiting.length === 0) return s;
  /** By workout and lift: true when a set is there for sure. */
  const orphans = new Map<string, boolean>();
  for (const [id, body] of Object.entries(s.loose)) {
    if (!id.startsWith('set:')) continue;
    const lift = `session:${sessionOf(body)} ${(body as OneSet).exerciseKey}`;
    const mark = s.marks[id];
    const sure = !mark?.dirty || mark.version === 0 || mark.refused !== null;
    orphans.set(lift, sure || orphans.get(lift) === true);
  }
  const [marks, bases] = [{ ...s.marks }, { ...s.bases }];
  const heads = new Map<string, unknown>();
  const read = bodyReader(s);
  for (const id of waiting) {
    const lifts = s.bases[id] as readonly LiftHead[];
    const [head, mark] = [read(id) as Split['session'] | undefined, marks[id]];
    const back = head && mark ? lifts.filter((l) => orphans.get(`${id} ${l.key}`) === true) : [];
    const unsure = head ? lifts.filter((l) => orphans.get(`${id} ${l.key}`) === false) : [];
    if (unsure.length > 0) bases[id] = unsure;
    else delete bases[id];
    if (!head || !mark || back.length === 0) continue;
    heads.set(id, { ...head, exercises: [...head.exercises, ...back] });
    marks[id] = { ...mark, editedAt: justAfter(mark.editedAt), dirty: true, refused: null };
  }
  return { ...withBodies(s, heads), marks, bases };
}

function received(s: LogState, page: Page, now: string, all: boolean): LogState {
  const d = desk(s, now);
  const how = all ? 'all' : 'next';
  for (const { id, body, updatedAt, version = 0 } of page.entries) d.hear(id, body, { version, editedAt: updatedAt }, how);
  // Workouts first: whether one comes back decides about its sets.
  const isWorkout = (id: string) => id.startsWith('session:');
  for (const id of [...page.deleted.filter(isWorkout), ...page.deleted.filter((x) => !isWorkout(x))]) d.hearGone(id, how);
  const gone = new Set(page.deleted);
  if (!all) return d.done(page.cursor, page.more === true, gone);
  // What the server does not name it does not have: a no deleted it.
  const held = new Set(page.entries.map((e) => e.id));
  for (const [id, mark] of Object.entries(d.marks))
    if (!mark.dirty && !held.has(id) && !gone.has(id)) d.marks[id] = { ...mark, dirty: true };
  // Everything was read just now, also the sets of a workout that came back.
  return { ...withLiftsOf(d.done(page.cursor, false, gone)), cursor: page.cursor };
}

function synced(s: LogState, a: Extract<LogAction, { type: 'synced' }>, now: string): LogState {
  const { sent = [], accepted = [], versions = {}, stale = [], invalid = [] } = a;
  if (sent.length === 0) return { ...s, lastSyncAt: a.at };
  const d = desk(s, now);
  const was = new Map(sent.map((x) => [x.id, x]));
  /** Not touched since it was sent. */
  const still = (id: string) => d.marks[id] !== undefined && d.marks[id] === was.get(id)?.mark;
  for (const id of accepted) {
    const mark = d.marks[id];
    if (!mark) continue;
    const version = versions[id] ?? mark.version;
    if (!still(id)) {
      d.marks[id] = { ...mark, version };
      const held = was.get(id);
      if (isSingle(id) && held) d.bases[id] = { body: held.body, at: held.mark.editedAt };
    } else if (mark.deleted) d.drop(id);
    else {
      d.marks[id] = { ...mark, version, dirty: false };
      if (isSingle(id)) delete d.bases[id];
    }
  }
  for (const { id, version, editedAt, deleted, body } of stale) {
    const how = still(id) ? 'lost' : 'next';
    if (deleted) d.hearGone(id, how);
    else d.hear(id, body, { version, editedAt }, how);
  }
  for (const { id, reason } of invalid) if (still(id)) d.marks[id] = { ...d.marks[id]!, refused: reason };
  // Whoever was later may have sent more than the server names here. A sync reads that next.
  return { ...d.done(s.cursor, stale.length > 0), lastSyncAt: accepted.length > 0 ? a.at : s.lastSyncAt };
}

// ---------- yes and no ----------

/** What is still waiting: everything that was not sent, or changed again after it was. */
function without(waiting: Readonly<Record<string, number>>, sent: Readonly<Record<string, number>>): Record<string, number> {
  return Object.fromEntries(Object.entries(waiting).filter(([id, rev]) => sent[id] !== rev));
}

/** The marks with a change to those of these kinds. */
function remarked(marks: Marks, kinds: ReadonlySet<ConsentKind>, change: (m: Mark) => Mark): Marks {
  if (kinds.size === 0) return marks;
  return Object.fromEntries(
    Object.entries(marks).map(([id, m]) => [id, kinds.has(consentFor(id) as ConsentKind) ? change(m) : m]),
  );
}
/** The server does not have it any more, so it waits. The edit time stays: after the next yes it says whose copy is right. */
const waitsAgain = (m: Mark): Mark => (m.dirty ? m : { ...m, dirty: true });
/** The server had no yes for it, and was told one since. */
const askedAgain = (m: Mark): Mark => (m.refused === 'no_consent' ? { ...m, refused: null } : m);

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
  // A yes marks nothing: what the server lacks waits already, since it was made or since the no that deleted it there.
  // The no does that at once, and not only when the server has answered: its answer can get lost.
  const stopped = new Set(a.granted ? [] : a.kinds.filter((k) => hasYes(s, k)));
  return { ...s, rev, consents, consentOutbox, marks: remarked(s.marks, stopped, waitsAgain) };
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
function consentsSynced(s: LogState, a: Extract<LogAction, { type: 'consents/synced' }>, now: string): LogState {
  const consentOutbox = without(s.consentOutbox, a.sent);
  const consents: Partial<Record<ConsentKind, Answer>> = { ...s.consents };
  const again = yesAgain(s, a);
  /** The no that emptied the server of these kinds, heard for the first time. */
  const emptied = new Set<ConsentKind>();
  for (const { kind, ...theirs } of a.answers) {
    const mine = consents[kind];
    // Without what the server holds nothing can be filled up, so this answer stays unread until the next sync asks for it.
    if (!mine || kind in consentOutbox || (again.has(kind) && !a.held)) continue;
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
  const told = new Set((Object.keys(a.sent) as ConsentKind[]).filter((k) => consents[k]?.granted));
  const next: LogState = {
    ...s,
    rev: emptied.size > 0 ? s.rev + 1 : s.rev,
    marks: remarked(remarked(s.marks, emptied, waitsAgain), told, askedAgain),
    consents,
    consentOutbox,
    lastSyncAt: gone ? null : s.lastSyncAt,
  };
  return again.size > 0 && a.held ? { ...received(next, a.held, now, true), rev: s.rev + 1 } : next;
}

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

export interface Pending {
  readonly id: string;
  readonly deleted: boolean;
  readonly body: unknown;
  readonly editedAt: string;
  readonly baseVersion: number;
}

const waitingIds = (s: LogState) => Object.keys(s.marks).filter((id) => s.marks[id]!.dirty);

/** Records with what is in them, ready for the server. Removed ones come back as deletions. */
export function pendingChanges(s: LogState, ids: readonly string[] = waitingIds(s)): Pending[] {
  const read = bodyReader(s);
  return ids.flatMap((id) => {
    const mark = s.marks[id];
    if (!mark) return [];
    const body = mark.deleted ? null : (read(id) ?? null);
    return [{ id, deleted: mark.deleted, body, editedAt: mark.editedAt, baseVersion: mark.version }];
  });
}

/** Everything there is a yes for that the server does not have. */
export const syncable = (s: LogState) => pendingChanges(s, syncableIds(s));

/** The ids alone. Finding every body in a large import is slow, and most callers need few of them. */
export const syncableIds = (s: LogState): string[] =>
  waitingIds(s).filter((id) => {
    const kind = consentFor(id);
    return kind !== null && hasYes(s, kind);
  });

/** What a sync sends. A workout goes before its sets: the server gives no set to a workout it does not have. */
export function unsentIds(s: LogState): string[] {
  const ids = syncableIds(s).filter((id) => s.marks[id]!.refused === null);
  const isSet = (id: string) => id.startsWith('set:');
  return [...ids.filter((id) => !isSet(id)), ...ids.filter(isSet)];
}

/** What the server would not take, and why. It stays on this phone, and is sent again once the person changes it. */
export function refusedRecords(s: LogState): { kind: string; body: unknown; reason: string }[] {
  const ids = syncableIds(s).filter((id) => s.marks[id]!.refused !== null);
  const read = bodyReader(s);
  return ids.map((id) => ({ kind: idParts(id)[0], body: read(id), reason: s.marks[id]!.refused! }));
}

const REFUSED_NAMES: Readonly<Record<string, string>> = {
  food: 'A food',
  water: 'A drink',
  check: 'A recovery check',
  session: 'A workout',
  set: 'A set',
  routine: 'A routine',
  program: 'A program',
  exercise: 'An exercise',
  profile: 'Your profile',
  lifting: 'Your lifting settings',
};

/** What to say about it in place of "Waiting to back up.", which would never end. Null when nothing was refused. */
export function refusedLine(s: LogState): string | null {
  const all = refusedRecords(s);
  const [first] = all;
  if (!first) return null;
  if (all.length > 1) return `${all.length} records could not be backed up. They are only on this iPhone.`;
  const { title, name, item } = (first.body ?? {}) as { title?: string; name?: string; item?: { name?: string } };
  const called = title ?? name ?? item?.name;
  const what = `${REFUSED_NAMES[first.kind] ?? 'A record'}${called ? `, ${called},` : ''}`;
  return `${what} ${first.reason === 'too_large' ? 'is too large to back up' : 'could not be backed up'}. It is only on this iPhone.`;
}

let counter = 0;
export const newId = () => `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;
