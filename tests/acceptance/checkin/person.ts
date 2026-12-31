import { checkBody, type BodyOf, type Kind } from '@/contracts/records';
import * as rules from '@/domain/checkin';
import { addDays, startOfDay } from '@/domain/dates';
import { DEFAULT_LIFTING, planFor, type Exercise, type Program, type Routine } from '@/domain/lifting';
import type { Profile, WorkoutSession } from '@/domain/log';

import { fit, known, LIBRARY, lifting, LOWER, sport, UPPER, type Fitted } from '../coach/week';

/**
 * Somebody invented on the day of their check-in, and what the rules are told about them. The rules are in `@/domain/checkin`:
 *
 *   buildCheckIn(person)              -> CheckIn, below: what is offered, worked out from the log. It changes nothing
 *   setCheckIn(checkIn, ticked, at)   -> the PlanChange records to keep once the button was held or tapped. `ticked` has the ids of
 *                                        the changes that still had their tick. Those are 'applied', the others 'declined'
 *   openCheckIn(person, { hasPlan })  -> Opened, below: the same check-in, or what is left of it for somebody without a plan
 *
 * Everything is in the shapes of the contract. A change that is offered is a PlanChange that waits. Its `after` has the whole
 * records that setting it writes, each checked by the contract, and its `before` has the same records as they were. So the
 * tests never ask how a change is made: they write `after` into the log and look at the food target and the week that follow.
 */
type Planned = BodyOf<'planned'>;
export type PlanChange = BodyOf<'change'>;

export interface Person {
  readonly now: Date;
  /** `weightKg` is the latest weigh-in, as everywhere in Telic. Every limit is worked out from this record. */
  readonly profile: Profile;
  /** The goal in force. */
  readonly goal: BodyOf<'goal'> | null;
  /** The food target in force. */
  readonly target: BodyOf<'target'> | null;
  /** Everything on the body that was measured, not only weight. */
  readonly measures: readonly BodyOf<'measure'>[];
  /** What each day came to. `kcal` null: no food was logged. */
  readonly days: readonly BodyOf<'day'>[];
  readonly nights: readonly BodyOf<'night'>[];
  /** Finished workouts, with their sets. */
  readonly sessions: readonly WorkoutSession[];
  readonly planned: readonly Planned[];
  readonly routines: readonly Routine[];
  readonly programs: readonly Program[];
  readonly lifting: typeof DEFAULT_LIFTING;
  /** Every lift the app knows. */
  readonly library: readonly Exercise[];
  readonly situations: readonly BodyOf<'situation'>[];
  /** Every change of the plan that is kept, whoever proposed it: the coach, an earlier check-in or the person. */
  readonly changes: readonly PlanChange[];
  /** The days a check-in was opened, as the rules of Today are told. */
  readonly checkIns: readonly string[];
  /** Only the settings that were changed, by their key in src/contracts/settings.ts. */
  readonly settings: Readonly<Record<string, string | number | boolean>>;
}

/** The words are those of the coach's tool propose_week_change, and food. */
export type OfferKind = 'food' | 'sets' | 'easier_week' | 'bedtime';
/** A name and a value, as they are read on the screen: "Eaten a day", "2,400 kcal". */
export interface Fact {
  readonly name: string;
  readonly value: string;
}
export interface Offer {
  readonly kind: OfferKind;
  readonly change: PlanChange;
  /** What it is now and what it would be, as text. */
  readonly from: string;
  readonly to: string;
  /** The numbers behind it, shown when it is opened. */
  readonly numbers: readonly Fact[];
  /** It keeps somebody inside the calorie floor or the loss limit. Free for everybody, always. */
  readonly safety: boolean;
}
export interface CheckIn {
  /** The person's own day. */
  readonly day: string;
  /** "Week 3". */
  readonly week: number;
  readonly title: string;
  /** The line about food: what changes, or that nothing does, and why. */
  readonly food: string;
  /** Three, for a week in which nothing needs changing. */
  readonly numbers: readonly Fact[];
  /**
   * One of a kind at most, so more sets for two muscles are one change. No two of them write the same record, or the second
   * would undo the first. All have their tick at first.
   */
  readonly changes: readonly Offer[];
}

export interface Opened {
  /** Offer the plan: this is not their first check-in, and they have none. */
  readonly needsPlan: boolean;
  /** What can be set. All of it with a plan and in the first one, else only the safety changes. */
  readonly checkIn: CheckIn;
  /** What was set in the first check-in: what it was then, and what it became. */
  readonly freeWeek: readonly { readonly name: string; readonly from: string; readonly to: string }[];
}

