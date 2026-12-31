import type { BodyPart } from '@/contracts/safety';

import type { WorkoutSession } from '../../log';
import { hurting, keepable, liftDay, routineThen, routineToday, type LiftLog } from '../day';
import {
  afterSession,
  DEFAULT_LIFTING,
  newBlock,
  planFor,
  programOf,
  type Exercise,
  type LiftType,
  type Program,
  type Routine,
} from '..';
import { routineChanges } from '../summary';

const lift = (id: string, equipment: string, liftType: LiftType, muscle: string): Exercise => ({
  id,
  name: id,
  liftType,
  equipment,
  lowerBody: false,
  primaryMuscles: [muscle],
  secondaryMuscles: [],
});
const LIBRARY = [
  lift('bench-press', 'barbell', 'compound', 'chest'),
  lift('incline-dumbbell-press', 'dumbbell', 'two-muscle', 'chest'),
  lift('seated-cable-row', 'cable', 'two-muscle', 'back'),
  lift('tricep-pushdown', 'cable', 'isolation', 'arms'),
  lift('push-up', 'bodyweight', 'two-muscle', 'chest'),
  lift('bent-over-db-row', 'dumbbell', 'two-muscle', 'back'),
  lift('squat', 'barbell', 'compound', 'legs'),
  lift('leg-curl', 'machine', 'isolation', 'legs'),
];
const routine = (name: string, ...ids: string[]): Routine => ({
  id: name,
  name,
  order: 0,
  exercises: ids.map((id) =>
    planFor(
      LIBRARY.find((e) => e.id === id)!,
      id,
      3,
    ),
  ),
});
const UPPER = routine('Upper', 'bench-press', 'seated-cable-row', 'tricep-pushdown');
const LOWER = routine('Lower', 'squat', 'leg-curl');
const PROGRAM: Program = {
  id: 'p',
  name: 'Split',
  kind: 'rotation',
  days: ['Upper', 'Lower', null, null],
  position: 0,
  lastDay: null,
  block: null,
};
const MON = '2026-12-21';
const TUE = '2026-12-22';
const WED = '2026-12-23';

const log = (over: Partial<LiftLog> = {}): LiftLog => ({
  program: PROGRAM,
  routines: [UPPER, LOWER],
  sessions: [],
  planned: [],
  situations: [],
  library: LIBRARY,
  settings: DEFAULT_LIFTING,
  today: MON,
  groupOf: (id) => LIBRARY.find((e) => e.id === id)?.primaryMuscles[0] ?? null,
  ...over,
});
const planned = (
  day: string,
  routineId = 'Upper',
  over: Partial<LiftLog['planned'][number]> = {},
): LiftLog['planned'][number] => ({
  id: `${day}-${routineId}`,
  day,
  order: 0,
  sportId: 'lift',
  routineId,
  title: routineId,
  minutes: 52,
  effort: null,
  fixed: false,
  status: 'planned',
  offer: null,
  ...over,
});
const sore = (part: BodyPart, from = MON, until: string | null = null): LiftLog['situations'][number] => ({
  id: part,
  kind: 'hurting',
  from,
  until,
  detail: [part],
  minutes: null,
});
const sick = (from: string, until: string | null): LiftLog['situations'][number] => ({
  id: 'sick',
  kind: 'sick',
  from,
  until,
  detail: [],
  minutes: null,
});
const did = (day: string, name = 'Upper', over: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id: `${day}-${name}`,
  kind: 'lift',
  title: name,
  day,
  startedAt: `${day}T17:00:00.000Z`,
  endedAt: `${day}T18:00:00.000Z`,
  exercises: [],
  run: null,
  mobility: null,
  notes: '',
  program: { programId: 'p', routineId: name, dayIndex: 0, week: null, deload: false },
  ...over,
});
const ids = (lifts: readonly { exerciseId: string }[] | undefined) => lifts?.map((l) => l.exerciseId);
const labels = (l: LiftLog) => liftDay(l).week?.map((d) => d.label);
const afterUpper = afterSession(PROGRAM, [UPPER, LOWER], 0, MON);
const afterLower = afterSession(afterUpper, [UPPER, LOWER], 1, TUE);

