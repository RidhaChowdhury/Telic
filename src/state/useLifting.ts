import { useCallback, useEffect, useMemo, useRef } from 'react';

import { findExercise, libraryExercise } from '@/data/exercises/library';
import { linkOldLifts } from '@/data/exercises/match';
import { dayKey } from '@/domain/dates';
import {
  blockPhase,
  buildExercises,
  finishSession,
  planFor,
  starterProgram,
  type Exercise,
  type LiftingSettings,
  type ExercisePlan,
  type Program,
  type Routine,
} from '@/domain/lifting';
import { normalize } from '@/domain/lifting/routineEdit';
import type { LiftExercise, WeightUnit, WorkoutSession } from '@/domain/log';

import { useLog } from './LogContext';
import { activeProgram, newId, openSession } from './logStore';

export interface Lifting {
  readonly unit: WeightUnit;
  readonly settings: LiftingSettings;
  readonly program: Program | null;
  readonly routines: readonly Routine[];
  /** The lifting session in progress, if any. */
  readonly session: WorkoutSession | null;
  /** Library or custom exercise. */
  readonly find: (exerciseId: string) => Exercise | null;
  /** Adds the starter split the first time Lift is opened. Safe to call every time. */
  readonly seed: () => void;
  /** Starts a session from a routine with warm-ups and today's targets filled in. Does nothing if one is open. */
  readonly startRoutine: (routine: Routine, from?: { program: Program; dayIndex: number }, opts?: { lighter?: boolean }) => void;
  readonly startEmpty: () => void;
  /** Saves a change to the open session. Side effects of a rest (alerts, Lock Screen) follow by themselves: see WorkoutEffects. */
  readonly update: (change: (session: WorkoutSession) => WorkoutSession) => void;
  /** Ends the open session, moves the program on, and returns the session id for the summary screen. Null if none is open. */
  readonly finish: () => string | null;
  /** Deletes the open session. */
  readonly discard: () => void;
  /** Picker results. Adds in the order given. With `replace`, the first one takes that place instead. */
  readonly addToWorkout: (exerciseIds: readonly string[], replace?: number) => void;
  readonly addToRoutine: (routineId: string, exerciseIds: readonly string[], replaceKey?: string) => void;
}

