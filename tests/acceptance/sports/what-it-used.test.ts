import type { z } from 'zod';

import type { WorkoutSession } from '@/contracts/entities/training';
import { partsUsed } from '@/domain/sports/parts';

/**
 * partsUsed(session) -> { legs, pull, chest, heart }, each a whole number from 0 (rested) to 3 (a lot): what the page after a
 * session shows under "What it used". The numbers are the table in docs/specs/sports.md, part B 5: pull is "Pull, grip",
 * chest is "Chest, shoulders", heart is "Heart, lungs". The effort then turns them up or down (section 4, "Session, done").
 * `session` is the contract's WorkoutSession. Its sport.style is the kind of session, in the words of the same file, part B 4.
 */
type Session = z.infer<typeof WorkoutSession>;
type Parts = readonly [legs: number, pull: number, chest: number, heart: number];

/** Somebody made up, on Wednesday, December 16, from 18:00. */
const START = '2026-12-16T18:00:00.000Z';
const done = (sportId: string, style: string | null, minutes: number, effort: Session['effort']): Session => ({
  id: 'session-1',
  kind: sportId === 'run' ? 'run' : sportId === 'mobility' ? 'mobility' : 'sport',
  title: 'A session',
  day: '2026-12-16',
  startedAt: START,
  endedAt: new Date(Date.parse(START) + minutes * 60_000).toISOString(),
  exercises: [],
  run: null,
  mobility: null,
  notes: '',
  sportId,
  sport: { minutes, style },
  effort,
});
const used = (sportId: string, style: string | null, minutes: number, effort: number): Parts => {
  const { legs, pull, chest, heart } = partsUsed(done(sportId, style, minutes, { value: effort, guessed: false }));
  return [legs, pull, chest, heart];
};

/** The table, for an effort that changes nothing. */
const TABLE: [what: string, sportId: string, style: string | null, minutes: number, parts: Parts][] = [
  ['an easy ride', 'bike', 'easy', 45, [1, 0, 0, 1]],
  ['a long ride', 'bike', 'long', 120, [2, 0, 0, 2]],
  ['a ride in the hills', 'bike', 'hills', 60, [3, 0, 0, 3]],
  ['swim drills', 'swim', 'drills', 40, [0, 1, 1, 1]],
  ['swim intervals', 'swim', 'intervals', 40, [0, 2, 3, 3]],
  ['a swim in open water', 'swim', 'open water', 40, [0, 2, 3, 2]],
  ['a boulder session', 'climb', 'boulder', 90, [1, 3, 1, 1]],
  ['a boulder session of 45 minutes', 'climb', 'boulder', 45, [1, 3, 1, 1]],
  ['a boulder session of 44 minutes', 'climb', 'boulder', 44, [1, 2, 1, 1]],
  ['a top rope session', 'climb', 'top rope', 90, [1, 2, 1, 1]],
  ['a walk', 'walk', null, 30, [0, 0, 0, 1]],
  ['a short hike', 'hike', null, 90, [1, 0, 0, 1]],
  ['a hike of 3 hours', 'hike', null, 180, [3, 0, 0, 2]],
  ['tennis drills', 'tennis', 'drills', 60, [1, 1, 1, 1]],
  ['a tennis match', 'tennis', 'match', 75, [2, 1, 2, 2]],
  ['soccer practice', 'soccer', 'practice', 90, [2, 0, 0, 2]],
  ['a soccer game', 'soccer', 'game', 90, [3, 0, 0, 3]],
  ['a boxing class', 'boxing', 'class', 60, [1, 0, 2, 2]],
  ['jiu-jitsu sparring', 'bjj', 'sparring', 75, [2, 3, 2, 3]],
  ['a CrossFit class', 'crossfit', 'class', 60, [2, 2, 2, 3]],
  ['a dance class', 'dance', 'class', 60, [2, 0, 0, 2]],
  ['a day of skiing', 'ski', null, 240, [3, 0, 0, 1]],
];
/** Also a sport that Telic does not know, with no kind. The table leaves its numbers open, so only the limits are asked. */
const SPORTS: [what: string, sportId: string, style: string | null, minutes: number][] = [
  ...TABLE.map(([what, sportId, style, minutes]): [string, string, string | null, number] => [what, sportId, style, minutes]),
  ['something typed by hand', 'custom:slackline', null, 45],
];

describe('what a finished session used', () => {
  it.each(TABLE)('[SPORT-013] for %s is what the table says, with an effort of 7 or 8', (_, sportId, style, minutes, parts) => {
    expect(used(sportId, style, minutes, 7)).toEqual(parts);
    expect(used(sportId, style, minutes, 8)).toEqual(parts);
  });

  it.each(SPORTS)('[SPORT-013] for %s is at most a little, with an effort of 1 to 3', (_, sportId, style, minutes) => {
    const usual = used(sportId, style, minutes, 7);
    for (const effort of [1, 2, 3]) expect(used(sportId, style, minutes, effort)).toEqual(usual.map((part) => Math.min(part, 1)));
  });

  it.each(SPORTS)('[SPORT-013] for %s is at most some, with an effort of 4 to 6', (_, sportId, style, minutes) => {
    const usual = used(sportId, style, minutes, 7);
    for (const effort of [4, 5, 6]) expect(used(sportId, style, minutes, effort)).toEqual(usual.map((part) => Math.min(part, 2)));
  });

  it.each(SPORTS)('[SPORT-013] for %s has a highest part of 3, with an effort of 9 or 10', (_, sportId, style, minutes) => {
    const usual = used(sportId, style, minutes, 7);
    const most = Math.max(...usual);
    for (const effort of [9, 10]) {
      const hard = used(sportId, style, minutes, effort);
      expect(Math.max(...hard)).toBe(3);
      // Only what was used most goes up. When two parts share the first place, one or both may.
      hard.forEach((part, i) => expect(usual[i] === most ? [most, 3] : [usual[i]]).toContain(part));
    }
  });

  it('[SPORT-013] follows the effort when it is changed: 3, then 5, then 9', () => {
    expect([3, 5, 9].map((effort) => used('climb', 'boulder', 90, effort))).toEqual([
      [1, 1, 1, 1],
      [1, 2, 1, 1],
      [1, 3, 1, 1],
    ]);
    expect([3, 5, 9].map((effort) => used('climb', 'top rope', 90, effort))).toEqual([
      [1, 1, 1, 1],
      [1, 2, 1, 1],
      [1, 3, 1, 1],
    ]);
  });

  it('[SPORT-013] is what the table says when no effort was given, also when one was filled in as a guess', () => {
    const intervals = { legs: 0, pull: 2, chest: 3, heart: 3 };
    for (const effort of [null, undefined, { value: 5, guessed: true }, { value: 3, guessed: true }])
      expect(partsUsed(done('swim', 'intervals', 40, effort))).toEqual(intervals);
  });

  it('[SPORT-013] stays within 0 and 3 for a session of no minutes and for one of a whole day', () => {
    for (const minutes of [0, 1440])
      for (let effort = 1; effort <= 10; effort += 1)
        for (const part of used('climb', 'boulder', minutes, effort)) expect([0, 1, 2, 3]).toContain(part);
  });
});