export const buildCheckIn: (person: Person) => CheckIn = rules.buildCheckIn;
export const setCheckIn: (checkIn: CheckIn, ticked: readonly string[], at: Date) => readonly PlanChange[] = rules.setCheckIn;

export const openCheckIn: (person: Person, plan: { readonly hasPlan: boolean }) => Opened = rules.openCheckIn;

// ---------- days ----------

export const MONDAY = '2027-01-04';
export const LAST_MONDAY = '2026-12-28';
/** Half past seven in the morning, by the clock of the phone. */
export const morning = (day: string) => at(day, '07:30');
export function at(day: string, clock: string): Date {
  const [hour = 0, minute = 0] = clock.split(':').map(Number);
  const when = startOfDay(day);
  when.setHours(hour, minute, 0, 0);
  return when;
}
/** The days before this one, the last first: so many of them. */
export const before = (day: string, count: number) => Array.from({ length: count }, (_, n) => addDays(day, -1 - n));
const WEEKS_KNOWN = 8;

// ---------- weight ----------

export const LB = 0.45359237;
export const weighed = (day: string, kg: number, clock = '07:10'): BodyOf<'measure'> => ({
  id: `weight-${day}`,
  kind: 'weight',
  day,
  at: at(day, clock).toISOString(),
  value: kg,
  source: 'typed',
});
/**
 * A weigh-in on each of these days, on one straight line that gets to `kg` the day before the check-in. `perWeek` is what
 * changes in a week: negative is a loss. A straight line has the same slope however a trend is worked out.
 */
export const onALine = (perWeek: number, { kg = 90, today = MONDAY, days = before(today, WEEKS_KNOWN * 7) } = {}) => {
  const last = before(today, 400);
  return days.map((day) => weighed(day, kg - (perWeek / 7) * last.indexOf(day)));
};

/** Sam is on a cut of half a percent of 90 kg a week. */
export const SAMS_PACE = -0.45;
/** So many pounds a week slower than that. */
export const slowerBy = (pounds: number) => SAMS_PACE + pounds * LB;

// ---------- food, recovery and sleep ----------

export const summary = (day: string, over: Partial<BodyOf<'day'>> = {}): BodyOf<'day'> => ({
  day,
  score: 62,
  band: 'maintain',
  confidence: 'full',
  hrvMs: null,
  hrvKind: null,
  restingHr: null,
  steps: null,
  activeKcal: null,
  trainedMin: 0,
  load: null,
  kcal: 2400,
  proteinG: 160,
  waterMl: null,
  ...over,
});
/** The last weeks. Nothing is logged yet today. Food is logged on the days that `logged` names by how long ago they are. */
export const eaten = ({
  today = MONDAY,
  logged = (_ago: number): boolean => true,
  band = (_ago: number): BodyOf<'day'>['band'] => 'maintain',
} = {}) => [
  summary(today, { kcal: null, proteinG: null, band: band(0) }),
  ...before(today, WEEKS_KNOWN * 7).map((day, n) =>
    summary(day, { band: band(n + 1), ...(logged(n + 1) ? {} : { kcal: null, proteinG: null }) }),
  ),
];
export const night = (day: string, asleepMin: number, woke = '06:40'): BodyOf<'night'> => {
  const end = at(day, woke);
  return {
    day,
    start: new Date(end.getTime() - asleepMin * 60_000).toISOString(),
    end: end.toISOString(),
    asleepMin,
    inBedMin: asleepMin,
    source: 'watch',
    stages: [],
  };
};
/** The last 8 nights with so many minutes asleep, and before them 3 weeks of 8 hours. */
export const slept = (asleepMin: number, { today = MONDAY, woke = '06:40', earlier = 480 } = {}) =>
  [today, ...before(today, 28)].map((day, n) => night(day, n < 8 ? asleepMin : earlier, woke));

// ---------- training ----------

/** Upper on Mondays and Fridays, Lower on Wednesdays, climbing on Saturdays: this week and the next. */
export const weeksFrom = (today: string): Planned[] =>
  [0, 7].flatMap((n) => [
    lifting(addDays(today, n), UPPER),
    lifting(addDays(today, n + 2), LOWER),
    lifting(addDays(today, n + 4), UPPER),
    sport(addDays(today, n + 5), 'climb'),
  ]);

