import { addSport, moveSport } from '@/domain/sports';

/**
 * Your order. The first one is Your main thing. From the app it uses, named here because no contract names it:
 *
 *   addSport(sports, { id, name }) of `@/domain/sports`: the list with this activity at the end.
 *   moveSport(sports, from, to) of `@/domain/sports`: the list with one moved from place to place. The first place is 0.
 *
 * The screen calls both, for a tap, a drag and the VoiceOver action. That the order outlives a restart is in
 * tests/acceptance/onboarding/steps.test.ts. The drag and VoiceOver themselves are in docs/build/PHONE_CHECKS.md.
 */
const CLIMB = { id: 'climb', name: 'Climbing' };
const SWIM = { id: 'swim', name: 'Swimming' };
const SLACKLINE = { id: 'custom:slackline', name: 'Slackline' };
type Sports = ReturnType<typeof addSport>;
const picked = (...sports: (typeof CLIMB)[]) => sports.reduce<Sports>((list, sport) => addSport(list, sport), []);
const names = (sports: Sports) => sports.map((s) => s.name);

const THREE = picked(CLIMB, SWIM, SLACKLINE);

it('[SPORT-001] the activity picked first is the first in the order, the next one comes after it', () => {
  expect(names(picked(SWIM, CLIMB))).toEqual(['Swimming', 'Climbing']);
});

it('[SPORT-001] an activity picked twice is in the order once', () => {
  expect(names(picked(SWIM, CLIMB, SWIM))).toEqual(['Swimming', 'Climbing']);
});

it('[SPORT-001] a 13th activity is not added, and the 12 stay as they were', () => {
  const twelve = picked(...Array.from({ length: 12 }, (_, i) => ({ id: `custom:game-${i}`, name: `Game ${i}` })));

  expect(addSport(twelve, CLIMB)).toEqual(twelve);
});

it('[SPORT-004] the third moved to the top becomes the main thing, and the others keep their order', () => {
  expect(names(moveSport(THREE, 2, 0))).toEqual(['Slackline', 'Climbing', 'Swimming']);
});

it('[SPORT-004] moved up by one, it stands second', () => {
  expect(names(moveSport(THREE, 2, 1))).toEqual(['Climbing', 'Slackline', 'Swimming']);
});

it('[SPORT-004] the first moved to the end is no longer the main thing', () => {
  expect(names(moveSport(THREE, 0, 2))).toEqual(['Swimming', 'Slackline', 'Climbing']);
});

it.each([
  ['the first one up', 0, -1],
  ['the last one down', 2, 3],
])('[SPORT-004] moving %s changes nothing', (_, from, to) => {
  expect(names(moveSport(THREE, from, to))).toEqual(names(THREE));
});

it('[SPORT-004] what belongs to an activity moves with it', () => {
  const [climbing, ...others] = THREE;
  const sports = [{ ...climbing!, fixedDays: [1, 4] }, ...others];

  expect(moveSport(sports, 0, 2)[2]).toMatchObject({ id: 'climb', fixedDays: [1, 4] });
});
