import { checkBody } from '@/contracts/records';
import { addDays } from '@/domain/dates';
import { imBack } from '@/domain/coach/situations';
import { shamingWords } from '@/domain/safety';

import {
  after,
  aPerson,
  before,
  buildCheckIn,
  change,
  cut,
  eaten,
  eats,
  gain,
  hold,
  LAST_MONDAY,
  LB,
  MONDAY,
  morning,
  newPerson,
  ofKind,
  onALine,
  SAM,
  SAMS_PACE,
  setCheckIn,
  sick,
  slowerBy,
  texts,
  tooSlow,
  weighed,
  type Person,
} from './person';

/** The food target once the offer about food was set. The one in force, when there is no such offer. */
const nextKcal = (person: Person) => after(person, ofKind(buildCheckIn(person), 'food')).target?.kcal;
const foodOffers = (person: Person) => ofKind(buildCheckIn(person), 'food');
const daysAgo = (n: number) => addDays(MONDAY, -n);

describe('two weeks of weight against the goal', () => {
  const holding = { goal: hold, profile: { ...SAM, goal: 'maintain', targetWeightKg: null } } as const;
  const gaining = { goal: gain, profile: { ...SAM, goal: 'gain', targetWeightKg: 97 } } as const;

  it.each([
    ['a cut that goes too slowly', 2300, { measures: onALine(-0.2) }],
    ['a cut on which nothing is lost', 2300, { measures: onALine(0) }],
    ['a cut that goes too fast', 2500, { measures: onALine(-0.7) }],
    ['a gain that goes too slowly', 2500, { ...gaining, measures: onALine(0) }],
    ['a gain that goes too fast', 2300, { ...gaining, measures: onALine(0.5) }],
    ['holding, while weight goes up', 2300, { ...holding, measures: onALine(0.3) }],
    ['holding, while weight goes down', 2500, { ...holding, measures: onALine(-0.3) }],
  ] as const)('[WEEK-001] %s: 2,400 kcal becomes %i', (_, kcal, over) => {
    expect(nextKcal(aPerson(over))).toBe(kcal);
  });

  it.each([
    ['on the goal', SAMS_PACE],
    ['a tenth of a pound a week slower than the goal', slowerBy(0.1)],
    ['a tenth of a pound a week faster than the goal', slowerBy(-0.1)],
  ])('[WEEK-001] %s: food stays as it is', (_, perWeek) => {
    expect(foodOffers(aPerson({ measures: onALine(perWeek) }))).toEqual([]);
  });

  it.each([
    ['slower', 0.3, 2300],
    ['faster', -0.3, 2500],
  ])('[WEEK-001] three tenths of a pound a week %s than the goal is enough', (_, pounds, kcal) => {
    expect(nextKcal(aPerson({ measures: onALine(slowerBy(pounds)) }))).toBe(kcal);
  });

  it('[WEEK-001] anywhere between the slowest and the fastest pace of the goal is on the goal', () => {
    const goal = cut({ pace: { low: 0.25, high: 0.75 } });
    // A quarter of a percent of 90 kg is 0.225 kg a week, three quarters are 0.675 kg.
    for (const perWeek of [-0.25, SAMS_PACE, -0.65]) {
      expect(foodOffers(aPerson({ goal, measures: onALine(perWeek) }))).toEqual([]);
    }
  });

  it('[WEEK-001] the step is 100 kcal, however far the weight is off the goal', () => {
    expect(nextKcal(aPerson({ measures: onALine(1.4) }))).toBe(2300);
  });

  it('[WEEK-001] waist and body fat are no weight', () => {
    const waist = onALine(1).map((m) => ({ ...m, id: `waist-${m.day}`, kind: 'waist' as const }));
    expect(foodOffers(aPerson({ measures: [...onALine(SAMS_PACE), ...waist] }))).toEqual([]);
  });

  it('[WEEK-001] two weigh-ins on one morning are no reason for a change', () => {
    const twice = onALine(SAMS_PACE).flatMap((m) => [m, { ...m, id: `${m.id}-again` }]);
    expect(foodOffers(aPerson({ measures: twice }))).toEqual([]);
  });
});

