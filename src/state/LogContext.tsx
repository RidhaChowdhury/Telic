import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { createStore, useStore, type StoreApi } from 'zustand';

import type { ConsentKind } from '@/contracts/consent';
import { backendConfigured, getConsents, pullEntries, pushChanges, putConsents } from '@/data/api';
import { saysFull } from '@/data/db/problem';
import { keepDeleting, readDeleting } from '@/data/deleting';
import { createLogPersistence, LogProblem } from '@/data/logPersistence';

import { answersTold, BACKUP_WORDING } from './backup';
import { switchKind } from './consent';
import { logEdits, type LogEdits } from './logActions';
import { BACKUP_KINDS, EMPTY_LOG, hasYes, logReducer, type LogAction, type LogState } from './logStore';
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

/** A no to everything that has a yes, so that nothing is sent from here on. */
function stopped(log: LogState): LogState {
  const on = (Object.keys(log.consents) as ConsentKind[]).filter((k) => hasYes(log, k));
  return on.reduce((s, kind) => logReducer(s, switchKind(s, kind, false, new Date().toISOString())), log);
}

/** What the store holds. A screen reads the part it shows with `useLog`, and is drawn again only when that changes. */
export interface LogSnapshot {
  /** True once the log was read. Until then nothing can be logged. */
  ready: boolean;
  /** Why the log on this phone cannot be used, in words for the person. Then `ready` stays false. */
  problem: string | null;
  /** Words for the person while the last save did not work, or null. */
  unsaved: string | null;
  syncError: string | null;
  log: LogState;
}

/** What can be done. These never change while the app runs, so asking for them draws nothing again. */
export interface LogActions extends LogEdits {
  /** The log as it is now, for a tap that needs more of it than the screen shows. Never for drawing. */
  current: () => LogState;
  /** Tries to read the log again. */
  openAgain: () => void;
  /** Tries to save again now. */
  saveNow: () => void;
  /** Yes or no to "Back up to Telic". A no stops sending at once and takes nothing off this phone. */
  answerBackup: (granted: boolean) => void;
  /** Sends the answers that wait. False when the server did not get them. */
  tellAnswers: () => Promise<boolean>;
  sync: () => Promise<void>;
  /** After sign-in: bring back what this person backed up. Added to this phone's log, never in place of it. */
  restoreFromServer: () => Promise<'restored' | 'nothing' | 'failed'>;
  /** A tap on one switch under Sent to Telic. */
  answerKind: (kind: ConsentKind, on: boolean) => void;
  /** A no to everything that has a yes. */
  stopSending: () => void;
  /** Runs something while nothing is synced, after a sync that was on its way has ended. */
  withoutSync: <T>(work: () => Promise<T>) => Promise<T>;
  /** Takes the whole log off this phone, now. */
  eraseLog: () => Promise<void>;
}

const SAVE_RETRY_MS = 5000;
const SYNC_DELAY_MS = 8000;
const SYNC_RETRY_MS = 60_000;

const Ctx = createContext<{ store: StoreApi<LogSnapshot>; actions: LogActions } | null>(null);

const emptyStore = () =>
  createStore<LogSnapshot>(() => ({ ready: false, problem: null, unsaved: null, syncError: null, log: EMPTY_LOG }));

