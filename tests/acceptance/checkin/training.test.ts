import { imBack, somethingHurts } from '@/domain/coach/situations';
import { addDays } from '@/domain/dates';

import {
  after,
  aPerson,
  buildCheckIn,
  CHEST,
  eaten,
  known,
  lastUppers,
  lifted,
  lifting,
  LOWER,
  MONDAY,
  morning,
  ofKind,
  setCheckIn,
  setsByMuscle,
  sick,
  sport,
  texts,
  topped,
  UPPER,
  weekOf,
  type Offer,
  type Person,
} from './person';

const NEXT_MONDAY = addDays(MONDAY, 7);
const YESTERDAY = addDays(MONDAY, -1);
const offersOf = (person: Person, kind: Offer['kind']) => ofKind(buildCheckIn(person), kind);
/** Sets in the coming seven days, muscle by muscle, now and once these offers were set. */
const compare = (person: Person, offers: readonly Offer[]) => ({
  now: setsByMuscle(weekOf(person)),
  then: setsByMuscle(weekOf(after(person, offers))),
});

describe('lifts at the top of their range', () => {
  const strong = (over: Partial<Person> = {}) => aPerson({ sessions: topped(['bench-press']), ...over });

  it('[WEEK-003] after 3 sessions running, the chest gets 2 more sets a week, and nothing else changes', () => {
    const person = strong();
    const { now, then } = compare(person, offersOf(person, 'sets'));
    expect(now[CHEST]).toBe(8);
    expect(then).toEqual({ ...now, [CHEST]: 10 });
  });

  it('[WEEK-003] only sets are added: the days, the lifts and the other sports stay', () => {
    const person = strong();
    const shape = (p: Person) => weekOf(p).map((s) => [s.day, s.sportId, s.lifts.map((l) => l.exerciseId)]);
    expect(shape(after(person, offersOf(person, 'sets')))).toEqual(shape(person));
  });

  it('[WEEK-003] two muscles that are both there each get 2 more', () => {
    const person = strong({ sessions: topped(['bench-press', 'tricep-pushdown']) });
    const { now, then } = compare(person, offersOf(person, 'sets'));
    expect(then).toEqual({ ...now, [CHEST]: 10, triceps_brachii: now.triceps_brachii! + 2 });
  });

  it('[WEEK-003] two sessions are not enough', () => {
    const [last = '', second = '', third = ''] = lastUppers(MONDAY);
    const sessions = [lifted(last, UPPER, ['bench-press']), lifted(second, UPPER, ['bench-press']), lifted(third, UPPER)];
    expect(offersOf(strong({ sessions }), 'sets')).toEqual([]);
  });

  it('[WEEK-003] three sessions with one between them that was not at the top are not three running', () => {
    const [last = '', second = '', third = ''] = lastUppers(MONDAY);
    const top = ['bench-press'];
    const sessions = [
      lifted(last, UPPER, top),
      lifted(second, UPPER),
      lifted(third, UPPER, top),
      lifted(addDays(third, -4), UPPER, top),
    ];
    expect(offersOf(strong({ sessions }), 'sets')).toEqual([]);
  });

  it('[WEEK-003] a muscle with two lifts gets more only when both are at the top', () => {
    const muscle = known('weighted-pull-up').primaryMuscles;
    expect(known('seated-cable-row').primaryMuscles).toEqual(muscle);
    expect(offersOf(strong({ sessions: topped(['weighted-pull-up']) }), 'sets')).toEqual([]);

    const person = strong({ sessions: topped(['weighted-pull-up', 'seated-cable-row']) });
    const { now, then } = compare(person, offersOf(person, 'sets'));
    expect(then).toEqual({ ...now, [muscle[0]!]: now[muscle[0]!]! + 2 });
  });

  it('[WEEK-003] a workout that was thrown away or is still going does not count', () => {
    const [last = '', second = '', third = ''] = lastUppers(MONDAY);
    const top = ['bench-press'];
    const going = lifted(last, UPPER, top, { endedAt: null });
    expect(offersOf(strong({ sessions: [going, lifted(second, UPPER, top), lifted(third, UPPER, top)] }), 'sets')).toEqual([]);
  });

  it.each([
    ['is sick', [sick(addDays(MONDAY, -2), null)]],
    ['is back from being sick since yesterday', imBack([sick(addDays(MONDAY, -6), null)], YESTERDAY)],
    [
      'has a shoulder that hurts since yesterday',
      [somethingHurts({ id: 'hurts-1', part: 'shoulder', day: YESTERDAY }).situation],
    ],
  ])('[WEEK-003] nobody gets more sets for the chest who %s', (_, situations) => {
    expect(offersOf(strong({ situations }), 'sets')).toEqual([]);
  });

  it('[WEEK-003] the muscle has its everyday name, and no weight to lift is told', () => {
    const checkIn = buildCheckIn(strong());
    const read = texts({ ...checkIn, food: '', numbers: [], changes: ofKind(checkIn, 'sets') }).join('\n');
    expect(read).toMatch(/chest/i);
    expect(read).not.toMatch(/pectoralis|_/);
    expect(read).not.toMatch(/\d\s*(lb|kg)\b/i);
  });

  it('[WEEK-003] without a session that has a lift for it in the plan, nothing is offered', () => {
    expect(offersOf(strong({ planned: [], routines: [] }), 'sets')).toEqual([]);
  });

  it('[WEEK-003] somebody who does not lift is offered no sets', () => {
    const planned = [0, 2, 4].map((n) => sport(addDays(MONDAY, n), 'swim'));
    expect(offersOf(aPerson({ sessions: [], routines: [], planned }), 'sets')).toEqual([]);
  });
});

