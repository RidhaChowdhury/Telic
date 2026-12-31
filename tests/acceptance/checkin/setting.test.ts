import { checkBody } from '@/contracts/records';
import { SETTINGS } from '@/contracts/settings';
import { addDays } from '@/domain/dates';
import { medicalClaims, shamingWords } from '@/domain/safety';

import {
  after,
  aPerson,
  buildCheckIn,
  eaten,
  MONDAY,
  morning,
  newPerson,
  onALine,
  setCheckIn,
  slept,
  texts,
  threeChanges,
  tooSlow,
  topped,
  weekOf,
  type Person,
} from './person';

/** The rules under the button. The taps are in the flows check-in-set and check-in-close. */
const LATER = new Date(morning(MONDAY).getTime() + 90_000);
const bedtime = (p: Person) => {
  const on = p.settings['sleep.bed.on'] ?? SETTINGS['sleep.bed.on'].default;
  return on ? (p.settings['sleep.bed.at'] ?? SETTINGS['sleep.bed.at'].default) : 'off';
};

describe('three changes', () => {
  const person = threeChanges();
  const checkIn = buildCheckIn(person);
  const ids = checkIn.changes.map((c) => c.change.id);

  it('[WEEK-006] there are three: food, sets and a bedtime, each with an id of its own', () => {
    expect(checkIn.changes.map((c) => c.kind).sort()).toEqual(['bedtime', 'food', 'sets']);
    expect(new Set(ids).size).toBe(3);
  });

  it('[WEEK-006] built again, they have the same ids, so the ticks stay with them', () => {
    expect(buildCheckIn(threeChanges({ now: LATER })).changes.map((c) => c.change.id)).toEqual(ids);
  });

  it.each(['food', 'sets', 'bedtime'] as const)(
    '[WEEK-006] with %s unticked, the other two are applied, and it is declined',
    (left) => {
      const ticked = checkIn.changes.filter((c) => c.kind !== left).map((c) => c.change.id);
      const kept = setCheckIn(checkIn, ticked, LATER);
      expect(kept.map((c) => [c.id, c.status, c.decidedAt]).sort()).toEqual(
        ids.map((id) => [id, ticked.includes(id) ? 'applied' : 'declined', LATER.toISOString()]).sort(),
      );
      for (const change of kept) expect(checkBody('change', change)).toMatchObject({ ok: true });
    },
  );

  it.each(['food', 'sets', 'bedtime'] as const)('[WEEK-006] %s alone changes only itself', (one) => {
    const next = after(
      person,
      checkIn.changes.filter((c) => c.kind === one),
    );
    const changed = {
      food: next.target!.kcal !== person.target!.kcal,
      sets: JSON.stringify(weekOf(next)) !== JSON.stringify(weekOf(person)),
      bedtime: bedtime(next) !== bedtime(person),
    };
    expect(changed).toEqual({ food: false, sets: false, bedtime: false, [one]: true });
  });

  it('[WEEK-006] nothing that lies before today is written', () => {
    const next = after(person, checkIn.changes);
    expect(next.target!.from).toBe(MONDAY);
    const old = (p: Person) => p.planned.filter((s) => s.day < MONDAY);
    expect(old(next)).toEqual(old(person));
  });

  it('[WEEK-006] with none ticked, nothing is applied', () => {
    expect(setCheckIn(checkIn, [], LATER).map((c) => c.status)).toEqual(['declined', 'declined', 'declined']);
  });

  it('[WEEK-006] each has the records as they were, so it can be put back', () => {
    for (const offer of checkIn.changes) {
      const next = after(person, [offer]);
      const back = after(next, [{ ...offer, change: { ...offer.change, after: offer.change.before } }]);
      expect([back.target, weekOf(back), bedtime(back)]).toEqual([person.target, weekOf(person), bedtime(person)]);
    }
  });

  it('[WEEK-008] each has numbers behind it, all of them with a name and a value', () => {
    for (const { numbers } of checkIn.changes) {
      expect(numbers.length).toBeGreaterThan(0);
      for (const { name, value } of numbers) expect([name.trim(), value.trim()]).not.toContain('');
    }
  });

  it('[WEEK-008] behind food stands what was eaten a day: 2,400 kcal', () => {
    const food = checkIn.changes.find((c) => c.kind === 'food');
    expect(food!.numbers.map((n) => n.value).join('\n')).toContain('2,400');
  });

  it('[WEEK-008] behind the bedtime stand the 7 hours 30 of the week', () => {
    const bed = checkIn.changes.find((c) => c.kind === 'bedtime');
    expect(bed!.numbers.map((n) => n.value).join('\n')).toMatch(/\b7\s*(h|hr|hours?)\s*30\b|\b7:30\b|\b7\.5\b/);
  });
});