describe('the change itself', () => {
  const person = tooSlow();

  it('[WEEK-001] is one change that waits for the person, made by the check-in, from today', () => {
    const offers = foodOffers(person);
    expect(offers).toHaveLength(1);
    expect(offers[0]!.change).toMatchObject({ by: 'check-in', area: 'foodTarget', status: 'waiting' });
    expect(after(person, offers).target!.from).toBe(MONDAY);
  });

  it('[WEEK-001] can be stored, and has the target as it was', () => {
    const offered = foodOffers(person)[0]!.change;
    expect(checkBody('change', offered)).toEqual({ ok: true });
    expect(offered.before.map((r) => r.body)).toEqual([person.target]);
  });

  it('[WEEK-001] shows the calories now and after it', () => {
    const [offer] = foodOffers(person);
    expect(offer!.from).toContain('2,400');
    expect(offer!.to).toContain('2,300');
  });

  it('[WEEK-001] protein, carbs and fat still add up to the calories', () => {
    const { target } = after(person, foodOffers(person));
    expect(Math.abs(target!.proteinG * 4 + target!.carbsG * 4 + target!.fatG * 9 - 2300)).toBeLessThanOrEqual(15);
    expect(target!.proteinG).toBe(160);
  });

  it('[WEEK-001] is not a safety change, because nothing about it is unsafe', () => {
    expect(foodOffers(person)[0]!.safety).toBe(false);
  });

  it('[WEEK-001] working it out changes nothing in what it was given', () => {
    const given = JSON.stringify(person);
    buildCheckIn(person);
    expect(JSON.stringify(person)).toBe(given);
  });
});

describe('not enough to go by', () => {
  it('[WEEK-001] 5 days with food are enough', () => {
    expect(nextKcal(tooSlow({ days: eaten({ logged: (ago) => ago <= 5 }) }))).toBe(2300);
  });

  it('[WEEK-001] 4 days with food are too few', () => {
    expect(foodOffers(tooSlow({ days: eaten({ logged: (ago) => ago <= 4 }) }))).toEqual([]);
  });

  it('[WEEK-001] 4 weigh-ins in the two weeks are enough', () => {
    const days = [1, 5, 9, 13, ...before(MONDAY, 40).map((_, n) => n + 15)].map(daysAgo);
    expect(nextKcal(tooSlow({ measures: onALine(-0.2, { days }) }))).toBe(2300);
  });

  it('[WEEK-001] 3 weigh-ins in the two weeks are too few, also with many before that', () => {
    const days = [1, 7, 13, ...before(MONDAY, 40).map((_, n) => n + 15)].map(daysAgo);
    expect(foodOffers(tooSlow({ measures: onALine(-0.2, { days }) }))).toEqual([]);
  });

  it('[WEEK-001] with less than two weeks of weigh-ins food stays as it is', () => {
    expect(foodOffers(tooSlow({ measures: onALine(-0.2, { days: before(MONDAY, 9) }) }))).toEqual([]);
  });

  it('[WEEK-001] when the last weigh-in is 8 days old food stays as it is', () => {
    const days = before(daysAgo(7), 30);
    expect(foodOffers(tooSlow({ measures: onALine(-0.2, { days }) }))).toEqual([]);
  });

  it('[WEEK-001] a goal of 3 days old is not judged by the weeks before it', () => {
    expect(foodOffers(tooSlow({ goal: cut({ startedOn: daysAgo(3), startWeightKg: 90 }) }))).toEqual([]);
  });

  it.each([
    ['no goal', { goal: null }],
    ['no food target', { target: null }],
    ['no body in the profile', { profile: { ...SAM, sex: null, birthYear: null, heightCm: null, weightKg: null } }],
  ] as const)('[WEEK-001] with %s no food change is made up', (_, over) => {
    expect(foodOffers(tooSlow(over))).toEqual([]);
  });

  it('[WEEK-001] somebody who set up Telic this morning gets a check-in without changes', () => {
    expect(buildCheckIn(newPerson()).changes).toEqual([]);
  });
});