/** A finished workout. The lifts in `top` were at the top of their rep range in every set, the others one short of it. */
export const lifted = (
  day: string,
  workout: Routine,
  top: readonly string[] = [],
  over: Partial<WorkoutSession> = {},
): WorkoutSession => ({
  id: `${workout.id}-done-${day}`,
  kind: 'lift',
  title: workout.name,
  day,
  startedAt: at(day, '17:00').toISOString(),
  endedAt: at(day, '17:52').toISOString(),
  exercises: workout.exercises.map((plan) => ({
    key: plan.key,
    name: plan.name,
    exerciseId: plan.exerciseId,
    plan,
    sets: Array.from({ length: plan.sets }, (_, n) => ({
      id: `${plan.key}-${day}-${n}`,
      order: n,
      weightKg: 40,
      reps: top.includes(plan.exerciseId) ? plan.repMax : plan.repMax - 1,
      done: true,
      kind: 'work' as const,
      rir: 2,
    })),
  })),
  run: null,
  mobility: null,
  notes: '',
  program: { programId: null, routineId: workout.id, dayIndex: null, week: null, deload: false },
  ...over,
});
/** The last three Uppers, the newest first. */
export const lastUppers = (today: string) => [3, 7, 10].map((ago) => addDays(today, -ago));
/** All three at the top of these lifts. In UPPER the bench press is the only lift for the chest. */
export const topped = (top: readonly string[], today = MONDAY) => lastUppers(today).map((day) => lifted(day, UPPER, top));
export const CHEST = 'pectoralis_major';

// ---------- the person ----------

export const cut = (over: Partial<BodyOf<'goal'>> = {}): BodyOf<'goal'> => ({
  id: 'goal-1',
  direction: 'lose',
  startedOn: addDays(MONDAY, -70),
  endedOn: null,
  startWeightKg: 94.5,
  landKg: { low: 78, high: 80 },
  pace: { low: 0.5, high: 0.5 },
  watch: ['weight'],
  holds: false,
  better: [],
  ...over,
});
/** Holding weight, or gaining a quarter of a percent a week. */
export const hold = cut({ direction: 'maintain', landKg: null, pace: null });
export const gain = cut({ direction: 'gain', landKg: { low: 96, high: 98 }, pace: { low: 0.25, high: 0.25 } });

/** 160 g of protein, 50 g of fat, and the rest in carbs. */
export const eats = (kcal: number, over: Partial<BodyOf<'target'>> = {}): BodyOf<'target'> => ({
  from: addDays(MONDAY, -28),
  kcal,
  proteinG: 160,
  carbsG: Math.max(0, kcal - 160 * 4 - 50 * 9) / 4,
  fatG: 50,
  adjustKcal: 0,
  // What the floor was when the target was made. The profile says what it is now.
  basis: { sex: 'male', restingKcal: 1200 },
  ...over,
});

/** Rests at 1,830 kcal and burns 2,928, so with 1% a week he may not eat under 1,938. */
export const SAM: Profile = {
  sex: 'male',
  birthYear: 1987,
  heightCm: 180,
  weightKg: 90,
  targetWeightKg: 80,
  goal: 'lose',
  intensity: 'steady',
  focus: 'general',
  activity: 'high',
  weightUnit: 'lb',
  workoutTime: null,
  notificationsPerDay: 2,
  waterTargetMl: 2500,
  noLossTargets: false,
};
/** 168 cm, 68 kg, some walking. She rests at 1,414 kcal and burns 2,050. */
export const PREGNANT: Profile = {
  ...SAM,
  sex: 'female',
  birthYear: 1996,
  heightCm: 168,
  weightKg: 68,
  targetWeightKg: null,
  goal: 'maintain',
  activity: 'moderate',
  noLossTargets: true,
};

/** Sam with 8 weeks of everything, right on his goal: nothing needs changing. `today` is the day he opens it. */
export const aPerson = (over: Partial<Person> = {}, today = MONDAY): Person => ({
  now: morning(today),
  profile: SAM,
  goal: cut(),
  target: eats(2400),
  measures: onALine(SAMS_PACE, { today }),
  days: eaten({ today }),
  nights: slept(480, { today }),
  sessions: topped([], today),
  planned: weeksFrom(today),
  routines: [UPPER, LOWER],
  programs: [],
  lifting: DEFAULT_LIFTING,
  library: LIBRARY,
  situations: [],
  changes: [],
  checkIns: [],
  settings: {},
  ...over,
});
/** Losing 0.25 kg a week too little, so his food should go down by 100 kcal. */
export const tooSlow = (over: Partial<Person> = {}, today = MONDAY) =>
  aPerson({ measures: onALine(-0.2, { today }), ...over }, today);