describe('a week of low recovery', () => {
  const tired = (days = 4, over: Partial<Person> = {}) =>
    aPerson({ days: eaten({ band: (ago) => (ago >= 1 && ago <= days ? 'recover' : 'maintain') }), ...over });

  it('[WEEK-004] 4 Recover days in the last 7 bring the offer of an easier week, with its own tick', () => {
    expect(offersOf(tired(4), 'easier_week')).toHaveLength(1);
    expect(offersOf(tired(4), 'easier_week')[0]!.change).toMatchObject({ by: 'check-in', status: 'waiting' });
  });

  it('[WEEK-004] 3 do not', () => {
    expect(offersOf(tired(3), 'easier_week')).toEqual([]);
  });

  it('[WEEK-004] Recover days of the week before do not count', () => {
    const days = eaten({ band: (ago) => (ago >= 8 || ago === 1 ? 'recover' : 'maintain') });
    expect(offersOf(aPerson({ days }), 'easier_week')).toEqual([]);
  });

  it('[WEEK-004] days without a score are no Recover days', () => {
    const days = eaten({ band: () => null });
    expect(offersOf(aPerson({ days }), 'easier_week')).toEqual([]);
  });

  it('[WEEK-004] once set, every lift of the next 7 days has one set less, and the week after is as it was', () => {
    const person = tired();
    const next = after(person, offersOf(person, 'easier_week'));
    const lifts = (p: Person, from: string) => weekOf(p, from).map((s) => s.lifts.map((l) => [l.exerciseId, l.sets]));
    expect(lifts(next, MONDAY)).toEqual(weekOf(person).map((s) => s.lifts.map((l) => [l.exerciseId, l.sets - 1])));
    expect(lifts(next, NEXT_MONDAY)).toEqual(lifts(person, NEXT_MONDAY));
  });

  it('[WEEK-004] a lift with one set keeps it', () => {
    const single = { ...UPPER, exercises: UPPER.exercises.map((l) => ({ ...l, sets: 1 })) };
    const person = tired(4, {
      routines: [single, LOWER],
      planned: [lifting(MONDAY, single), lifting(addDays(MONDAY, 2), LOWER)],
    });
    const [upper] = weekOf(after(person, offersOf(person, 'easier_week')));
    expect(upper!.lifts.map((l) => l.sets)).toEqual([1, 1, 1, 1, 1]);
  });

  it('[WEEK-004] other sports get shorter for the same 7 days, and stay in the week', () => {
    const planned = [0, 3, 7].map((n) => sport(addDays(MONDAY, n), 'swim'));
    const person = tired(4, { planned, routines: [], sessions: [] });
    const [first, second, later] = weekOf(after(person, offersOf(person, 'easier_week')), MONDAY, 8);
    for (const swim of [first, second]) {
      expect(swim!.minutes).toBeLessThan(90);
      expect(swim!.minutes).toBeGreaterThan(0);
    }
    expect(later!.minutes).toBe(90);
  });

  it('[WEEK-004] no sets are added, also with lifts at the top of their range', () => {
    expect(offersOf(tired(4, { sessions: topped(['bench-press']) }), 'sets')).toEqual([]);
  });

  it('[WEEK-004] nor when the easier week is unticked', () => {
    const person = tired(4, { sessions: topped(['bench-press']) });
    const checkIn = buildCheckIn(person);
    const ticked = checkIn.changes.filter((c) => c.kind !== 'easier_week');
    const { now, then } = compare(person, ticked);
    expect(then).toEqual(now);
  });

  it('[WEEK-004] opened again on Tuesday, a week that was made easier is not made easier twice', () => {
    const person = tired(6);
    const checkIn = buildCheckIn(person);
    const changes = setCheckIn(
      checkIn,
      checkIn.changes.map((c) => c.change.id),
      morning(MONDAY),
    );
    const tuesday = { ...after(person, checkIn.changes), changes, checkIns: [MONDAY], now: morning(addDays(MONDAY, 1)) };
    expect(offersOf(tuesday, 'easier_week')).toEqual([]);
  });

  it('[WEEK-004] while training is paused for being sick, there is no week to make easier', () => {
    expect(offersOf(tired(5, { situations: [sick(addDays(MONDAY, -5), null)] }), 'easier_week')).toEqual([]);
  });

  it('[WEEK-004] with nothing planned, there is no week to make easier', () => {
    expect(offersOf(tired(5, { planned: [], routines: [], sessions: [] }), 'easier_week')).toEqual([]);
  });
});