/** Everything the lifting screens share. Rules live in src/domain/lifting; this only joins them to the log. */
export function useLifting(): Lifting {
  const { ready, state, addBulk, putSession, putRoutine, removeSession } = useLog();
  const { routines, sessions, lifting: settings, customExercises, programs } = state;
  const unit = state.profile.weightUnit;
  const program = activeProgram(state);
  const open = openSession(state);
  const session = open?.kind === 'lift' ? open : null;
  // The newest session, also before the next render: two changes in one tick both land.
  const newest = useRef(session);
  useEffect(() => {
    newest.current = session;
  }, [session]);

  const update = useCallback(
    (change: (s: WorkoutSession) => WorkoutSession) => {
      const s = newest.current;
      if (!s) return;
      const next = change(s);
      if (next === s) return;
      newest.current = next;
      putSession(next);
    },
    [putSession],
  );

  const find = useCallback((id: string) => findExercise(id, customExercises), [customExercises]);

  const seed = useCallback(() => {
    if (!ready || settings.seeded || programs.length > 0) return;
    const s = starterProgram(libraryExercise, newId);
    // Lifts typed by name before the library existed get its ids here, so their history and targets carry on.
    addBulk({ routines: s.routines, programs: [s.program], sessions: linkOldLifts(sessions) }, { seeded: true, activeProgramId: s.program.id });
  }, [ready, settings.seeded, programs.length, sessions, addBulk]);

  const start = useCallback(
    (title: string, exercises: readonly LiftExercise[], from: WorkoutSession['program']) => {
      if (open) return;
      const now = new Date();
      putSession({
        id: newId(),
        kind: 'lift',
        title,
        day: dayKey(now),
        startedAt: now.toISOString(),
        endedAt: null,
        exercises,
        run: null,
        mobility: null,
        notes: '',
        program: from,
        rest: null,
      });
    },
    [open, putSession],
  );

  const startRoutine = useCallback(
    (routine: Routine, from?: { program: Program; dayIndex: number }, { lighter = false }: { lighter?: boolean } = {}) => {
      const block = from?.program.kind === 'block' ? from.program.block : null;
      const built = buildExercises({ plans: routine.exercises, sessions, unit, settings, block, lighter });
      start(
        lighter ? `Lighter ${routine.name}` : routine.name,
        built.map((b) => b.exercise),
        {
          programId: from?.program.id ?? null,
          routineId: routine.id,
          dayIndex: from?.dayIndex ?? null,
          week: block?.week ?? null,
          deload: block !== null && blockPhase(block) === 'deload',
          ...(lighter ? { lighter } : {}),
        },
      );
    },
    [sessions, unit, settings, start],
  );

  const plansFor = useCallback(
    (ids: readonly string[]): ExercisePlan[] =>
      ids.flatMap((id) => {
        const e = findExercise(id, customExercises);
        return e ? [planFor(e, newId())] : [];
      }),
    [customExercises],
  );

  const addToWorkout = useCallback(
    (ids: readonly string[], replace?: number) => {
      if (!session) return;
      const old = replace === undefined ? undefined : session.exercises[replace];
      const others = session.exercises.filter((e) => e !== old);
      // Only the workout's first big lift warms up by default.
      const warm = others.some((e) => e.plan?.liftType === 'compound');
      const plans = plansFor(ids).map((p, i) => ({
        ...p,
        warmups: warm ? 0 : p.warmups,
        superset: i === 0 && old?.plan ? old.plan.superset : null,
        sets: i === 0 && old?.plan ? old.plan.sets : p.sets,
      }));
      const added = buildExercises({ plans, sessions, unit, settings }).map((b) => b.exercise);
      const exercises =
        old === undefined
          ? [...session.exercises, ...added]
          : session.exercises.flatMap((e) => {
              // A second swap: the lift that started here now leads to the newest one.
              if (e !== old) return [old.plan && e.swappedFor === old.plan.key ? { ...e, swappedFor: added[0]?.plan?.key } : e];
              const kept = e.sets.filter((s) => s.done);
              return kept.length ? [{ ...e, sets: kept, swappedFor: added[0]?.plan?.key }, ...added] : added;
            });
      // Positions move when a lift is swapped after some of its sets were done.
      const upNext = old ? (added[0]?.plan?.key ?? null) : session.upNext;
      putSession({ ...session, exercises, upNext, rest: old ? null : session.rest, lastSet: old ? null : session.lastSet });
    },
    [session, plansFor, sessions, unit, settings, putSession],
  );

  const addToRoutine = useCallback(
    (routineId: string, ids: readonly string[], replaceKey?: string) => {
      const routine = routines.find((r) => r.id === routineId);
      if (!routine) return;
      const plans = plansFor(ids);
      putRoutine({
        ...routine,
        exercises: normalize(
          replaceKey
            ? routine.exercises.flatMap((e) => (e.key === replaceKey ? plans.map((p, i) => (i === 0 ? { ...p, sets: e.sets, superset: e.superset } : p)) : [e]))
            : [...routine.exercises, ...plans],
        ),
      });
    },
    [routines, plansFor, putRoutine],
  );

  const finish = useCallback(() => {
    const s = newest.current;
    if (!s) return null;
    newest.current = null;
    const out = finishSession(s, programs, routines, Date.now());
    addBulk({ sessions: [out.session], programs: out.program ? [out.program] : [] });
    return s.id;
  }, [programs, routines, addBulk]);

  return useMemo(
    () => ({
      unit,
      settings,
      program,
      routines: [...routines].sort((a, b) => a.order - b.order),
      session,
      find,
      seed,
      startRoutine,
      startEmpty: () => start('Workout', [], null),
      update,
      finish,
      discard: () => {
        if (session) removeSession(session.id);
      },
      addToWorkout,
      addToRoutine,
    }),
    [unit, settings, program, routines, session, find, seed, startRoutine, start, update, finish, removeSession, addToWorkout, addToRoutine],
  );
}
