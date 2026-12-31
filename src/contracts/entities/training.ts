import { z } from 'zod';

import { Count, DayKey, IsoTime, Kcal, Kg, NoteText, RecordId, ShortText, SportId, list } from '../common';

export const SetStyle = z.enum(['drop', 'failure']);
export const LiftType = z.enum(['compound', 'two-muscle', 'isolation']);
const Key = z.string().max(120);

export const LiftSet = z
  .object({
    /** Given when the set is made, so removing one in the middle does not rename the rest. Missing on sets from before release 1. */
    id: RecordId.optional(),
    weightKg: Kg.nullable(),
    reps: Count.max(1000).nullable(),
    done: z.boolean(),
    kind: z.enum(['work', 'warmup']).optional(),
    /** Reps left, in half steps. 4 means 4 or more. RPE is only a way of showing it: RPE = 10 - rir. */
    rir: z.number().min(0).max(4).multipleOf(0.5).nullable().optional(),
    style: SetStyle.optional(),
    drop: z.object({ weightKg: Kg.nullable(), reps: Count.max(1000).nullable() }).optional(),
    dropping: z.boolean().optional(),
    reopened: z.enum(['set', 'drop']).optional(),
  })
  .meta({ id: 'LiftSet' });

export const ExercisePlan = z
  .object({
    key: Key,
    exerciseId: Key,
    name: z.string().max(200),
    liftType: LiftType,
    equipment: ShortText,
    lowerBody: z.boolean(),
    sets: z.number().int().min(0).max(30),
    repMin: Count.max(200),
    repMax: Count.max(200),
    stepKg: Kg.nullable(),
    restSec: z.number().int().min(0).max(1800).nullable(),
    warmups: z.number().int().min(0).max(5).nullable(),
    superset: Key.nullable(),
    lastSet: SetStyle.optional(),
  })
  .meta({ id: 'ExercisePlan' });

const exerciseHead = {
  name: z.string().max(200),
  exerciseId: Key.optional(),
  plan: ExercisePlan.optional(),
  swappedFor: Key.optional(),
  note: NoteText.optional(),
  skipped: z.boolean().optional(),
  later: z.boolean().optional(),
  /** The machine it was done on, for history per machine. Release 1.2. */
  machineId: Key.optional(),
};

/** In memory, and in backups made before sets had records of their own. */
export const LiftExercise = z.object({ ...exerciseHead, sets: list(LiftSet, 60) }).meta({ id: 'LiftExercise' });

export const Split = z
  .object({ distanceKm: z.number().min(0), sec: z.number().min(0), avgHr: z.number().min(20).max(260).nullable() })
  .meta({ id: 'Split' });

export const RunLog = z
  .object({
    distanceKm: z.number().min(0).max(1000).nullable(),
    /** Moving time; null = use the session's clock. */
    durationSec: z.number().min(0).max(604800).nullable(),
    // Written by the recorder in release 1.2. Walks, hikes and rides use it too; sportId says which.
    indoor: z.boolean().optional(),
    distanceFrom: z.enum(['gps', 'steps', 'mixed', 'typed', 'watch']).optional(),
    elapsedSec: z.number().min(0).max(604800).optional(),
    splits: list(Split, 500).optional(),
    pauses: list(z.object({ from: IsoTime, to: IsoTime, auto: z.boolean() }), 500).optional(),
    /** Stretches measured by steps because GPS was weak. Drawn dashed. */
    guesses: list(z.object({ fromKm: z.number().min(0), toKm: z.number().min(0) }), 500).optional(),
    climbM: z.number().min(0).nullable().optional(),
    avgHr: z.number().min(20).max(260).nullable().optional(),
    avgCadence: z.number().int().min(0).max(300).nullable().optional(),
  })
  .meta({ id: 'RunLog' });

export const MobilityProgress = z.object({ routineId: Key, done: list(Count, 200) }).meta({ id: 'MobilityProgress' });

/** One effort number, 1 to 10. Load = minutes x value, the same for every sport. */
export const Effort = z
  .object({
    value: z.number().int().min(1).max(10),
    /** Filled in from the kind of session (easy 3, moderate 5, hard 8), not given by the person. */
    guessed: z.boolean(),
  })
  .meta({ id: 'Effort' });