it('[WEEK-006] opened again on Tuesday, neither what was set nor what was unticked is offered again', () => {
  const person = threeChanges();
  const checkIn = buildCheckIn(person);
  const ticked = checkIn.changes.filter((c) => c.kind !== 'sets');
  const changes = setCheckIn(
    checkIn,
    ticked.map((c) => c.change.id),
    LATER,
  );
  const tuesday = { ...after(person, ticked), changes, checkIns: [MONDAY], now: morning(addDays(MONDAY, 1)) };
  expect(buildCheckIn(tuesday).changes).toEqual([]);
});

it('[WEEK-007] opened on Monday and closed without setting, all three are still offered on Tuesday', () => {
  const tuesday = threeChanges({ checkIns: [MONDAY], now: morning(addDays(MONDAY, 1)) });
  expect(
    buildCheckIn(tuesday)
      .changes.map((c) => c.kind)
      .sort(),
  ).toEqual(['bedtime', 'food', 'sets']);
});

it('[WEEK-006] two changes never write the same record, so one cannot undo the other', () => {
  const people = [
    threeChanges({ sessions: topped(['bench-press', 'tricep-pushdown', 'weighted-pull-up', 'seated-cable-row']) }),
    threeChanges({ days: eaten({ band: () => 'recover' }) }),
  ];
  for (const person of people) {
    const { changes } = buildCheckIn(person);
    const records = changes.flatMap((c) => c.change.after.map((r) => `${r.kind} ${r.id}`));
    expect(new Set(records).size).toBe(records.length);
    expect(new Set(changes.map((c) => c.kind)).size).toBe(changes.length);
  }
});

describe('a week in which nothing needs changing', () => {
  it('[WEEK-009] it says Same again, with three numbers', () => {
    const checkIn = buildCheckIn(aPerson());
    expect(checkIn.changes).toEqual([]);
    expect(checkIn.title).toBe('Same again');
    expect(checkIn.numbers).toHaveLength(3);
    for (const { name, value } of checkIn.numbers) expect([name.trim(), value.trim()]).not.toContain('');
  });

  it('[WEEK-009] it does not say so when there is a change', () => {
    expect(buildCheckIn(tooSlow()).title).not.toMatch(/same again/i);
  });

  it('[WEEK-009] a number that is not known is said in words, and is never NaN, null or undefined', () => {
    const people = [aPerson({ nights: [], measures: [] }), aPerson({ goal: null }), newPerson()];
    for (const person of people) expect(texts(buildCheckIn(person)).join('\n')).not.toMatch(/NaN|null|undefined|Infinity/);
  });
});

describe('the words in every check-in', () => {
  const everyone: readonly (readonly [string, Person])[] = [
    ['same again', aPerson()],
    ['three changes', threeChanges()],
    ['too fast', aPerson({ measures: onALine(-1.2) })],
    ['an easier week', aPerson({ days: eaten({ band: () => 'recover' }), sessions: topped(['bench-press']) })],
    ['nothing logged', tooSlow({ days: eaten({ logged: () => false }), nights: slept(300) })],
    ['a new person', newPerson()],
  ];

  it.each(everyone)('[SAFE-003] %s: nothing shames', (_, person) => {
    expect(texts(buildCheckIn(person)).flatMap(shamingWords)).toEqual([]);
  });

  it.each(everyone)('[SAFE-004] %s: no medical claim', (_, person) => {
    expect(texts(buildCheckIn(person)).flatMap(medicalClaims)).toEqual([]);
  });
});

it('[WEEK-006] on Tuesday, everything is from Tuesday', () => {
  const tuesday = addDays(MONDAY, 1);
  const checkIn = buildCheckIn(threeChanges({}, tuesday));
  expect(checkIn.day).toBe(tuesday);
  expect(after(threeChanges({}, tuesday), checkIn.changes).target!.from).toBe(tuesday);
});