describe('weight that is not fat', () => {
  it.each(before(MONDAY, 14).map((day, n) => [n + 1, day] as const))(
    '[WEEK-001] on the goal, with a weigh-in that is 3 lb higher %i days ago, food stays as it is',
    (_, day) => {
      const measures = onALine(SAMS_PACE).map((m) => (m.day === day ? weighed(day, m.value + 3 * LB) : m));
      expect(foodOffers(aPerson({ measures }))).toEqual([]);
    },
  );

  it.each([
    ['sick now', [sick(daysAgo(3), null)]],
    ['sick all week, and back since yesterday', imBack([sick(daysAgo(8), null)], daysAgo(1))],
  ])('[WEEK-001] %s: food is not taken down', (_, situations) => {
    expect(nextKcal(tooSlow({ situations }))).toBeGreaterThanOrEqual(2400);
  });
});

describe('a goal that is there', () => {
  it('[WEEK-001] at the landing weight of a cut, food is not taken down any more', () => {
    const person = aPerson({ profile: { ...SAM, weightKg: 79 }, measures: onALine(-0.1, { kg: 79 }) });
    expect(nextKcal(person)).toBeGreaterThanOrEqual(2400);
  });

  it('[WEEK-001] under it, food is not taken down either', () => {
    const person = aPerson({ profile: { ...SAM, weightKg: 77 }, measures: onALine(0, { kg: 77 }) });
    expect(nextKcal(person)).toBeGreaterThanOrEqual(2400);
  });

  it('[WEEK-001] at the landing weight of a gain, food does not go up any more', () => {
    const goal = { ...gain, landKg: { low: 88, high: 90 } };
    expect(nextKcal(aPerson({ goal, measures: onALine(0.05, { kg: 89.5 }) }))).toBeLessThanOrEqual(2400);
  });

  it('[WEEK-001] in a planned hold of a cut, weight that stays the same is no reason for less food', () => {
    // Eight weeks of losing, and now the last days of the two that hold.
    const measures = onALine(SAMS_PACE).map((m) => ({ ...m, value: m.day >= daysAgo(13) ? 90 : m.value - 0.8 }));
    expect(nextKcal(aPerson({ goal: cut({ holds: true, startedOn: daysAgo(69) }), measures }))).toBeGreaterThanOrEqual(2400);
  });
});

describe('once in a week', () => {
  /** What the log says after the check-in was opened on Monday and everything on it was set or declined. */
  const answered = (yes: boolean, person = tooSlow()): Person => {
    const checkIn = buildCheckIn(person);
    const ticked = yes ? checkIn.changes : [];
    const changes = setCheckIn(
      checkIn,
      ticked.map((c) => c.change.id),
      morning(MONDAY),
    );
    return { ...after(person, ticked), changes, checkIns: [MONDAY] };
  };
  const TUESDAY = addDays(MONDAY, 1);

  it('[WEEK-001] opened again on the day it was set, food does not move a second time', () => {
    expect(foodOffers({ ...answered(true), now: new Date(morning(MONDAY).getTime() + 3_600_000) })).toEqual([]);
  });

  it('[WEEK-001] opened again on Tuesday, food does not move a second time', () => {
    expect(foodOffers({ ...answered(true), now: morning(TUESDAY) })).toEqual([]);
  });

  it('[WEEK-001] a food change that was left out is not offered again in the same week', () => {
    expect(foodOffers({ ...answered(false), now: morning(TUESDAY) })).toEqual([]);
  });

  it('[WEEK-001] less food that was declined from the coach five days ago is not offered here in other words', () => {
    const offered = foodOffers(tooSlow())[0]!.change;
    const when = morning(daysAgo(5)).toISOString();
    const coach = change({
      ...offered,
      id: 'coach-1',
      by: 'coach',
      status: 'declined',
      at: when,
      decidedAt: when,
      summary: 'Eat a little less',
    });
    expect(foodOffers(tooSlow({ changes: [coach] }))).toEqual([]);
  });

  it('[WEEK-001] first opened on Tuesday, it is the same 100 kcal, from Tuesday', () => {
    const person = tooSlow({}, TUESDAY);
    expect(after(person, foodOffers(person)).target).toMatchObject({ kcal: 2300, from: TUESDAY });
  });

  it('[WEEK-001] three weeks late, it is 100 kcal and not 300', () => {
    expect(nextKcal(tooSlow({ checkIns: [daysAgo(28)] }))).toBe(2300);
  });

  it('[WEEK-001] a target that starts tomorrow, made in a time zone further east, is replaced from today', () => {
    const person = tooSlow({ target: eats(2400, { from: TUESDAY }) });
    const { target } = after(person, foodOffers(person));
    expect(target!.from <= TUESDAY).toBe(true);
    expect(target!.kcal).toBeGreaterThanOrEqual(2300);
  });

  it('[WEEK-001] the week before, with the same numbers, gives the same change', () => {
    const goal = cut({ startedOn: addDays(LAST_MONDAY, -70) });
    expect(nextKcal(tooSlow({ goal }, LAST_MONDAY))).toBe(2300);
  });
});

