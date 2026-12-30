import { PlaceKind } from '@/contracts/entities/places';
import { checkBody } from '@/contracts/records';
import { newPlace, placeForWorkout, trainAt } from '@/domain/places';

import { lb, plan, routine, startRoutine } from '../lifting/workout';
import { added, plenty, type Gym } from './gym';

/** GYM-006, the rules. The flow accept/places.yml adds a place with its plates and starts a workout there. */
const KINDS = PlaceKind.options;
const usual = (places: readonly Gym[]) => places.filter((p) => p.usual).map((p) => p.name);
const goesTo = (places: readonly Gym[]) =>
  placeForWorkout({ places, pins: [], choices: [], fix: null, last: null, picked: null, now: '2026-12-30T18:00:00.000Z' })
    .placeId;
/** Adds them one after the other, as a person does. */
const add = (...names: string[]) =>
  names.reduce<Gym[]>(
    (places, name, i) => [...places, newPlace(places, { id: `place-${i}`, name, kind: 'gym', unit: 'lb' })],
    [],
  );

describe('a place added by hand', () => {
  it('[GYM-006] is the usual one when it is the first, and the next workout is there', () => {
    const places = add('Zottish Hall');
    expect(usual(places)).toEqual(['Zottish Hall']);
    expect(goesTo(places)).toBe('place-0');
  });

  it('[GYM-006] is not the usual one when there is one already', () => {
    const places = add('Zottish Hall', 'Zottish Garage', 'Zottish Pool');
    expect(usual(places)).toEqual(['Zottish Hall']);
    expect(goesTo(places)).toBe('place-0');
  });

  it.each(KINDS)('[GYM-006] can be kept as it is, whatever kind it is: %s', (kind) => {
    const place = added(kind);
    expect(checkBody('gym', place)).toEqual({ ok: true });
    expect(place).toMatchObject({ kind, listedId: null, visitingUntil: null, usual: true });
  });

  it.each(['Ü', 'Спортзал №1 🏋️', 'A place with a name of forty characters.'])('[GYM-006] keeps its name: %s', (name) => {
    const place = added('gym', { name });
    expect(place.name).toBe(name);
    expect(checkBody('gym', place)).toEqual({ ok: true });
  });

  it('[GYM-006] says of what is there only that it is likely, until the person has looked', () => {
    const { pieces } = added('gym');
    expect(pieces.length).toBeGreaterThan(0);
    expect(pieces.filter((p) => p.state !== 'guess' || p.source !== 'guess')).toEqual([]);
    expect(added('home').pieces).toEqual([]);
  });
});

describe('its bars, plates and dumbbells', () => {
  const upper = routine([plan('Bench', 3), plan('Curl', 3, { equipment: 'dumbbell' })]);
  const hall: Gym = { ...added('gym'), plates: plenty(45, 25), dumbbells: { top: 30, step: 5, missing: [] } };
  const last = trainAt(startRoutine(upper), null, 'lb');
  const did = {
    ...last,
    id: 'last-week',
    endedAt: '2026-03-02T18:00:00.000Z',
    exercises: last.exercises.map((e, i) => ({
      ...e,
      sets: e.sets.map((s) => ({ ...s, weightKg: lb(i === 0 ? 205 : 40), reps: 8, done: true })),
    })),
  };

  it('[GYM-006] are what the next workout asks for', () => {
    const [bench, curl] = trainAt(startRoutine(upper, [did]), hall, 'lb').exercises;
    for (const s of bench!.sets) expect(s.weightKg).toBeCloseTo(lb(195), 9);
    for (const s of curl!.sets) expect(s.weightKg).toBeCloseTo(lb(30), 9);
  });

  it('[GYM-006] and the workout knows where it was', () => {
    expect(trainAt(startRoutine(upper), hall, 'lb')).toMatchObject({ gymId: hall.id });
    expect(trainAt(startRoutine(upper), null, 'lb')).toMatchObject({ gymId: null });
  });
});