export function LogProvider({ children }: { children: ReactNode }) {
  const [snapshot] = useState(emptyStore);
  const current = useCallback(() => snapshot.getState().log, [snapshot]);
  // The store moves with the action, not with the next draw: a sync reads it between two calls, and a no counts at once.
  const dispatch = useCallback(
    (a: LogAction) => {
      // A log that was not read is not an empty one. An edit to it would be shown and then lost.
      if (!snapshot.getState().ready) return;
      snapshot.setState((s) => ({ log: logReducer(s.log, a) }));
    },
    [snapshot],
  );

  const [store] = useState(createLogPersistence);
  const loading = useRef<Promise<void> | null>(null);
  const load = useCallback(() => {
    if (snapshot.getState().ready) return;
    loading.current ??= Promise.all([store.load(), readDeleting()])
      .then(
        ([kept, deleting]) => {
          // Closed in the middle of deleting: the server may have part of it gone, and must not be sent it again.
          if (deleting === 'started') void keepDeleting('unfinished').catch(() => undefined);
          const log = deleting === 'started' ? stopped(kept) : kept;
          // In one step, so that nobody sees a log that is ready and still empty.
          snapshot.setState({ log: logReducer(current(), { type: 'load', state: log }), problem: null, ready: true });
        },
        (e: unknown) => snapshot.setState({ problem: inWords(e) }),
      )
      .finally(() => {
        loading.current = null;
      });
  }, [store, snapshot, current]);

  // Asked again when the person comes back, who may have made some space.
  useEffect(() => {
    load();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') load();
    });
    return () => sub.remove();
  }, [load]);

  const saveNow = useCallback(() => {
    store.save(current()).then(
      () => snapshot.setState({ unsaved: null }),
      (e: unknown) => snapshot.setState({ unsaved: notSaved(e) }),
    );
  }, [store, snapshot, current]);

  // Persist after changes settle. Never before the first load, or an empty state would overwrite what is on disk.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const stop = snapshot.subscribe((s, before) => {
      if (!s.ready || (s.log === before.log && before.ready)) return;
      clearTimeout(t);
      t = setTimeout(saveNow, SAVE_DELAY_MS);
    });
    return () => {
      stop();
      clearTimeout(t);
    };
  }, [snapshot, saveNow]);

  // A save that did not work is tried again without waiting for the next change.
  const unsaved = useStore(snapshot, (s) => s.unsaved);
  useEffect(() => {
    if (!unsaved) return;
    const t = setInterval(saveNow, SAVE_RETRY_MS);
    return () => clearInterval(t);
  }, [unsaved, saveNow]);

  // Leaving the app saves at once, so a set ticked just before it is swiped away is kept. Coming back saves too: the
  // person may have made room.
  useEffect(() => {
    const sub = AppState.addEventListener('change', () => {
      if (snapshot.getState().ready) saveNow();
    });
    return () => sub.remove();
  }, [snapshot, saveNow]);

  const syncing = useRef<Promise<void> | null>(null);
  const held = useRef(false);
  const retries = useRef(0);
  const backUpLater = useRef<() => void>(() => undefined);
  /** One at a time. Asked for while one runs, it is that one. */
  const sync = useCallback((): Promise<void> => {
    if (!backendConfigured() || held.current || !snapshot.getState().ready) return Promise.resolve();
    syncing.current ??= runSync(current, dispatch, { putConsents, getConsents, pullEntries, pushChanges })
      .then(
        () => snapshot.setState({ syncError: null }),
        (e: unknown) => {
          snapshot.setState({ syncError: e instanceof Error ? e.message : String(e) });
          retries.current += 1;
          backUpLater.current();
        },
      )
      .finally(() => {
        syncing.current = null;
      });
    return syncing.current;
  }, [snapshot, current, dispatch]);

  // Back up a moment after the last change, and keep trying while there is no connection.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(t);
      t = setTimeout(() => void sync(), retries.current > 0 && snapshot.getState().syncError ? SYNC_RETRY_MS : SYNC_DELAY_MS);
    };
    backUpLater.current = later;
    const stop = snapshot.subscribe((s, before) => {
      if (s.ready && (!before.ready || s.log.rev !== before.log.rev || s.syncError !== before.syncError)) later();
    });
    return () => {
      stop();
      clearTimeout(t);
    };
  }, [snapshot, sync]);

  const restoreFromServer = useCallback(async () => {
    return backendConfigured() ? runRestore(pullEntries, dispatch) : 'nothing';
  }, [dispatch]);

  const tellAnswers = useCallback(
    () => answersTold(() => Object.keys(current().consentOutbox).length > 0, sync),
    [current, sync],
  );

  const answerBackup = useCallback(
    (granted: boolean) => {
      // The later answer counts on the server, so an answer must never look older than the one before it.
      const before = BACKUP_KINDS.map((k) => Date.parse(current().consents[k]?.at ?? '') || 0);
      const at = new Date(Math.max(Date.now(), ...before.map((t) => t + 1))).toISOString();
      dispatch({ type: 'consent', kinds: BACKUP_KINDS, granted, at, wording: BACKUP_WORDING });
      // A yes given by hand ends the wait that a delete left behind.
      if (granted) void keepDeleting(null).catch(() => undefined);
      void sync();
    },
    [current, dispatch, sync],
  );

  const answerKind = useCallback(
    (kind: ConsentKind, on: boolean) => {
      dispatch(switchKind(current(), kind, on, new Date().toISOString()));
      if (on) void keepDeleting(null).catch(() => undefined);
      void sync();
    },
    [current, dispatch, sync],
  );

  const stopSending = useCallback(() => snapshot.setState({ log: stopped(current()) }), [snapshot, current]);

  const withoutSync = useCallback(async <T,>(work: () => Promise<T>): Promise<T> => {
    held.current = true;
    try {
      await syncing.current;
      return await work();
    } finally {
      held.current = false;
    }
  }, []);

  const eraseLog = useCallback(async () => {
    const erased = store.erase();
    // In the same step: a save that was waiting must find the empty log.
    snapshot.setState({ log: EMPTY_LOG, syncError: null, unsaved: null });
    await erased;
  }, [store, snapshot]);

  // Sync when the app comes back to the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') sync();
    });
    return () => sub.remove();
  }, [sync]);

  // Everything here reads the store when it is called, so this is made once and asking for it draws nothing.
  const value = useMemo(
    () => ({
      store: snapshot,
      actions: {
        ...logEdits(dispatch, current),
        current,
        openAgain: load,
        saveNow,
        answerBackup,
        tellAnswers,
        sync,
        restoreFromServer,
        answerKind,
        stopSending,
        withoutSync,
        eraseLog,
      } satisfies LogActions,
    }),
    [
      snapshot,
      dispatch,
      current,
      load,
      saveNow,
      answerBackup,
      tellAnswers,
      sync,
      restoreFromServer,
      answerKind,
      stopSending,
      withoutSync,
      eraseLog,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function useLogContext(hook: string) {
  const v = useContext(Ctx);
  if (!v) throw new Error(`${hook} must be used inside LogProvider`);
  return v;
}

/**
 * Reads one thing from the store. Return something the store already holds, or a number or a line made from it: a new
 * list or object made here would never be equal to the last one.
 */
export function useLog<T>(select: (s: LogSnapshot) => T): T {
  return useStore(useLogContext('useLog').store, select);
}

export function useLogActions(): LogActions {
  return useLogContext('useLogActions').actions;
}
