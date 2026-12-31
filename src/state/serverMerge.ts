import type { ConsentKind } from '@/contracts/consent';
import {
  bodyReader,
  idParts,
  isSingle,
  liftsIn,
  sessionOf,
  setsWith,
  SINGLES,
  withBodies,
  type Answer,
  type Base,
  type LiftHead,
  type LogState,
  type Mark,
  type Marks,
  type OneSet,
  type Split,
  type WaterEntry,
} from '@/data/logModel';
import { isWhole, splitSession } from '@/contracts/sessionParts';
import { editTime, fillCheck, justAfter, mergeFields, sameContent, type RecoveryCheck } from '@/domain/log';

import type { LogAction } from './logStore';
import { BACKUP_KINDS, consentFor, hasYes } from './outgoing';

/** What is heard from the server, put into the log: records, and the answers about consent. */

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

/**
 * A backup made by an older build holds a workout with its sets inside. Here and on the server a set is a record of its
 * own, so such a workout is taken apart. `apart` names what has to be sent for the server to hold it that way too.
 */
function takenApart(page: Page): { page: Page; apart: readonly string[] } {
  const apart: string[] = [];
  const entries = page.entries.flatMap((e) => {
    const { body } = e;
    if (!e.id.startsWith('session:') || !isWhole(body) || body.exercises.length === 0) return [e];
    const { session, sets } = splitSession(body);
    const own = sets.map((set) => ({ id: `set:${set.id}`, body: set as unknown, updatedAt: e.updatedAt }));
    apart.push(e.id, ...own.map((x) => x.id));
    return [{ ...e, body: session as unknown }, ...own];
  });
  return { page: { ...page, entries }, apart };
}

export function received(s: LogState, heard: Page, now: string, all: boolean): LogState {
  const { page, apart } = takenApart(heard);
  const d = desk(s, now);
  const how = all ? 'all' : 'next';
  for (const { id, body, updatedAt, version = 0 } of page.entries) d.hear(id, body, { version, editedAt: updatedAt }, how);
  for (const id of apart) {
    const mark = d.marks[id];
    if (mark) d.marks[id] = { ...mark, dirty: true };
  }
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

export function synced(s: LogState, a: Extract<LogAction, { type: 'synced' }>, now: string): LogState {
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

export function answered(s: LogState, a: Extract<LogAction, { type: 'consent' }>): LogState {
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
export function consentsSynced(s: LogState, a: Extract<LogAction, { type: 'consents/synced' }>, now: string): LogState {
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
