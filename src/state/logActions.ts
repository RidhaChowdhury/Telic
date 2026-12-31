import { dayKey } from '@/domain/dates';
import { limitProfile } from '@/domain/goal';
import type { Exercise, LiftingSettings, Program, Routine } from '@/domain/lifting';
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

import { drinkAt, newId, type Entitlement, type LogAction, type LogState } from './logStore';

export interface LogEdits {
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
  setEntitlement: (e: Entitlement) => void;
  /** Records no list holds, by sync id: a goal, the week, the food target. One without a body is removed. */
  putRecords: (bodies: Readonly<Record<string, unknown>>) => void;
}

/** What the person can change. `current` is the log as it is this moment, also before the next draw. */
export function logEdits(dispatch: (a: LogAction) => void, current: () => LogState): LogEdits {
  return {
    // No screen stores a target weight or a year of birth around the safety rules.
    updateProfile: (patch) => dispatch({ type: 'profile', patch: limitProfile(current().profile, patch, new Date()) }),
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
      const prev = current().checks.find((c) => c.day === d);
      dispatch({
        type: 'check/put',
        check: { day: d, viewedAt: prev?.viewedAt ?? null, feel: prev?.feel ?? null, ...patch, waterMl: 0 },
      });
    },
    setEntitlement: (value) => dispatch({ type: 'entitlement', value }),
    putRecords: (bodies) => dispatch({ type: 'records/put', bodies }),
  };
}
