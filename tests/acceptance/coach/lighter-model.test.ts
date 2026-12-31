import { setClock } from '../data/app';

import { agreesTo, cardEvent, CLIMB, MOVE } from './coach-cards';
import { says, words, type Answer } from './coach-line';
import { putAway, withCoach, type CoachPhone } from './coach-phone';
import { knows } from './coach-somebody';

/**
 * Past the monthly share a lighter model answers. The server decides that, and says so in `tier`. The phone marks each of
 * those answers, and says it once a month in the chat, by the clock of the phone.
 */
let phone: CoachPhone;
beforeEach(async () => {
  phone = await withCoach();
});
afterEach(putAway);

const lighter = (text: string, ...between: Answer['events']): Answer => ({
  events: [
    { type: 'start', turnId: 'set-by-the-line', tier: 'lighter' },
    ...words(text),
    ...between,
    { type: 'done', tier: 'lighter', stop: 'end', left: null },
  ],
});
const asked = async (answer: Answer) => {
  phone.line.next(answer);
  await phone.in((chat) => chat.send('And now?'));
};
const reopened = async () => {
  await phone.open();
  await phone.in((chat) => chat.open());
};
/** What stands above each answer, in order. */
const marks = () => phone.sees.messages.filter((m) => m.from === 'coach' && m.text).map((m) => m.above);
/** The notes about it, which are no answers. */
const notes = () => phone.sees.messages.filter((m) => m.from === 'system' && /lighter/i.test(m.text));

describe('an answer of the lighter model', () => {
  it('[COACH-023] is marked, each one of them, and one of the full model is not', async () => {
    await asked(says('Climb as planned.'));
    await asked(lighter('Take it easy.'));
    await asked(lighter('Sleep first.'));
    expect(marks()).toEqual(['', 'Lighter model', 'Lighter model']);
  });

  it('[COACH-023] keeps its mark after a new start', async () => {
    await asked(lighter('Take it easy.'));
    await reopened();
    expect(marks()).toEqual(['Lighter model']);
  });

  it('[COACH-023] brings one note into the chat, and no second one that month', async () => {
    await asked(says('Climb as planned.'));
    expect(notes()).toEqual([]);
    await asked(lighter('Take it easy.'));
    expect(notes()).toHaveLength(1);
    await asked(lighter('Sleep first.'));
    setClock('2026-12-31T23:50:00.000Z');
    await reopened();
    await asked(lighter('Rest today.'));
    expect(notes()).toHaveLength(1);
  });

  it('[COACH-023] says it again in the next month, once', async () => {
    await asked(lighter('Take it easy.'));
    setClock('2027-01-01T00:10:00.000Z');
    await reopened();
    await asked(lighter('Sleep first.'));
    await asked(lighter('Rest today.'));
    expect(notes()).toHaveLength(2);
  });

  it('[COACH-023] has no price beside it, and shames nobody', async () => {
    await asked(lighter('Take it easy.'));
    expect(notes()[0]!.text).not.toMatch(/[$€£]|\bpro\b|upgrade|too much|too many/i);
    expect(phone.pays.sheets).toEqual([]);
  });

  it('[COACH-023] changes nothing else: its cards work as any other', async () => {
    await knows(phone, ['planned', CLIMB.id, CLIMB]);
    await asked(lighter('Here it is.', cardEvent(MOVE)));
    expect(phone.holds('planned')).toEqual([CLIMB]);
    await agreesTo(phone, MOVE);
    expect(phone.holds('planned').map((p) => p.day)).toEqual(['2027-01-01']);
  });
});
