import { DEFAULT_LIFTING, planFor, type Exercise, type LiftType, type Routine } from '../../lifting';
import { fittedPlan, imBack, shortOnTime, somethingHurts, takenOut, travelling, type Plan } from '../situations';

const lift = (id: string, equipment: string, liftType: LiftType, muscle: string, also: string[] = []): Exercise => ({
  id,
  name: id,
  liftType,
  equipment,
  lowerBody: false,
  primaryMuscles: [muscle],
  secondaryMuscles: also,
});
const LIBRARY = [
  lift('bench-press', 'barbell', 'compound', 'pectoralis_major'),
  lift('weighted-pull-up', 'pull_up_bar', 'compound', 'latissimus_dorsi'),
  lift('lat-pulldown', 'cable', 'two-muscle', 'latissimus_dorsi'),
  lift('tricep-pushdown', 'cable', 'isolation', 'triceps_brachii'),
  lift('push-up', 'bodyweight', 'two-muscle', 'pectoralis_major'),
  lift('bent-over-db-row', 'dumbbell', 'two-muscle', 'latissimus_dorsi'),
  lift('db-curl', 'dumbbell', 'isolation', 'biceps_brachii'),
];
const routine = (...ids: string[]): Routine => ({
  id: 'day',
  name: 'Day',
  order: 0,
  exercises: ids.map((id) => ({
    ...planFor(
      LIBRARY.find((e) => e.id === id)!,
      id,
      3,
    ),
    superset: 'a',
  })),
});
const DAY = '2026-12-22';
const session = (over: Partial<Plan['planned'][number]> = {}): Plan['planned'][number] => ({
  id: 'p1',
  day: DAY,
  order: 0,
  sportId: 'lift',
  routineId: 'day',
  title: 'Day',
  minutes: 60,
  effort: 'hard',
  fixed: false,
  status: 'planned',
  offer: { title: 'Lighter Day', minutes: 45, effort: 'hard', reason: 'A low day', from: 'recovery' },
  ...over,
});
const fit = (over: Partial<Plan>) =>
  fittedPlan({
    planned: [session()],
    routines: [routine('bench-press', 'weighted-pull-up', 'tricep-pushdown')],
    situations: [],
    library: LIBRARY,
    settings: DEFAULT_LIFTING,
    ...over,
  });

const shoulder = somethingHurts({ id: 'h', part: 'shoulder', day: DAY }).situation;
const trip = { id: 't', from: DAY, until: DAY } as const;

describe('what a change leaves behind', () => {
  it('[COACH-004] takes away the offer that was made for the whole session', () => {
    const [now] = fit({ situations: [shoulder] });
    expect(now!.offer).toBeNull();
    expect(now!.minutes).toBeLessThan(60);
  });

  it('[COACH-004] a lift that lost its partner is no superset', () => {
    const [now] = fit({ routines: [routine('bench-press', 'weighted-pull-up', 'db-curl')], situations: [shoulder] });
    expect(now!.lifts.map((l) => l.superset)).toEqual(['a', 'a']);
    const [alone] = fit({
      routines: [routine('bench-press', 'db-curl')],
      situations: [travelling({ ...trip, equipment: 'none' })],
    });
    expect(alone!.lifts.map((l) => [l.exerciseId, l.superset])).toEqual([['push-up', null]]);
  });

  it('[LIFT-006] names the lifts that are taken out', () => {
    const lifts = routine('bench-press', 'weighted-pull-up').exercises;
    expect(takenOut(lifts, [shoulder], DAY).map((l) => l.name)).toEqual(['bench-press']);
    expect(takenOut(lifts, [shoulder], '2026-12-29')).toEqual([]);
  });
});

describe('a trip while something hurts', () => {
  const elbow = somethingHurts({ id: 'h', part: 'wrist', day: DAY }).situation;

  it('[COACH-004] brings in nothing new for a muscle that a lift of the list works', () => {
    const planned = routine('bench-press', 'lat-pulldown', 'weighted-pull-up');
    const usual = fit({ routines: [planned], situations: [travelling({ ...trip, equipment: 'none' })] });
    expect(usual[0]!.lifts.map((l) => l.exerciseId)).toEqual(['push-up']);
    // The wrist takes the bench out, and the push-up that would stand in for it works the same muscle.
    expect(fit({ routines: [planned], situations: [elbow, travelling({ ...trip, equipment: 'none' })] })).toEqual([]);
  });
});

describe('back, and then short on time', () => {
  it('[COACH-007] never gives more than the easier week', () => {
    const back = imBack([{ id: 's', kind: 'sick', from: '2026-12-20', until: null, detail: [], minutes: null }], DAY);
    const [now] = fit({ situations: [...back, shortOnTime({ id: 'x', day: DAY, minutes: 180 })] });
    expect(now!.lifts.map((l) => l.sets)).toEqual([2, 2, 2]);
  });

  it('[COACH-007] leaves a pause that is over as it was', () => {
    const over = { id: 's', kind: 'sick', from: '2026-12-01', until: '2026-12-03', detail: [], minutes: null } as const;
    expect(imBack([over], DAY)).toEqual([over]);
  });
});

describe('a shorter run', () => {
  const run = session({ sportId: 'run', routineId: null, minutes: 60, distanceKm: 10, offer: null });
  const shorter = (situations: Plan['situations']) => fit({ planned: [run], situations })[0];

  it('[COACH-007] [COACH-009] goes less far as well', () => {
    const back = imBack([{ id: 's', kind: 'sick', from: '2026-12-20', until: null, detail: [], minutes: null }], DAY);
    expect(shorter(back)).toMatchObject({ minutes: 30, distanceKm: 5 });
    expect(shorter([shortOnTime({ id: 'x', day: DAY, minutes: 15 })])).toMatchObject({ minutes: 15, distanceKm: 2.5 });
  });
});