/** Every sport without its own logger. Which fields a sport shows is decided by its shape in the sports table. */
export const SportLog = z
  .object({
    minutes: z.number().min(0).max(1440).nullable(),
    /** The sport's own word: "boulder", "match", "class". */
    style: ShortText.nullable(),
    distanceKm: z.number().min(0).max(1000).nullable().optional(),
    climbM: z.number().min(0).max(20000).nullable().optional(),
    poolM: z.number().min(5).max(100).nullable().optional(),
    laps: Count.nullable().optional(),
    rounds: z
      .object({ done: Count.max(100), onSec: Count.max(3600), offSec: Count.max(3600) })
      .nullable()
      .optional(),
    climbs: list(
      z.object({ grade: z.string().max(12), scale: z.enum(['v', 'font', 'yds', 'french']), sent: z.boolean(), at: IsoTime }),
      200,
    ).optional(),
    /** Swim or row pieces, ticked one by one. */
    pieces: list(z.object({ label: ShortText, meters: Count.max(50_000), done: z.boolean() }), 100).optional(),
    score: z
      .object({ us: Count.max(999), them: Count.max(999) })
      .nullable()
      .optional(),
    /** Rounds of a workout, ski runs. */
    count: Count.max(1000).nullable().optional(),
    result: ShortText.nullable().optional(),
  })
  .meta({ id: 'SportLog' });

const sessionHead = {
  id: RecordId,
  /** Which logger. 'sport' is the shared one; sportId says which sport. */
  kind: z.enum(['lift', 'run', 'mobility', 'sport']),
  title: z.string().max(300),
  day: DayKey,
  startedAt: IsoTime,
  endedAt: IsoTime.nullable(),
  run: RunLog.nullable(),
  mobility: MobilityProgress.nullable(),
  notes: NoteText,
  program: z
    .object({
      programId: Key.nullable(),
      routineId: Key,
      dayIndex: Count.nullable(),
      week: Count.nullable(),
      deload: z.boolean(),
      lighter: z.boolean().optional(),
    })
    .nullable()
    .optional(),
  /** Kept on the session so a rest survives the app being closed. */
  rest: z.object({ startedAt: IsoTime, endsAt: IsoTime, afterExercise: Count, afterSet: Count }).nullable().optional(),
  lastSet: z.object({ exercise: Count, set: Count }).nullable().optional(),
  upNext: Key.nullable().optional(),
  health: z
    .object({
      status: z.enum(['saved', 'linked', 'declined', 'failed']),
      workoutId: z.string().max(64).nullable(),
      kcal: Kcal.nullable(),
    })
    .nullable()
    .optional(),
  changesAnswered: z.boolean().optional(),
  importKey: z.string().max(300).optional(),
  sportId: SportId.optional(),
  sport: SportLog.nullable().optional(),
  effort: Effort.nullable().optional(),
  /** The planned session this came from. */
  plannedId: RecordId.nullable().optional(),
  /** Which place. Only the id: its name needs the places yes. */
  gymId: RecordId.nullable().optional(),
  /** Training together: the live session this one is linked to. Each person keeps their own session. */
  liveId: RecordId.nullable().optional(),
};

/** A session with its sets inside: the shape screens and rules use. */
export const WorkoutSession = z.object({ ...sessionHead, exercises: list(LiftExercise, 60) }).meta({ id: 'WorkoutSession' });

/** The stored session: exercises in order, without their sets. */
export const SessionRecord = z
  .object({ ...sessionHead, exercises: list(z.object({ key: Key, ...exerciseHead }), 60) })
  .meta({ id: 'SessionRecord' });

/** One set, stored on its own so two phones or two taps never overwrite each other's sets. */
export const SetRecord = z
  .object({ ...LiftSet.shape, id: RecordId, sessionId: RecordId, exerciseKey: Key, order: Count })
  .meta({ id: 'SetRecord' });

export const Exercise = z
  .object({
    id: Key.min(1),
    name: z.string().min(1).max(200),
    liftType: LiftType,
    equipment: ShortText,
    lowerBody: z.boolean(),
    primaryMuscles: list(ShortText, 20),
    secondaryMuscles: list(ShortText, 20),
    custom: z.boolean().optional(),
    repRange: z.tuple([Count, Count]).readonly().optional(),
  })
  .meta({ id: 'Exercise' });

