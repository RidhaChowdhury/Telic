import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { backendConfigured, getConsents, pullEntries, pushChanges, putConsents } from '@/data/api';
import { saysFull } from '@/data/db/problem';
import { createLogPersistence, LogProblem } from '@/data/logPersistence';
import { dayKey } from '@/domain/dates';
import {
  mealFor,
  type CoachPrefs,
  type FoodItem,
  type FoodSource,
  type Meal,
  type Profile,
  type RecoveryCheck,
  type WorkoutKind,
  type WorkoutSession,
} from '@/domain/log';

import type { Exercise, LiftingSettings, Program, Routine } from '@/domain/lifting';

import { answersTold, BACKUP_WORDING } from './backup';
import { BACKUP_KINDS, drinkAt, EMPTY_LOG, logReducer, newId, type Entitlement, type LogAction, type LogState } from './logStore';
import { runRestore, runSync } from './syncRun';

const SAVE_DELAY_MS = 400;

/** Shown in place of the app. Whatever is logged now would not be kept. */
const PROBLEM: Readonly<Record<LogProblem['what'], string>> = {
  update: 'Your log could not be updated. Nothing was lost.',
  open: 'Your log could not be opened. Nothing was changed.',
};

const inWords = (e: unknown) => {
  const { what, full } = e instanceof LogProblem ? e : { what: 'open' as const, full: false };
  return `${PROBLEM[what]} ${full ? 'This iPhone is full. Free up some space and try again.' : 'Try again, or close Telic and open it again.'}`;
};

/** Shown with the app, while what is on screen is more than what was kept. */
const notSaved = (e: unknown) =>
  `Your latest changes are not saved yet. ${saysFull(e) ? 'This iPhone is full. Free up some space and keep Telic open.' : 'Keep Telic open while it tries again.'}`;

interface LogApi {
  /** True once the log was read. Until then nothing can be logged. */
  ready: boolean;
  /** Why the log on this phone cannot be used, in words for the person. Then `ready` stays false. */
  problem: string | null;
  /** Tries to read the log again. */
  openAgain: () => void;
  /** Words for the person while the last save did not work, or null. */
  unsaved: string | null;
  /** Tries to save again now. */
  saveNow: () => void;
  state: LogState;
  updateProfile: (patch: Partial<Profile>) => void;
  setPrefs: (prefs: CoachPrefs) => void;
  logFood: (item: FoodItem, quantity: number, source: FoodSource, meal?: Meal) => void;
  removeFood: (id: string) => void;
  addWater: (ml: number) => void;
  removeWater: (id: string) => void;
  startSession: (kind: WorkoutKind, title: string, routineId?: string | null) => WorkoutSession;
  putSession: (s: WorkoutSession) => void;
  putRoutine: (r: Routine) => void;
  removeRoutine: (id: string) => void;
  putProgram: (p: Program) => void;
  removeProgram: (id: string) => void;
  putExercise: (e: Exercise) => void;
  updateLifting: (patch: Partial<LiftingSettings>) => void;
  /** Several records in one step: the starter split, or an import. */
  addBulk: (add: Extract<LogAction, { type: 'bulk' }>['add'], lifting?: Partial<LiftingSettings>) => void;
  removeSession: (id: string) => void;
  /** Water is not part of it: that is `addWater`. */
  putCheck: (patch: Partial<Omit<RecoveryCheck, 'day' | 'waterMl'>>, day?: string) => void;
  /** Yes or no to "Back up to Telic". A no stops sending at once and takes nothing off this phone. */
  answerBackup: (granted: boolean) => void;
  /** Sends the answers that wait. False when the server did not get them. */
  tellAnswers: () => Promise<boolean>;
  setEntitlement: (e: Entitlement) => void;
  sync: () => Promise<void>;
  /** After sign-in: bring back what this person backed up. Added to this phone's log, never in place of it. */
  restoreFromServer: () => Promise<'restored' | 'nothing' | 'failed'>;
  syncError: string | null;
}

const SAVE_RETRY_MS = 5000;
const SYNC_DELAY_MS = 8000;
const SYNC_RETRY_MS = 60_000;

const Ctx = createContext<LogApi | null>(null);

