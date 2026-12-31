import { LIBRARY as REAL } from '@/data/exercises/library';
import { BODY_PARTS, type BodyPart } from '@/contracts/safety';

import { DEFAULT_LIFTING, planFor, starterProgram, type Exercise, type LiftType, type Routine } from '../../lifting';
import { fittedPlan, imBack, shortOnTime, somethingHurts, takenOut, travelling, type Plan } from '../situations';
import { STAND_INS } from '../travel';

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
  lift('bicep-curl', 'dumbbell', 'isolation', 'biceps_brachii'),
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
    const [now] = fit({ routines: [routine('bench-press', 'weighted-pull-up', 'bicep-curl')], situations: [shoulder] });
    expect(now!.lifts.map((l) => l.superset)).toEqual(['a', 'a']);
    const [alone] = fit({
      routines: [routine('bench-press', 'bicep-curl')],
      situations: [travelling({ ...trip, equipment: 'none' })],
    });
    expect(alone!.lifts.map((l) => [l.exerciseId, l.superset])).toEqual([['push-up', null]]);
  });

  it('[LIFT-006] names the lifts that are taken out', () => {
    const lifts = routine('bench-press', 'weighted-pull-up').exercises;
    expect(takenOut(lifts, [shoulder], DAY, LIBRARY).map((l) => l.name)).toEqual(['bench-press']);
    expect(takenOut(lifts, [shoulder], '2026-12-29', LIBRARY)).toEqual([]);
  });
});

