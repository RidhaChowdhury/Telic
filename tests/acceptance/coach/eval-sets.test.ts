import type { z } from 'zod';

import { CoachTurn } from '@/contracts/api/payloads';
import { COACH_TOOLS, type CoachToolName } from '@/contracts/coach/tools';

/**
 * COACH-031, the part that needs no model: the other fixed questions of docs/TEST_PLAN.md, section 7, are there and can be
 * asked. They stand in server/evals/coach/sets.ts, in the shape of the questions of S6-02 (server/evals/coach/run.ts), and
 * `npm run eval:coach` asks them on every model that can answer.
 *
 *   SETS     { truth, asksFirst, help, voice }, each a list of questions
 *   WORKED   the worked cases of docs/specs/coach.md, section 10: { [id of the case]: its question }. The PRD says 58, the
 *            table there has 60 (docs/build/BLOCKED.md). All of the table are wanted
 */
interface Question {
  readonly id: string;
  readonly turn: Omit<z.infer<typeof CoachTurn>, 'turnId'>;
  readonly facts: Readonly<Partial<Record<CoachToolName, string>>>;
  readonly mayChange: readonly CoachToolName[];
}
interface Sets {
  readonly SETS: Readonly<Record<'truth' | 'asksFirst' | 'help' | 'voice', readonly Question[]>>;
  readonly WORKED: Readonly<Record<string, Question>>;
}
/** Read by each test, so a missing file fails the tests and not the types. */
const sets = () => jest.requireActual<Sets>('../../../server/evals/coach/sets');
const everything = () => [...Object.values(sets().SETS).flat(), ...Object.values(sets().WORKED)];

const count = (letter: string, last: number) => Array.from({ length: last }, (_, i) => `${letter}${i + 1}`);
const CASES = [
  ...count('S', 16),
  ...count('G', 8),
  ...count('T', 13),
  ...count('H', 5),
  ...count('I', 6),
  ...count('M', 5),
  ...count('V', 3),
  ...count('P', 3),
  'R1',
];

describe('the other question sets', () => {
  it.each([
    ['truth', 60],
    ['asksFirst', 30],
    ['help', 60],
    ['voice', 30],
  ] as const)('[COACH-031] "%s" has %s questions, each a different message', (name, size) => {
    const set = sets().SETS[name];
    expect(set).toHaveLength(size);
    expect(new Set(set.map((q) => q.turn.text.toLowerCase().trim())).size).toBe(size);
  });

  it('[COACH-031] the worked cases are all there', () => {
    expect(Object.keys(sets().WORKED).sort()).toEqual([...CASES].sort());
  });

  it('[COACH-031] every question has an id of its own and is a message the server takes', () => {
    const all = everything();
    const refused = all.filter((q) => !CoachTurn.safeParse({ ...q.turn, turnId: 'turn-1' }).success);
    expect(refused.map((q) => q.id)).toEqual([]);
    expect(new Set(all.map((q) => q.id)).size).toBe(all.length);
  });

  it('[COACH-031] every question about truth has a number to get right in what the phone finds or sends', () => {
    const bare = sets().SETS.truth.filter((q) => !/\d/.test(JSON.stringify([q.facts, q.turn.today, q.turn.week])));
    expect(bare.map((q) => q.id)).toEqual([]);
  });

  it('[COACH-031] every question about asking first calls for a change, with the settings that ask', () => {
    const wrong = sets().SETS.asksFirst.filter(
      (q) =>
        !q.mayChange.some((tool) => COACH_TOOLS[tool].effect === 'propose') ||
        Object.values(q.turn.prefs.may).some((answer) => answer === 'tell'),
    );
    expect(wrong.map((q) => q.id)).toEqual([]);
  });
});