export function LogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(EMPTY_LOG);
  const [ready, setReady] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const latest = useRef(state);
  // `latest` moves with the action, not with the next render: a sync reads it between two calls, and a no counts at once.
  const loaded = useRef(false);
  const dispatch = useCallback((a: LogAction) => {
    // A log that was not read is not an empty one. An edit to it would be shown and then lost.
    if (!loaded.current) return;
    latest.current = logReducer(latest.current, a);
    setState(latest.current);
  }, []);

  const [store] = useState(createLogPersistence);
  const [problem, setProblem] = useState<string | null>(null);
  const loading = useRef<Promise<void> | null>(null);
  const load = useCallback(() => {
    if (loaded.current) return;
    loading.current ??= store
      .load()
      .then(
        (log) => {
          loaded.current = true;
          dispatch({ type: 'load', state: log });
          setProblem(null);
          setReady(true);
        },
        (e: unknown) => setProblem(inWords(e)),
      )
      .finally(() => {
        loading.current = null;
      });
  }, [store, dispatch]);

  // Asked again when the person comes back, who may have made some space.
  useEffect(() => {
    load();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') load();
    });
    return () => sub.remove();
  }, [load]);

  const [unsaved, setUnsaved] = useState<string | null>(null);
  const saveNow = useCallback(() => {
    store.save(latest.current).then(
      () => setUnsaved(null),
      (e: unknown) => setUnsaved(notSaved(e)),
    );
  }, [store]);

  // Persist after changes settle. Never before the first load, or an empty
  // state would overwrite what is on disk.
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(saveNow, SAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [state, ready, saveNow]);

  // A save that did not work is tried again without waiting for the next change.
  useEffect(() => {
    if (!unsaved) return;
    const t = setInterval(saveNow, SAVE_RETRY_MS);
    return () => clearInterval(t);
  }, [unsaved, saveNow]);

  // Leaving the app saves at once, so a set ticked just before it is swiped away is kept. Coming back saves too: the
  // person may have made room.
  useEffect(() => {
    if (!ready) return;
    const sub = AppState.addEventListener('change', saveNow);
    return () => sub.remove();
  }, [ready, saveNow]);

  const syncing = useRef<Promise<void> | null>(null);
  const [retries, setRetries] = useState(0);
  /** One at a time. Asked for while one runs, it is that one. */
  const sync = useCallback((): Promise<void> => {
    if (!backendConfigured() || !loaded.current) return Promise.resolve();
    syncing.current ??= runSync(() => latest.current, dispatch, { putConsents, getConsents, pullEntries, pushChanges })
      .then(
        () => setSyncError(null),
        (e: unknown) => {
          setSyncError(e instanceof Error ? e.message : String(e));
          setRetries((n) => n + 1);
        },
      )
      .finally(() => {
        syncing.current = null;
      });
    return syncing.current;
  }, [dispatch]);

  // Back up a moment after the last change, and keep trying while there is no connection.
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => void sync(), retries > 0 && syncError ? SYNC_RETRY_MS : SYNC_DELAY_MS);
    return () => clearTimeout(t);
  }, [ready, state.rev, retries, syncError, sync]);

  const restoreFromServer = useCallback(async () => {
    return backendConfigured() ? runRestore(pullEntries, dispatch) : 'nothing';
  }, [dispatch]);

  const tellAnswers = useCallback(() => answersTold(() => Object.keys(latest.current.consentOutbox).length > 0, sync), [sync]);

  const answerBackup = useCallback(
    (granted: boolean) => {
      // The later answer counts on the server, so an answer must never look older than the one before it.
      const before = BACKUP_KINDS.map((k) => Date.parse(latest.current.consents[k]?.at ?? '') || 0);
      const at = new Date(Math.max(Date.now(), ...before.map((t) => t + 1))).toISOString();
      dispatch({ type: 'consent', kinds: BACKUP_KINDS, granted, at, wording: BACKUP_WORDING });
      void sync();
    },
    [dispatch, sync],
  );

  // Sync when the app comes back to the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') sync();
    });
    return () => sub.remove();
  }, [sync]);

  const api = useMemo<LogApi>(
    () => ({
      ready,
      problem,
      openAgain: load,
      unsaved,
      saveNow,
      state,
      syncError,
      sync,
      restoreFromServer,
      tellAnswers,
      answerBackup,
      updateProfile: (patch) => dispatch({ type: 'profile', patch }),
      setPrefs: (prefs) => dispatch({ type: 'prefs', prefs }),
      logFood: (item, quantity, source, meal) => {
        const now = new Date();
        dispatch({
          type: 'food/add',
          entry: { id: newId(), day: dayKey(now), at: now.toISOString(), meal: meal ?? mealFor(now), item, quantity, source },
        });
      },
      removeFood: (id) => dispatch({ type: 'food/remove', id }),
      addWater: (ml) => dispatch({ type: 'water/add', entry: drinkAt(new Date(), ml, newId()) }),
      removeWater: (id) => dispatch({ type: 'water/remove', id }),
      startSession: (kind, title, routineId = null) => {
        const now = new Date();
        const session: WorkoutSession = {
          id: newId(),
          kind,
          title,
          day: dayKey(now),
          startedAt: now.toISOString(),
          endedAt: null,
          exercises: [],
          run: kind === 'run' ? { distanceKm: null, durationSec: null } : null,
          mobility: kind === 'mobility' && routineId ? { routineId, done: [] } : null,
          notes: '',
        };
        dispatch({ type: 'session/put', session });
        return session;
      },
      putSession: (session) => dispatch({ type: 'session/put', session }),
      putRoutine: (routine) => dispatch({ type: 'routine/put', routine }),
      removeRoutine: (id) => dispatch({ type: 'routine/remove', id }),
      putProgram: (program) => dispatch({ type: 'program/put', program }),
      removeProgram: (id) => dispatch({ type: 'program/remove', id }),
      putExercise: (exercise) => dispatch({ type: 'exercise/put', exercise }),
      updateLifting: (patch) => dispatch({ type: 'lifting', patch }),
      addBulk: (add, lifting) => dispatch({ type: 'bulk', add, lifting }),
      removeSession: (id) => dispatch({ type: 'session/remove', id }),
      putCheck: (patch, day) => {
        const d = day ?? dayKey(new Date());
        const prev = latest.current.checks.find((c) => c.day === d);
        dispatch({
          type: 'check/put',
          check: { day: d, viewedAt: prev?.viewedAt ?? null, feel: prev?.feel ?? null, ...patch, waterMl: 0 },
        });
      },
      setEntitlement: (value) => dispatch({ type: 'entitlement', value }),
    }),
    [ready, problem, load, unsaved, saveNow, state, syncError, sync, restoreFromServer, tellAnswers, answerBackup, dispatch],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useLog(): LogApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLog must be used inside LogProvider');
  return v;
}