describe('a trip while something hurts', () => {
  const elbow = somethingHurts({ id: 'h', part: 'wrist', day: DAY }).situation;

  it('[COACH-004] brings in nothing that loads what hurts', () => {
    const planned = routine('bench-press', 'lat-pulldown', 'weighted-pull-up');
    const usual = fit({ routines: [planned], situations: [travelling({ ...trip, equipment: 'none' })] });
    expect(usual[0]!.lifts.map((l) => l.exerciseId)).toEqual(['push-up']);
    // The wrist takes the bench out, and a push-up loads a wrist too.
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

const real = (id: string): Exercise => REAL.find((e) => e.id === id)!;
const hurts = (part: BodyPart) => somethingHurts({ id: part, part, day: DAY }).situation;
const liftsOf = (ids: readonly string[]) => ids.map((id) => planFor(real(id), id, 3));
const out = (part: BodyPart, ids: readonly string[], library: readonly Exercise[] = REAL) =>
  takenOut(liftsOf(ids), [hurts(part)], DAY, library).map((l) => l.exerciseId);

describe('a lift the drawing does not name', () => {
  it.each<[BodyPart, string[]]>([
    ['shoulder', ['ohp', 'dumbbell-shoulder-press', 'seated-db-press', 'db-bench-press', 'incline-bench-press', 'weighted-dips']],
    ['elbow', ['preacher-curl', 'chin-ups', 'skull-crusher', 'close-grip-bench-press']],
    ['wrist', ['db-bench-press', 'ohp', 'push-up', 'preacher-curl', 'wrist-curl', 'front-squat']],
    ['back', ['barbell-row', 'sumo-deadlift', 'good-morning', 'front-squat', 'kettlebell-swing', 'sit-ups']],
    ['hip', ['front-squat', 'sumo-deadlift', 'lunge', 'glute-bridge']],
    ['knee', ['front-squat', 'goblet-squat', 'hack-squat', 'lunge', 'single-leg-extension']],
    ['ankle', ['front-squat', 'barbell-calf-raise', 'box-jump']],
    ['neck', ['ohp', 'dumbbell-shoulder-press', 'sumo-deadlift', 'front-squat', 'shrug']],
  ])('[COACH-004] is out when it loads the %s', (part, ids) => {
    expect(out(part, ids)).toEqual(ids);
  });

  it.each<[BodyPart, string[]]>([
    ['shoulder', ['dumbbell-tricep-extension', 'renegade-row', 'straight-arm-pulldown', 'kettlebell-swing']],
    ['elbow', ['side-plank']],
    ['back', ['arnold-press', 'landmine-press', 'sled-push']],
    ['knee', ['wall-sit', 'warrior-two']],
    ['ankle', ['wall-sit', 'tree-pose', 'kettlebell-swing']],
    ['neck', ['suitcase-carry']],
  ])('[COACH-004] is out for its movement, whatever muscle it is filed under: %s', (part, ids) => {
    expect(out(part, ids)).toEqual(ids);
  });

  it('[COACH-004] leaves no lift with a shoulder as its main muscle for a sore shoulder', () => {
    const delts = REAL.filter((e) => e.primaryMuscles.some((m) => m.endsWith('deltoid'))).map((e) => e.id);
    expect(delts.length).toBeGreaterThan(90);
    expect(out('shoulder', delts)).toEqual(delts);
  });

  it('[COACH-004] stays when it does not load the part', () => {
    const calm = ['leg-press', 'seated-leg-curl', 'standing-calf-raise'];
    for (const part of ['shoulder', 'elbow', 'wrist', 'neck'] as const) expect(out(part, calm)).toEqual([]);
  });

  it('[COACH-004] an own lift with no muscles to go by is out', () => {
    const own: Exercise = { ...real('bench-press'), id: 'mine', name: 'My bench', custom: true };
    const blank = { ...own, primaryMuscles: [], secondaryMuscles: [] };
    for (const part of BODY_PARTS) {
      expect(takenOut([planFor(blank, 'a', 3)], [hurts(part)], DAY, [blank])).toHaveLength(1);
      // And one the library given does not hold at all.
      expect(takenOut([planFor(own, 'a', 3)], [hurts(part)], DAY, [])).toHaveLength(1);
    }
    for (const part of ['shoulder', 'elbow', 'wrist'] as const) {
      expect(takenOut([planFor(own, 'a', 3)], [hurts(part)], DAY, [own])).toHaveLength(1);
    }
  });
});

describe('the starter plan of the real library', () => {
  const { routines } = starterProgram(
    (id) => real(id) ?? null,
    (
      (n) => () =>
        `r${n++}`
    )(0),
  );
  const day = (name: string, situations: Plan['situations']) => {
    const r = routines.find((x) => x.name === name)!;
    return fit({ planned: [session({ routineId: r.id })], routines, situations, library: REAL })[0];
  };
  const ids = (name: string, ...situations: Plan['situations']) => day(name, situations)?.lifts.map((l) => l.exerciseId) ?? [];

  it('[COACH-004] has no bent-over row with a sore back, and no preacher curl with a sore elbow', () => {
    expect(ids('Pull', hurts('back'))).not.toContain('barbell-row');
    expect(ids('Pull', hurts('elbow'))).not.toContain('preacher-curl');
  });

  const PLAIN_ONLY = ['clap-push-ups', 'jefferson-curl', 'dolphin-pose', 'archer-push-ups', 'bench-dips'];
  it.each(['hotel', 'none'] as const)('[COACH-008] brings in only plain lifts on a trip, kit: %s', (equipment) => {
    const away = travelling({ ...trip, equipment });
    for (const name of routines.map((r) => r.name)) {
      for (const situations of [[away], ...BODY_PARTS.map((part) => [hurts(part), away])]) {
        const got = ids(name, ...situations);
        expect(got.filter((id) => PLAIN_ONLY.includes(id) || !STAND_INS.concat(ids(name)).includes(id))).toEqual([]);
        const parts = situations
          .flatMap((s) => s.detail)
          .filter((d): d is BodyPart => (BODY_PARTS as readonly string[]).includes(d));
        for (const part of parts) expect(out(part, got)).toEqual([]);
      }
    }
  });

  it('[COACH-008] has every plain lift in the library', () => {
    expect(STAND_INS.filter((id) => !REAL.some((e) => e.id === id))).toEqual([]);
  });

  it('[COACH-008] brings in no heavier free lift for a machine that works one muscle', () => {
    const lifts = liftsOf(['leg-curl', 'leg-extension', 'tricep-pushdown', 'hip-thrust']);
    const day = { id: 'm', name: 'Machines', order: 0, exercises: lifts };
    const away = travelling({ ...trip, equipment: 'hotel' });
    const [now] = fit({ planned: [session({ routineId: 'm' })], routines: [day], situations: [away], library: REAL });
    expect(now!.lifts.map((l) => l.exerciseId)).toEqual(['overhead-tricep-extension', 'dumbbell-hip-thrust']);
    expect(
      fit({
        planned: [session({ routineId: 'm' })],
        routines: [{ ...day, exercises: liftsOf(['leg-curl']) }],
        situations: [away],
      }),
    ).toEqual([]);
  });

  it('[COACH-008] brings in no push-up of any kind for a sore elbow', () => {
    for (const name of routines.map((r) => r.name)) {
      const got = ids(name, hurts('elbow'), travelling({ ...trip, equipment: 'none' }));
      expect(got.filter((id) => id.includes('push-up'))).toEqual([]);
    }
  });

  const APPARATUS = [
    'back-extension',
    'hyperextension-hold-bench',
    'captains-chair-knee-raise',
    'captains-chair-leg-raise',
    'decline-crunch',
    'dragon-flag',
  ];
  const BENCHED = ['bench-dips', 'bench-leg-pull-in', 'triceps-dip-hold-bench', 'bench-decline-plank-hold'];
  const onTrip = (equipment: 'hotel' | 'none', lifts: readonly string[]) => {
    const r = { id: 'f', name: 'Furniture', order: 0, exercises: liftsOf(lifts) };
    const situations = [travelling({ ...trip, equipment })];
    const [now] = fit({ planned: [session({ routineId: 'f' })], routines: [r], situations, library: REAL });
    return now?.lifts.map((l) => l.exerciseId) ?? [];
  };

  it.each(['hotel', 'none'] as const)('[COACH-008] keeps and brings in no lift that needs gym apparatus: %s', (equipment) => {
    const planned = [...APPARATUS, 'machine-back-extension'];
    for (const id of planned) expect(onTrip(equipment, [id, 'crunches']).filter((x) => APPARATUS.includes(x))).toEqual([]);
  });

  it('[COACH-008] keeps a lift on a bench only where there is a gym', () => {
    expect(onTrip('hotel', BENCHED)).toEqual(BENCHED);
    expect(onTrip('none', [...BENCHED, 'crunches']).filter((x) => BENCHED.includes(x))).toEqual([]);
  });

  it('[COACH-008] still has something in place of the bench', () => {
    expect(ids('Upper', travelling({ ...trip, equipment: 'hotel' }))).toContain('db-bench-press');
    expect(ids('Upper', travelling({ ...trip, equipment: 'none' }))).toContain('push-up');
  });
});

describe('a sport the drawing does not name', () => {
  const planned = (sportId: string) => session({ sportId, routineId: null, offer: null });
  const with_ = (part: BodyPart, sportId: string) => fit({ planned: [planned(sportId)], situations: [hurts(part)] })[0];

  it.each<[BodyPart, string]>([
    ['shoulder', 'volleyball'],
    ['knee', 'volleyball'],
    ['back', 'crossfit'],
  ])('[COACH-004] is out when it loads the %s hard: %s', (part, sportId) => {
    expect(with_(part, sportId)).toBeUndefined();
  });

  it.each<[BodyPart, string]>([
    ['shoulder', 'padel'],
    ['ankle', 'walk'],
    ['knee', 'custom:trail-running'],
    ['neck', 'yoga'],
  ])('[COACH-004] is easy and shorter when in doubt: %s, %s', (part, sportId) => {
    expect(with_(part, sportId)).toMatchObject({ effort: 'easy', minutes: 30 });
  });

  it('[COACH-004] an ankle keeps no hike, and a shoulder leaves a walk alone', () => {
    expect(with_('ankle', 'hike')).toBeUndefined();
    expect(with_('shoulder', 'walk')).toMatchObject({ effort: 'hard', minutes: 60 });
  });

  it('[COACH-004] a lifting session with no lifts to go by is eased', () => {
    expect(with_('shoulder', 'lift')).toMatchObject({ effort: 'easy' });
  });
});

describe('the first week back, for another sport', () => {
  const back = imBack([{ id: 's', kind: 'sick', from: '2026-12-01', until: null, detail: [], minutes: null }], DAY);
  const run = (over: Partial<Plan['planned'][number]>, ...more: Plan['situations']) =>
    fit({ planned: [session({ sportId: 'run', routineId: null, offer: null, ...over })], situations: [...back, ...more] })[0];

  it('[COACH-007] a run planned by distance alone goes half as far', () => {
    expect(run({ minutes: null, distanceKm: 20 })).toMatchObject({ minutes: null, distanceKm: 10, effort: 'moderate' });
  });

  it('[COACH-007] a short session is shorter too, and not hard', () => {
    expect(run({ minutes: 20 })).toMatchObject({ minutes: 15, effort: 'moderate' });
    expect(run({ minutes: 15, effort: 'easy' })).toMatchObject({ minutes: 10, effort: 'easy' });
    expect(run({ minutes: 5 })).toMatchObject({ minutes: 5 });
  });

  it('[COACH-009] shows no distance that the minutes of a short day say nothing about', () => {
    const time = shortOnTime({ id: 'x', day: DAY, minutes: 15 });
    const [now] = fit({
      planned: [session({ sportId: 'run', routineId: null, offer: null, minutes: null, distanceKm: 20 })],
      situations: [time],
    });
    expect(now).toMatchObject({ minutes: 15, distanceKm: null });
  });
});

describe('a short day and a session with no minutes', () => {
  const planned = (over: Partial<Plan['planned'][number]>) =>
    session({ sportId: 'run', routineId: null, offer: null, minutes: null, ...over });
  const time = (minutes: number) => shortOnTime({ id: 'x', day: DAY, minutes });
  const back = imBack([{ id: 's', kind: 'sick', from: '2026-12-01', until: null, detail: [], minutes: null }], DAY);
  const pain = somethingHurts({ id: 'h', part: 'knee', day: DAY }).situation;

  it.each<[string, number, number, Plan['situations']]>([
    ['run', 3, 60, []],
    ['run', 5, 60, back],
    ['bike', 10, 90, back],
    ['bike', 10, 90, [pain]],
    ['swim', 2, 30, []],
  ])('[COACH-009] is never made longer: %s of %i km in %i minutes', (sportId, distanceKm, minutes, others) => {
    const usual = fit({ planned: [planned({ sportId, distanceKm })], situations: others });
    expect(fit({ planned: [planned({ sportId, distanceKm })], situations: [...others, time(minutes)] })).toEqual(usual);
  });

  it('[COACH-009] with neither minutes nor a distance stays as it was', () => {
    expect(fit({ planned: [planned({})], situations: [time(60)] })).toEqual(fit({ planned: [planned({})] }));
  });

  it('[COACH-009] a distance that nobody covers in the time gives way to the minutes', () => {
    expect(fit({ planned: [planned({ distanceKm: 30 })], situations: [time(60)] })[0]).toMatchObject({
      minutes: 60,
      distanceKm: null,
    });
  });
});

describe('the date turned back by a change of time zone', () => {
  const next = '2026-12-23';
  const sick = { id: 's', kind: 'sick', from: next, until: null, detail: [], minutes: null } as const;
  const pain = somethingHurts({ id: 'h', part: 'shoulder', day: next }).situation;

  it('[COACH-004] pain said today still counts', () => {
    const [now] = fit({ situations: [pain], today: DAY });
    expect(now!.lifts.map((l) => l.exerciseId)).not.toContain('bench-press');
    expect(takenOut(liftsOf(['bench-press']), [pain], DAY, REAL)).toHaveLength(1);
  });

  it('[COACH-007] training stays paused, and I am back ends the pause', () => {
    expect(fit({ situations: [sick], today: DAY })).toEqual([]);
    const later = [session({ day: '2026-12-24' })];
    expect(fit({ planned: later, situations: imBack([sick], DAY), today: DAY })).toHaveLength(1);
  });

  it('[COACH-008] a trip that starts tomorrow does not count today', () => {
    const away = travelling({ id: 't', from: next, until: next, equipment: 'none' });
    expect(fit({ situations: [away], today: DAY })).toEqual(fit({}));
  });
});