/** Three changes: less food, two more sets for the chest, and a bedtime. */
export const threeChanges = (over: Partial<Person> = {}, today = MONDAY) =>
  tooSlow({ sessions: topped(['bench-press'], today), nights: slept(450, { today }), ...over }, today);
/** Set up this morning. Nothing was ever logged, measured or planned. */
export const newPerson = (over: Partial<Person> = {}): Person =>
  aPerson({
    goal: null,
    target: null,
    measures: [],
    days: [],
    nights: [],
    sessions: [],
    planned: [],
    routines: [],
    ...over,
  });

export const change = (over: Partial<PlanChange>): PlanChange => ({
  id: 'change-1',
  at: morning(MONDAY).toISOString(),
  by: 'check-in',
  area: 'foodTarget',
  tool: null,
  input: null,
  summary: 'Food',
  why: null,
  permission: 'ask',
  status: 'applied',
  decidedAt: morning(MONDAY).toISOString(),
  putBackAt: null,
  after: [],
  before: [],
  ...over,
});
export const sick = (from: string, until: string | null): BodyOf<'situation'> => ({
  id: `sick-${from}`,
  kind: 'sick',
  from,
  until,
  detail: [],
  minutes: null,
});

// ---------- what a change does ----------

type Written = PlanChange['after'];
/** The log with these records written into it. Stops the test when the contract would not take one. */
export function written(person: Person, records: Written): Person {
  return records.reduce((p, { kind, id, body }) => {
    const checked = body === null ? { ok: true as const } : checkBody(kind as Kind, body);
    if (!checked.ok) throw new Error(`${kind} ${id} cannot be stored: ${checked.field}`);
    const put = <T extends { id: string }>(list: readonly T[]) => {
      const without = list.filter((x) => x.id !== id);
      return (body === null ? without : [...without, body as T]).sort((a, b) => a.id.localeCompare(b.id));
    };
    switch (kind) {
      case 'target':
        return { ...p, target: body as Person['target'] };
      case 'planned':
        return { ...p, planned: put(p.planned) };
      case 'routine':
        return { ...p, routines: put(p.routines) };
      case 'program':
        return { ...p, programs: put(p.programs) };
      case 'situation':
        return { ...p, situations: put(p.situations) };
      case 'setting': {
        const { [id]: _, ...others } = p.settings;
        return { ...p, settings: body === null ? others : { ...others, [id]: (body as { value: string }).value } };
      }
      default:
        throw new Error(`A check-in has no business with a record of the kind ${kind}.`);
    }
  }, person);
}
/** The person after these offers were set. */
export const after = (person: Person, offers: readonly Offer[]) =>
  offers.reduce((p, { change: { after: records } }) => written(p, records), person);

/** The sessions there will be on these days, with everything counted in that the coach's quick changes do. */
export const weekOf = (person: Person, from = MONDAY, days = 7): readonly Fitted[] => {
  const last = addDays(from, days - 1);
  const planned = person.planned.filter((p) => p.day >= from && p.day <= last);
  const { routines, library, lifting: settings, situations } = person;
  return [...fit(planned, situations, { routines, library, settings })].sort((a, b) => a.day.localeCompare(b.day));
};
/** Sets in a week for each muscle, by the first muscle of each lift. */
export function setsByMuscle(week: readonly Fitted[]): Record<string, number> {
  const sets: Record<string, number> = {};
  for (const { exerciseId, sets: n } of week.flatMap((s) => s.lifts)) {
    const muscle = known(exerciseId).primaryMuscles[0]!;
    sets[muscle] = (sets[muscle] ?? 0) + n;
  }
  return sets;
}

// ---------- what is read ----------

/** Every text a person reads in it. */
export const texts = (checkIn: CheckIn): string[] => [
  checkIn.title,
  checkIn.food,
  ...checkIn.numbers.flatMap((n) => [n.name, n.value]),
  ...checkIn.changes.flatMap((c) => [
    c.change.summary,
    c.change.why ?? '',
    c.from,
    c.to,
    ...c.numbers.flatMap((n) => [n.name, n.value]),
  ]),
];
export const ofKind = (checkIn: CheckIn, kind: OfferKind) => checkIn.changes.filter((c) => c.kind === kind);

export { fit, known, LIBRARY, lifting, LOWER, planFor, sport, UPPER };
