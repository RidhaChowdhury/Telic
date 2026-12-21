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
import { DEFAULT_LIFTING, type Exercise, type LiftingSettings, type Program, type Routine } from '@/domain/lifting/types';
import type { DayKey } from '@/domain/types';

/**
 * Everything the user logs in Telic, as one serialisable object. Pure reducer
 * so it can be tested without React; LogContext.tsx persists it and syncs it.
 */
export type Entitlement = 'free' | 'pro';

export interface LogState {
  readonly version: 1;
  readonly profile: Profile;
  readonly prefs: CoachPrefs;
  readonly food: readonly FoodEntry[];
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
  readonly rev: number;
  readonly lastSyncAt: string | null;
}

export const EMPTY_LOG: LogState = {
  version: 1,
  profile: DEFAULT_PROFILE,
  prefs: DEFAULT_PREFS,
  food: [],
  sessions: [],
  checks: [],
  routines: [],
  programs: [],
  customExercises: [],
  lifting: DEFAULT_LIFTING,
  entitlement: 'free',
  outbox: {},
  rev: 0,
  lastSyncAt: null,
};

export type LogAction =
  | { type: 'load'; state: LogState }
  | { type: 'profile'; patch: Partial<Profile> }
  | { type: 'prefs'; prefs: CoachPrefs }
  | { type: 'food/add'; entry: FoodEntry }
  | { type: 'food/remove'; id: string }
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
  | { type: 'bulk'; add: Partial<Pick<LogState, 'sessions' | 'routines' | 'programs' | 'customExercises'>>; lifting?: Partial<LiftingSettings> }
  | { type: 'entitlement'; value: Entitlement }
  | { type: 'synced'; sent: Readonly<Record<string, number>>; at: string };

type Change = Omit<LogState, 'outbox' | 'rev'>;

export function logReducer(s: LogState, a: LogAction): LogState {
  if (a.type === 'load') return a.state;
  if (a.type === 'entitlement') return { ...s, entitlement: a.value };
  if (a.type === 'synced') {
    const outbox: Record<string, number> = {};
    for (const [id, rev] of Object.entries(s.outbox)) if (a.sent[id] !== rev) outbox[id] = rev;
    return { ...s, outbox, lastSyncAt: a.at };
  }
  const [next, changed] = apply(s, a);
  const rev = s.rev + 1;
  const outbox: Record<string, number> = { ...s.outbox };
  for (const id of typeof changed === 'string' ? [changed] : changed) outbox[id] = rev;
  return { ...s, ...next, rev, outbox };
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

function apply(
  s: LogState,
  a: Exclude<LogAction, { type: 'load' | 'entitlement' | 'synced' }>,
): [Partial<Change>, string | readonly string[]] {
  switch (a.type) {
    case 'profile':
      return [{ profile: { ...s.profile, ...a.patch } }, 'profile'];
    case 'prefs':
      return [{ prefs: a.prefs }, 'prefs'];
    case 'food/add':
      return [{ food: [...s.food, a.entry] }, `food:${a.entry.id}`];
    case 'food/remove':
      return [{ food: s.food.filter((f) => f.id !== a.id) }, `food:${a.id}`];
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
      const programs = s.programs.map((p) => {
        if (!touched.includes(p)) return p;
        const at = p.days.map((d, i) => (d === a.id ? i : -1)).filter((i) => i >= 0);
        const shift = (i: number) => i - at.filter((x) => x < i).length;
        return {
          ...p,
          days: p.days.filter((d) => d !== a.id),
          position: shift(p.position),
          block: p.block && { ...p.block, done: p.block.done.filter((i) => !at.includes(i)).map(shift) },
        };
      });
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
export const checkOn = (s: LogState, day: DayKey) => s.checks.find((c) => c.day === day) ?? null;
export const activeProgram = (s: LogState): Program | null => s.programs.find((p) => p.id === s.lifting.activeProgramId) ?? s.programs[0] ?? null;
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
export function pendingChanges(s: LogState): { id: string; deleted: boolean; body: unknown }[] {
  return Object.keys(s.outbox).map((id) => {
    const [kind, key] = id.split(':') as [string, string | undefined];
    const body =
      kind === 'profile'
        ? s.profile
        : kind === 'prefs'
          ? s.prefs
          : kind === 'food'
            ? s.food.find((f) => f.id === key)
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

let counter = 0;
export const newId = () => `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** True when nothing has been logged on this phone yet (a fresh install). */
export function isEmptyLog(s: LogState): boolean {
  return s.food.length === 0 && s.sessions.length === 0 && s.checks.length === 0;
}

/**
 * Rebuilds a log from the server's entries (restore on a new phone). The
 * inverse of pendingChanges: ids are "kind:key", bodies are the phone's JSON.
 */
export function stateFromEntries(entries: readonly { id: string; body: unknown }[], base: LogState = EMPTY_LOG): LogState {
  let profile = base.profile;
  let prefs = base.prefs;
  const food: FoodEntry[] = [];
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
    else if (kind === 'session') sessions.push(e.body as WorkoutSession);
    else if (kind === 'check') checks.push(e.body as RecoveryCheck);
    else if (kind === 'routine') routines.push(e.body as Routine);
    else if (kind === 'program') programs.push(e.body as Program);
    else if (kind === 'exercise') customExercises.push(e.body as Exercise);
    else if (kind === 'lifting') lifting = { ...DEFAULT_LIFTING, ...(e.body as Partial<LiftingSettings>) };
  }
  return { ...base, profile, prefs, food, sessions, checks, routines, programs, customExercises, lifting, outbox: {} };
}
