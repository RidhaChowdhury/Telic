import { SportList } from '@/contracts/entities/profile';
import { addSport, findActivities } from '@/domain/sports';

/**
 * The search in What do you do? From the app it uses, named here because no contract names it:
 *
 *   findActivities(text) of `@/domain/sports`: { matches, own }. `matches` are the activities found, each { id, name }.
 *     `own` is the row that adds the typed words as the person's own activity, { id, name }, or null. Its id is
 *     "custom:<slug>", as the contract's SportId has it.
 *   addSport(sports, { id, name }) of `@/domain/sports`: the list with this activity at the end.
 */
const nothing = (text: string) => {
  const { matches, own } = findActivities(text);
  expect(matches).toEqual([]);
  return own;
};

describe('words that match no activity', () => {
  it('[SPORT-003] can be added as the own activity', () => {
    expect(nothing('Glimmerball')).toEqual({ id: expect.stringMatching(/^custom:/), name: 'Glimmerball' });
  });

  it('[SPORT-003] are taken as typed, without the spaces around them', () => {
    expect(nothing('  Glimmerball on ice ')?.name).toBe('Glimmerball on ice');
  });

  it.each([
    ['another alphabet', 'Лапта'],
    ['Chinese', '毽子毽'],
    ['accents', 'Ulläbøl'],
    ['signs', 'Zorb & Quux!'],
    ['one letter and a sign', 'Q?'],
  ])('[SPORT-003] in %s make an activity that can be saved', (_, text) => {
    const own = findActivities(text).own;

    expect(own?.name.toLowerCase()).toBe(text.toLowerCase());
    expect(SportList.safeParse({ sports: addSport([], own!) }).success).toBe(true);
  });

  it('[SPORT-003] two different ones are two activities', () => {
    expect(nothing('Лапта')?.id).not.toBe(nothing('Городки')?.id);
  });

  it('[SPORT-003] that are too long still make an activity that can be saved', () => {
    const own = nothing('Glimmerball with all of my neighbors and their many cousins');

    expect(own?.name).toMatch(/^Glimmerball/);
    expect(SportList.safeParse({ sports: addSport([], own!) }).success).toBe(true);
  });
});

describe('when there is nothing to add', () => {
  it.each(['', '   '])('[SPORT-003] no row for "%s"', (text) => {
    expect(findActivities(text).own).toBeNull();
  });

  it('[SPORT-003] no row beside the activity of that very name', () => {
    const { matches, own } = findActivities('climbing');

    expect(matches[0]).toEqual({ id: 'climb', name: 'Climbing' });
    expect(own).toBeNull();
  });
});