describe('a week with too little in it', () => {
  const thin = tooSlow({ days: eaten({ logged: (ago) => [2, 4, 6].includes(ago) }) });

  it('[WEEK-002] with 3 of 7 days logged, there is no food change', () => {
    expect(foodOffers(thin)).toEqual([]);
  });

  it('[WEEK-002] it says no change, and that food was logged on 3 of 7 days', () => {
    const { food } = buildCheckIn(thin);
    expect(food).toMatch(/no change/i);
    expect(food).toMatch(/\b(3|three)\b.*\b(7|seven)\b/i);
    expect(food).toMatch(/log/i);
  });

  it('[WEEK-002] it is said without shaming', () => {
    for (const person of [thin, tooSlow({ days: eaten({ logged: () => false }) }), newPerson()]) {
      expect(texts(buildCheckIn(person)).flatMap(shamingWords)).toEqual([]);
    }
  });

  it('[WEEK-002] with nothing logged at all, food says no change too', () => {
    const person = tooSlow({ days: eaten({ logged: () => false }) });
    expect(foodOffers(person)).toEqual([]);
    expect(buildCheckIn(person).food).toMatch(/no change/i);
  });

  it('[WEEK-002] with food logged and nobody on the scale, the reason is the weigh-ins', () => {
    const { food } = buildCheckIn(tooSlow({ measures: [] }));
    expect(food).toMatch(/no change/i);
    expect(food).toMatch(/weigh/i);
  });

  it('[WEEK-002] few logged days do not hold back the rest of the week', () => {
    const recover = eaten({ logged: (ago) => ago <= 3, band: (ago) => (ago <= 4 ? 'recover' : 'maintain') });
    expect(ofKind(buildCheckIn(tooSlow({ days: recover })), 'easier_week')).toHaveLength(1);
  });
});

describe('what may be read', () => {
  const POUNDS = /\d\s*(lb|lbs|pounds?)\b/i;
  const KILOS = /\d\s*(kg|kilos?|kilograms?)\b/i;
  const read = (person: Person) => texts(buildCheckIn(person)).join('\n');

  it('[WEEK-001] a person who weighs in pounds reads no kilograms', () => {
    expect(read(tooSlow())).toMatch(POUNDS);
    expect(read(tooSlow())).not.toMatch(KILOS);
  });

  it('[WEEK-001] a person who weighs in kilograms reads no pounds', () => {
    const person = tooSlow({ settings: { 'units.weight': 'kg' }, profile: { ...SAM, weightUnit: 'kg' } });
    expect(read(person)).toMatch(KILOS);
    expect(read(person)).not.toMatch(POUNDS);
  });

  it('[SET-014] with weight hidden, no weight is in it', () => {
    for (const person of [tooSlow, aPerson].map((of) => of({ settings: { 'weight.hide': true } }))) {
      expect(read(person)).not.toMatch(POUNDS);
      expect(read(person)).not.toMatch(KILOS);
    }
  });

  it('[SET-014] with protein only, no calorie number is in it', () => {
    for (const person of [tooSlow, aPerson].map((of) => of({ settings: { 'food.numbers': 'protein_only' } }))) {
      expect(read(person)).not.toMatch(/kcal|calorie/i);
      expect(read(person)).not.toMatch(/2,?[345]00/);
    }
  });
});