describe('[LIFT-001] what Lift is about today', () => {
  it('is the workout that is next in the order', () => {
    const day = liftDay(log());
    expect(day.kind).toBe('training');
    expect(day.ready).toMatchObject({ dayIndex: 0, routine: UPPER, preview: { lifts: 3, sets: 9 } });
    expect(day.ready!.changed).toEqual({ hurts: null, trip: null, short: null, back: false });
  });

  it('is a rest day in the order, with the day of the next one, which can still be started', () => {
    const day = liftDay(log({ program: afterLower, today: WED }));
    expect(day).toMatchObject({ kind: 'rest', next: { name: 'Upper', day: '2026-12-25' }, ready: { dayIndex: 0 } });
  });

  it('is done after the workout of the day, and shows what comes next', () => {
    const day = liftDay(log({ program: afterUpper, sessions: [did(MON)] }));
    expect(day).toMatchObject({
      kind: 'done',
      done: [{ id: `${MON}-Upper` }],
      next: { name: 'Lower', day: TUE },
      ready: { dayIndex: 1 },
    });
  });

  it('is still a training day after another workout was done first', () => {
    const extra = did(MON, 'Workout', { program: null });
    expect(liftDay(log({ sessions: [extra] }))).toMatchObject({ kind: 'training', done: [{ id: extra.id }] });
  });

  it('has a rest day after every two in a plan of routines somebody has', () => {
    const three = [UPPER, LOWER, routine('Third', 'squat')];
    expect(programOf(three, 'p').days).toEqual(['Upper', 'Lower', null, 'Third', null]);
    expect(programOf([UPPER], 'p').days).toEqual(['Upper', null]);
    expect(liftDay(log({ program: programOf(three, 'p') }))).toMatchObject({ planned: true, kind: 'training' });
  });

  it('goes by the plan where there is one, and by the order after it', () => {
    const plan = [planned(TUE), planned('2026-12-24', 'Lower')];
    const day = liftDay(log({ planned: plan }));
    expect(day).toMatchObject({ kind: 'rest', next: { name: 'Upper', day: TUE }, ready: { dayIndex: 0 } });
    expect(labels(log({ planned: plan }))).toEqual(['Rest', 'Upper', 'Rest', 'Lower', 'Upper', 'Lower', 'Rest']);
  });

  it('takes the sets of the plan for the day', () => {
    const day = liftDay(log({ planned: [planned(MON, 'Upper', { sets: { 'bench-press': 5, 'tricep-pushdown': 0 } })] }));
    expect(day.ready!.lifts.map((l) => [l.exerciseId, l.sets])).toEqual([
      ['bench-press', 5],
      ['seated-cable-row', 3],
    ]);
    expect(day.ready!.changed.back).toBe(false);
  });

  it('has no days in a block, only what is next', () => {
    const block: Program = { ...PROGRAM, kind: 'block', block: newBlock() };
    expect(liftDay(log({ program: block }))).toMatchObject({ kind: 'training', ready: { dayIndex: 0 }, week: null });
    const later = afterSession(block, [UPPER, LOWER], 0, MON);
    expect(liftDay(log({ program: later, sessions: [did(MON)] }))).toMatchObject({
      kind: 'done',
      next: { name: 'Lower', day: null },
      ready: { dayIndex: 1 },
    });
  });

  it('is nothing without a program, for a list, and for a finished block', () => {
    const over = [
      null,
      { ...PROGRAM, kind: 'list' as const },
      { ...PROGRAM, kind: 'block' as const, block: { weeks: 4, week: 5, done: [] } },
      { ...PROGRAM, days: [null] },
    ];
    for (const program of over) expect(liftDay(log({ program }))).toMatchObject({ kind: 'none', ready: null, next: null });
  });

  it('shows the week with rest days, and slides when a day is missed', () => {
    const seven: Program = { ...PROGRAM, days: ['Upper', 'Lower', null, 'Upper', 'Lower', null, null] };
    const two = afterSession(afterSession(seven, [UPPER, LOWER], 0, MON), [UPPER, LOWER], 1, TUE);
    const week = (today: string) => labels(log({ program: two, sessions: [did(MON), did(TUE, 'Lower')], today }));
    const usual = ['Upper', 'Lower', 'Rest', 'Upper', 'Lower', 'Rest', 'Rest'];
    for (const today of [TUE, WED, '2026-12-24']) expect(week(today)).toEqual(usual);
    expect(week('2026-12-25')).toEqual(['Upper', 'Lower', 'Rest', 'Rest', 'Upper', 'Lower', 'Rest']);
  });
});