export const Routine = z
  .object({ id: RecordId, name: ShortText, exercises: list(ExercisePlan, 60), order: z.number() })
  .meta({ id: 'Routine' });

export const Program = z
  .object({
    id: RecordId,
    name: ShortText,
    kind: z.enum(['list', 'rotation', 'block']),
    days: list(Key.nullable(), 60),
    position: Count,
    lastDay: DayKey.nullable(),
    block: z.object({ weeks: z.number().int().min(4).max(8), week: z.number().int().min(1), done: list(Count, 60) }).nullable(),
  })
  .meta({ id: 'Program' });

export const LiftingSettings = z
  .object({
    activeProgramId: Key.nullable(),
    seeded: z.boolean(),
    askEffort: z.boolean(),
    /** What effort is called on screen. Missing is RPE. A set stores reps left either way. */
    effortScale: z.enum(['rpe', 'rir']).optional(),
    restSec: z.object({ compound: Count.max(1800), 'two-muscle': Count.max(1800), isolation: Count.max(1800) }).readonly(),
    warmupRestSec: Count.max(1800),
    sound: z.boolean(),
    lockScreen: z.boolean(),
    focusAlerts: z.boolean(),
    /** Used when no gym is chosen. A gym's own bars and plates win. */
    bar: z.object({ lb: z.number().min(0).max(200), kg: z.number().min(0).max(100) }).readonly(),
    plates: z.object({ lb: list(z.number().positive(), 20), kg: list(z.number().positive(), 20) }).readonly(),
  })
  .meta({ id: 'LiftingSettings' });

const PlanBody = z.object({
  title: z.string().max(200),
  /** The sport's own word: "boulder", "long ride", "practice". */
  style: ShortText.nullable().optional(),
  minutes: z.number().min(0).max(1440).nullable(),
  effort: z.enum(['easy', 'moderate', 'hard']).nullable(),
  /** Lifting: sets per exercise key, when they differ from the routine. */
  sets: z.record(Key, Count.max(30)).optional(),
  distanceKm: z.number().min(0).max(1000).nullable().optional(),
});

/** One session on one day of the plan. */
export const PlannedSession = z
  .object({
    id: RecordId,
    day: DayKey,
    order: Count,
    sportId: SportId,
    routineId: Key.nullable(),
    ...PlanBody.shape,
    /** League night, a class: Telic never moves it. */
    fixed: z.boolean(),
    status: z.enum(['planned', 'done', 'skipped']),
    /** A lighter version, offered on a low recovery day or by the coach. The plan above never changes by itself. DayChoice says whether it was picked. */
    offer: PlanBody.extend({ reason: ShortText, from: z.enum(['recovery', 'hurting', 'coach']) }).nullable(),
  })
  .meta({ id: 'PlannedSession' });

/** What was picked for one day on Today: Lift, Today and the workout all read this one record. Its id is the day. */
export const DayChoice = z
  .object({
    /** A day runs to 03:59, so this can be yesterday's date after midnight. */
    day: DayKey,
    sportId: SportId,
    plannedId: RecordId.nullable(),
    pick: z.enum(['full', 'lighter', 'mobility']),
    /** A saved workout done in place of the planned one. */
    routineId: Key.nullable(),
    /** Never called missed anywhere. */
    skipped: z.boolean(),
  })
  .meta({ id: 'DayChoice' });

/** The usual week, set once: 7 fixed weekdays (Monday first), or a cycle of 2 to 14 days. */
export const WeekPattern = z
  .object({
    mode: z.enum(['weekdays', 'cycle']),
    days: z
      .array(
        list(
          z.object({
            sportId: SportId,
            title: ShortText,
            style: ShortText.nullable(),
            minutes: Count.max(1440).nullable(),
            distanceKm: z.number().min(0).max(1000).nullable(),
            grade: z.string().max(12).nullable(),
            routineId: Key.nullable(),
            fixed: z.boolean(),
          }),
          6,
        ),
      )
      .min(2)
      .max(14)
      .readonly(),
  })
  .meta({ id: 'WeekPattern' });
