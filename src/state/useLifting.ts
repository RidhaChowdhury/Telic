import { useCallback, useEffect, useMemo, useRef } from 'react';

import type { BodyOf } from '@/contracts/records';
import { checkSetting } from '@/contracts/settings';
import { findExercise, LIBRARY, libraryExercise } from '@/data/exercises/library';
import { linkOldLifts } from '@/data/exercises/match';
import { muscleGroup } from '@/data/exercises/search';
import type { LogState } from '@/data/logModel';
import { dayKey } from '@/domain/dates';
import {
  blockPhase,
  buildExercises,
  finishSession,
  isLighter,
  planFor,
  programOf,
  starterProgram,
  type Exercise,
  type LiftingSettings,
  type ExercisePlan,
  type Formula,
  type Program,
  type Routine,
} from '@/domain/lifting';
import { liftDay, routineToday, type LiftDay, type LiftLog } from '@/domain/lifting/day';
import { swapLift } from '@/domain/lifting/edit';
import { normalize } from '@/domain/lifting/routineEdit';
import type { LiftExercise, WeightUnit, WorkoutSession } from '@/domain/log';
import type { DayKey } from '@/domain/types';

import { useLog, useLogActions } from './LogContext';
import { newId } from './logStore';
import { activeProgram, openSession } from './training';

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
  /** Makes the first plan: of the person's routines, or the starter split when there are none. Returns its id. */
  readonly buildPlan: () => string;
  /**
   * Starts a session from a routine with warm-ups and today's targets filled in, without the lifts that are out today.
   * Does nothing if one is open.
   */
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

type Kinds = 'planned' | 'situation';
type FromLog = Pick<LogState, 'programs' | 'lifting' | 'routines' | 'sessions' | 'loose' | 'customExercises'>;

/** The records the log has no list of its own for. */
const looseOf = <K extends Kinds>(loose: LogState['loose'], kind: K): BodyOf<K>[] =>
  Object.entries(loose).flatMap(([id, body]) => (id.startsWith(`${kind}:`) ? [body as BodyOf<K>] : []));

/** What decides which lifts a day has. */
const liftLog = (log: FromLog, today: DayKey): LiftLog => ({
  program: activeProgram(log),
  routines: log.routines,
  sessions: log.sessions,
  planned: looseOf(log.loose, 'planned'),
  situations: looseOf(log.loose, 'situation'),
  library: log.customExercises.length ? [...LIBRARY, ...log.customExercises] : LIBRARY,
  settings: log.lifting,
  today,
  groupOf: (id) => muscleGroup(findExercise(id, log.customExercises)?.primaryMuscles[0] ?? ''),
});

export function useLiftLog(today: DayKey): LiftLog {
  const programs = useLog((s) => s.log.programs);
  const lifting = useLog((s) => s.log.lifting);
  const routines = useLog((s) => s.log.routines);
  const sessions = useLog((s) => s.log.sessions);
  const loose = useLog((s) => s.log.loose);
  const customExercises = useLog((s) => s.log.customExercises);
  return useMemo(
    () => liftLog({ programs, lifting, routines, sessions, loose, customExercises }, today),
    [programs, lifting, routines, sessions, loose, customExercises, today],
  );
}

export function useLiftDay(log: LiftLog): LiftDay {
  return useMemo(() => liftDay(log), [log]);
}

/** How best estimates are worked out: the setting in Lifting. */
export function useFormula(): Formula {
  return useLog((s) => {
    const kept = (s.log.loose['setting:lift.log.formula'] as BodyOf<'setting'> | undefined)?.value;
    return checkSetting('lift.log.formula', kept) ? (kept as Formula) : 'epley';
  });
}

/** Everything the lifting screens share. Rules live in src/domain/lifting; this only joins them to the log. */
export function useLifting(): Lifting {
  const ready = useLog((s) => s.ready);
  const routines = useLog((s) => s.log.routines);
  const sessions = useLog((s) => s.log.sessions);
  const settings = useLog((s) => s.log.lifting);
  const customExercises = useLog((s) => s.log.customExercises);
  const programs = useLog((s) => s.log.programs);
  const unit = useLog((s) => s.log.profile.weightUnit);
  const { current, addBulk, putSession, putRoutine, removeSession } = useLogActions();
  const program = activeProgram({ programs, lifting: settings });
  const open = openSession({ sessions });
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
    addBulk(
      { routines: s.routines, programs: [s.program], sessions: linkOldLifts(sessions) },
      { seeded: true, activeProgramId: s.program.id },
    );
  }, [ready, settings.seeded, programs.length, sessions, addBulk]);

  const buildPlan = useCallback(() => {
    if (program) return program.id;
    const made = routines.length
      ? { routines: [], program: programOf(routines, newId()) }
      : starterProgram(libraryExercise, newId);
    addBulk({ routines: made.routines, programs: [made.program] }, { seeded: true, activeProgramId: made.program.id });
    return made.program.id;
  }, [program, routines, addBulk]);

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
      const log = liftLog(current(), dayKey(new Date()));
      const plans = routineToday(routine, log).exercises;
      const built = buildExercises({ plans, sessions, unit, settings, block, lighter });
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
    [current, sessions, unit, settings, start],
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
      const added = buildExercises({ plans, sessions, unit, settings, hold: isLighter(session) }).map((b) => b.exercise);
      putSession(
        old && replace !== undefined
          ? swapLift(session, replace, added)
          : { ...session, exercises: [...session.exercises, ...added] },
      );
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
            ? routine.exercises.flatMap((e) =>
                e.key === replaceKey ? plans.map((p, i) => (i === 0 ? { ...p, sets: e.sets, superset: e.superset } : p)) : [e],
              )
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
      buildPlan,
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
    [
      unit,
      settings,
      program,
      routines,
      session,
      find,
      seed,
      buildPlan,
      startRoutine,
      start,
      update,
      finish,
      removeSession,
      addToWorkout,
      addToRoutine,
    ],
  );
}