describe('[LIFT-006] something hurts', () => {
  it('takes the lifts out that load it, and says for which muscles nothing is left', () => {
    const day = liftDay(log({ situations: [sore('shoulder')] }));
    expect(ids(day.ready?.lifts)).toEqual(['seated-cable-row', 'tricep-pushdown']);
    expect(day.ready!.changed.hurts).toMatchObject({
      parts: ['shoulder'],
      out: [{ exerciseId: 'bench-press' }],
      groups: ['chest'],
    });
  });

  it('names no muscle that another lift still trains', () => {
    const groupOf = (id: string) => (id === 'tricep-pushdown' ? 'chest' : log().groupOf(id));
    expect(liftDay(log({ situations: [sore('shoulder')], groupOf })).ready!.changed.hurts!.groups).toEqual([]);
  });

  it('says so when too little is left, and offers no lift that is out', () => {
    const push = routine('Upper', 'bench-press', 'tricep-pushdown');
    const day = liftDay(log({ routines: [push, LOWER], situations: [sore('shoulder')] }));
    expect(day).toMatchObject({
      kind: 'out',
      out: { name: 'Upper', changed: { hurts: { parts: ['shoulder'] } } },
      next: { name: 'Lower' },
    });
    expect(ids(day.ready?.lifts)).toEqual(['squat', 'leg-curl']);
    expect(labels(log({ routines: [push, LOWER], situations: [sore('shoulder')] }))![0]).toBe('Rest');
  });

  it('counts today when the next workout is started on a rest day', () => {
    const only = { ...sore('shoulder', WED, WED) };
    const day = liftDay(log({ program: afterLower, today: WED, situations: [only] }));
    expect(day).toMatchObject({ kind: 'rest', next: { day: '2026-12-25' } });
    expect(ids(day.ready?.lifts)).not.toContain('bench-press');
  });

  it('is over after its last day, or after a week when it has none', () => {
    expect(hurting([sore('shoulder', MON, TUE)], TUE)).toEqual([{ part: 'shoulder', from: MON, last: TUE }]);
    expect(hurting([sore('shoulder', MON, TUE)], WED)).toEqual([]);
    expect(hurting([sore('shoulder')], '2026-12-27')).toEqual([{ part: 'shoulder', from: MON, last: '2026-12-27' }]);
    expect(hurting([sore('shoulder')], '2026-12-28')).toEqual([]);
  });

  it('keeps every start without the lifts that are out, also of a routine that is not planned', () => {
    const hurt = log({ situations: [sore('shoulder')], program: null });
    expect(ids(routineToday(UPPER, hurt).exercises)).toEqual(['seated-cable-row', 'tricep-pushdown']);
    expect(ids(routineToday(routine('Push', 'bench-press', 'tricep-pushdown'), hurt).exercises)).toEqual(['tricep-pushdown']);
    expect(routineToday(LOWER, log({ program: null }))).toEqual(LOWER);
  });
});

describe('other things that change the day', () => {
  it('waits while the person is sick, then starts with fewer sets', () => {
    expect(liftDay(log({ situations: [sick(MON, null)] }))).toMatchObject({ kind: 'paused', ready: null });
    const back = liftDay(log({ situations: [sick('2026-12-18', '2026-12-20')] }));
    expect(back.kind).toBe('training');
    expect(back.ready!.changed.back).toBe(true);
    expect(back.ready!.lifts.every((l) => l.sets < 3)).toBe(true);
  });

  it('shows what was done today also when sick', () => {
    expect(liftDay(log({ situations: [sick(MON, null)], sessions: [did(MON)] }))).toMatchObject({ kind: 'done', ready: null });
  });

  it('says what a short day leaves out', () => {
    const short = { id: 's', kind: 'short-on-time' as const, from: MON, until: MON, detail: [], minutes: 15 };
    const { ready } = liftDay(log({ situations: [short] }));
    expect(ready!.lifts.length).toBeLessThan(3);
    expect(ready!.changed).toMatchObject({ hurts: null, trip: null, back: false, short: { minutes: 15 } });
    expect(ready!.changed.short!.out.length + ready!.lifts.length).toBe(3);
  });

  it('says what a trip swaps or leaves out', () => {
    const trip = { id: 't', kind: 'travel' as const, from: MON, until: TUE, detail: ['hotel'], minutes: null };
    const { ready } = liftDay(log({ situations: [trip] }));
    const { hurts, trip: away, short } = ready!.changed;
    expect([hurts, short]).toEqual([null, null]);
    expect(away!.hotel).toBe(true);
    expect(away!.swapped.length + away!.out.length + ready!.lifts.filter((l) => UPPER.exercises.includes(l)).length).toBe(3);
  });
});

describe('what the person changed while lifting', () => {
  const worked = (...plans: Routine['exercises'][number][]): WorkoutSession['exercises'] =>
    plans.map((plan) => ({
      name: plan.name,
      exerciseId: plan.exerciseId,
      plan,
      sets: Array.from({ length: plan.sets }, () => ({ weightKg: 50, reps: 8, done: true, kind: 'work' as const })),
    }));

  it('is not what was out because something hurt', () => {
    const l = log({ situations: [sore('shoulder', MON, TUE)], today: '2026-12-30' });
    const s = did(MON, 'Upper', { exercises: worked(...UPPER.exercises.slice(1)) });
    expect(routineChanges(s, UPPER)).toHaveLength(1);
    expect(routineChanges(s, routineThen(UPPER, s, l))).toEqual([]);
    const less = { ...s, exercises: s.exercises.slice(0, 1) };
    expect(routineChanges(less, routineThen(UPPER, less, l))).toMatchObject([{ kind: 'removed', key: 'tricep-pushdown' }]);
  });

  it('keeps nothing of a lift that only stood in on a trip', () => {
    const then = {
      ...UPPER,
      exercises: [{ ...UPPER.exercises[0]!, exerciseId: 'push-up', name: 'push-up' }, ...UPPER.exercises.slice(1)],
    };
    const changes = [
      { kind: 'sets', key: 'bench-press', name: 'push-up', delta: 1 },
      { kind: 'sets', key: 'seated-cable-row', name: 'row', delta: 1 },
    ] as const;
    expect(keepable(changes, UPPER, then)).toEqual([changes[1]]);
  });
});
