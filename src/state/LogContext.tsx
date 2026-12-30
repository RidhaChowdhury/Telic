import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { backendConfigured, pullEntries, pushChanges, putConsents } from '@/data/api';
import { createLogPersistence } from '@/data/logPersistence';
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

import { BACKUP_WORDING } from './backup';
import {
  BACKUP_KINDS,
  EMPTY_LOG,
  isEmptyLog,
  logReducer,
  newId,
  stateFromEntries,
  type Entitlement,
  type LogAction,
  type LogState,
} from './logStore';
import { runSync } from './syncRun';

const SAVE_DELAY_MS = 400;

interface LogApi {
  ready: boolean;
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
  setEntitlement: (e: Entitlement) => void;
  sync: () => Promise<void>;
  /** After sign-in on a fresh install: pull this person's data back. Never overwrites local logs. */
  restoreFromServer: () => Promise<'restored' | 'nothing' | 'failed'>;
  syncError: string | null;
}

const SYNC_DELAY_MS = 8000;
const SYNC_RETRY_MS = 60_000;

const Ctx = createContext<LogApi | null>(null);

export function LogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(EMPTY_LOG);
  const [ready, setReady] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const latest = useRef(state);
  // `latest` moves with the action, not with the next render: a sync reads it between two calls, and a no counts at once.
  const dispatch = useCallback((a: LogAction) => {
    latest.current = logReducer(latest.current, a);
    setState(latest.current);
  }, []);

  const store = useRef<ReturnType<typeof createLogPersistence> | null>(null);
  useEffect(() => {
    const p = createLogPersistence();
    store.current = p;
    p.load()
      .then((loaded) => dispatch({ type: 'load', state: loaded }))
      .catch(() => {
        // Don't save over data we failed to read.
        store.current = null;
      })
      .finally(() => setReady(true));
  }, [dispatch]);

  // Persist after changes settle. Never before the first load, or an empty
  // state would overwrite what is on disk.
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      store.current?.save(state).catch(() => undefined);
    }, SAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [state, ready]);

  // Leaving the app saves at once, so a set ticked just before it is swiped away is kept.
  useEffect(() => {
    if (!ready) return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') store.current?.save(latest.current).catch(() => undefined);
    });
    return () => sub.remove();
  }, [ready]);

  const syncing = useRef(false);
  const [retries, setRetries] = useState(0);
  const sync = useCallback(async () => {
    if (!backendConfigured() || syncing.current) return;
    syncing.current = true;
    try {
      await runSync(() => latest.current, dispatch, { putConsents, pushChanges });
      setSyncError(null);
    } catch (e) {
      setSyncError(e instanceof Error ? e.message : String(e));
      setRetries((n) => n + 1);
    } finally {
      syncing.current = false;
    }
  }, [dispatch]);

  // Back up a moment after the last change, and keep trying while there is no connection.
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => void sync(), retries > 0 && syncError ? SYNC_RETRY_MS : SYNC_DELAY_MS);
    return () => clearTimeout(t);
  }, [ready, state.rev, retries, syncError, sync]);

  const restoreFromServer = useCallback(async () => {
    if (!backendConfigured() || !isEmptyLog(latest.current)) return 'nothing';
    try {
      const entries = await pullEntries();
      if (entries.length === 0 || !isEmptyLog(latest.current)) return 'nothing';
      // The server holds a copy, so the backup line must not say that everything is only on this iPhone.
      dispatch({ type: 'load', state: { ...stateFromEntries(entries, latest.current), lastSyncAt: new Date().toISOString() } });
      return 'restored';
    } catch {
      return 'failed';
    }
  }, [dispatch]);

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
      state,
      syncError,
      sync,
      restoreFromServer,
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
      addWater: (ml) => {
        const now = new Date();
        dispatch({ type: 'water/add', entry: { id: newId(), day: dayKey(now), at: now.toISOString(), ml, vessel: null } });
      },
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
    [ready, state, syncError, sync, restoreFromServer, answerBackup, dispatch],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useLog(): LogApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLog must be used inside LogProvider');
  return v;
}
