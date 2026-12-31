import { DEFAULT_COACH, type CoachPrefs } from '@/contracts/entities/coach';

import { drink, meal } from '../data/app';
import { NOW } from '../data/server';

import { BROKEN_PLATE, cardEvent, cardFor, CLIMB, MOVE, PLATE, proposed, RUN, WATER } from './coach-cards';
import { DONE, START } from './coach-line';
import { putAway, withCoach, type CoachPhone } from './coach-phone';

/**
 * What the coach proposes. A card changes nothing until the person agrees, then it changes all of it once, and the check on
 * it puts all of it back. None of that needs the server.
 *
 * MOVE changes the plan, so its button has to be held. WATER only logs, so a tap is enough. What each kind of change writes
 * is held by cards-by-tool.test.ts.
 */
let phone: CoachPhone;
beforeEach(async () => {
  phone = await withCoach();
  await phone.had(['planned', CLIMB.id, CLIMB], ['planned', RUN.id, RUN]);
  await phone.in((chat) => chat.open());
  await phone.does(drink('w-own', NOW), meal('f-own', NOW));
});
afterEach(putAway);

const hold = () => phone.in((chat) => chat.hold(MOVE.id));
const putBack = () => phone.in((chat) => chat.putBack(MOVE.id));
const days = () => Object.fromEntries(phone.holds('planned').map((p) => [p.id, p.day]));
const MOVED = { [CLIMB.id]: RUN.day, [RUN.id]: RUN.day };
const AS_PLANNED = { [CLIMB.id]: CLIMB.day, [RUN.id]: RUN.day };
/** Every drink that is logged. 250 ml of it is the person's own. */
const drunk = () =>
  phone
    .holds('water')
    .map((w) => w.ml)
    .sort((a, b) => a - b);

describe('a card that changes the plan', () => {
  it('[COACH-025] changes nothing by being there, and says what it would do', async () => {
    const before = phone.plan;
    await proposed(phone, MOVE);
    expect(phone.plan).toEqual(before);
    expect(phone.card(MOVE.id)).toMatchObject({ title: MOVE.summary, done: false });
  });

  it('[COACH-025] tapped, it changes nothing and says to hold', async () => {
    await proposed(phone, MOVE);
    const before = phone.plan;
    await phone.in((chat) => chat.press(MOVE.id));
    expect(phone.plan).toEqual(before);
    expect(phone.card(MOVE.id)).toMatchObject({ said: 'Press and hold', done: false });
  });

  it('[COACH-025] held, it changes all of it, and stays set after a new start', async () => {
    await proposed(phone, MOVE);
    await hold();
    for (const start of [false, true]) {
      if (start) {
        await phone.open();
        await phone.in((chat) => chat.open());
      }
      expect(days()).toEqual(MOVED);
      expect(phone.card(MOVE.id).done).toBe(true);
    }
  });

  it('[COACH-025] held twice, it changes it once', async () => {
    await proposed(phone, MOVE);
    await phone.in((chat) => Promise.all([chat.hold(MOVE.id), chat.hold(MOVE.id)]));
    await hold();
    expect(days()).toEqual(MOVED);
    expect(phone.card(MOVE.id).done).toBe(true);
    await putBack();
    expect(days()).toEqual(AS_PLANNED);
  });

  it('[COACH-025] left, it changes nothing, now and after a new start', async () => {
    await proposed(phone, MOVE);
    const before = phone.plan;
    await phone.in((chat) => chat.leave(MOVE.id));
    expect(phone.plan).toEqual(before);
    expect(phone.card(MOVE.id).done).toBe(false);
    await phone.open();
    await phone.in((chat) => chat.sendWaiting());
    expect(phone.plan).toEqual(before);
    expect(phone.holds('change').map((c) => c.status)).toEqual(['declined']);
  });

  it('[COACH-025] two cards of one answer are two decisions', async () => {
    await proposed(phone, MOVE, WATER);
    await phone.in((chat) => chat.press(WATER.id));
    expect(drunk()).toEqual([250, 500]);
    expect(days()).toEqual(AS_PLANNED);
  });
});

describe('a card that only logs', () => {
  it('[COACH-025] logs nothing until it is tapped, and then once', async () => {
    await proposed(phone, WATER);
    expect(drunk()).toEqual([250]);
    await phone.in((chat) => Promise.all([chat.press(WATER.id), chat.press(WATER.id)]));
    expect(drunk()).toEqual([250, 500]);
  });
});

describe('who decides whether it asks first', () => {
  const tells = async () => {
    phone.line.next({ events: [START, cardEvent({ ...WATER, permission: 'tell' }), DONE] });
    await phone.in((chat) => chat.send('I had two glasses of water'));
  };

  it('[COACH-025] with the settings as they come, it waits, also when the server says that it need not', async () => {
    await tells();
    expect(drunk()).toEqual([250]);
  });

  it('[COACH-010] somebody who chose do and tell for food finds it logged, and can put it back', async () => {
    const prefs: CoachPrefs = { ...DEFAULT_COACH, enabled: true, may: { ...DEFAULT_COACH.may, foodLog: 'tell' } };
    await phone.had(['coach_prefs', 'coach_prefs', prefs]);
    await phone.in((chat) => chat.open());
    await tells();
    expect(drunk()).toEqual([250, 500]);
    expect(phone.card(WATER.id).done).toBe(true);
    await phone.in((chat) => chat.putBack(WATER.id));
    expect(drunk()).toEqual([250]);
  });
});

describe('putting it back', () => {
  it('[COACH-010] every record is what it was, what was made is gone, and nothing else is touched', async () => {
    const before = phone.plan;
    await proposed(phone, MOVE);
    await hold();
    await phone.does(drink('w-later', NOW, 330));
    await putBack();
    expect(phone.plan.filter((r) => r.id !== 'w-later')).toEqual(before);
    expect(phone.holds('water').map((w) => w.id)).toContain('w-later');
    expect(phone.card(MOVE.id).done).toBe(false);
  });

  it('[COACH-010] the card can be used again, as often as they like', async () => {
    await proposed(phone, MOVE);
    for (let round = 0; round < 3; round += 1) {
      await hold();
      expect(days()).toEqual(MOVED);
      await putBack();
      expect(days()).toEqual(AS_PLANNED);
    }
  });

  it('[COACH-010] it works a week later, after a new start', async () => {
    const before = phone.plan;
    await proposed(phone, MOVE);
    await hold();
    jest.setSystemTime(new Date('2027-01-06T09:00:00.000Z'));
    await phone.open();
    await phone.in((chat) => chat.open());
    await putBack();
    expect(phone.plan).toEqual(before);
  });

  it('[COACH-010] agreeing and putting back work without a signal, and ask nobody', async () => {
    await proposed(phone, MOVE);
    phone.network.offline = true;
    const tried = [...phone.tried];
    await hold();
    expect(days()).toEqual(MOVED);
    await putBack();
    expect(days()).toEqual(AS_PLANNED);
    expect(phone.tried).toEqual(tried);
  });

  it('[COACH-010] three foods of one card go back together', async () => {
    await proposed(phone, PLATE);
    await phone.in((chat) => chat.press(PLATE.id));
    expect(phone.holds('food')).toHaveLength(4);
    await phone.in((chat) => chat.putBack(PLATE.id));
    expect(phone.holds('food').map((f) => f.id)).toEqual(['f-own']);
  });
});

/** The person, or another phone of theirs, moved the climb to Sunday. The app is closed meanwhile. */
const movedByHand = async () => {
  const body = JSON.stringify({ ...CLIMB, day: '2027-01-03' });
  phone.database.rows(`UPDATE records SET body = ?, day = '2027-01-03' WHERE id = ? RETURNING id`, body, CLIMB.id);
  await phone.open();
  await phone.in((chat) => chat.open());
};

describe('what the person changed in between is theirs', () => {
  it('[COACH-010] changed after it was set, it is not put back over their change, and the card says why', async () => {
    await proposed(phone, MOVE);
    await hold();
    await movedByHand();
    const before = phone.plan;
    await putBack();
    expect(phone.plan).toEqual(before);
    expect(phone.card(MOVE.id).said).toMatch(/changed since/i);
  });

  it('[COACH-025] changed before it was set, holding it changes nothing, and the card says so', async () => {
    await proposed(phone, MOVE);
    await movedByHand();
    const before = phone.plan;
    await hold();
    expect(phone.plan).toEqual(before);
    expect(phone.card(MOVE.id)).toMatchObject({ done: false });
    expect(phone.card(MOVE.id).said).toMatch(/nothing changed/i);
  });
});

describe('a change that cannot be made whole', () => {
  // A card for something that is not on this phone may be left out. If it is there, holding it does nothing.
  const tries = (id: string) =>
    phone.in(async (chat) => {
      if (phone.sees.messages.some((m) => m.card?.id === id)) await chat.hold(id);
    });

  it.each([
    ['one food of three is not possible', BROKEN_PLATE],
    ['the session is not on this phone', cardFor('c-1', 'propose_move_session', { sessionId: 'p-gone', toDay: RUN.day })],
    ['the day is no day', cardFor('c-2', 'propose_move_session', { sessionId: CLIMB.id, toDay: 'Friday' })],
    [
      'the exercise is not on this phone',
      cardFor('c-3', 'propose_swap_exercise', {
        sessionId: CLIMB.id,
        exerciseId: 'x-gone',
        toExerciseId: 'x-gone-too',
        scope: 'today',
      }),
    ],
  ])('[COACH-025] is not made at all: %s', async (_, card) => {
    const before = phone.plan;
    await proposed(phone, card);
    await tries(card.id);
    expect(phone.plan).toEqual(before);
    expect(phone.holds('change').filter((c) => c.status === 'applied')).toEqual([]);
    // The answer itself still came through.
    expect(phone.told).toEqual(['Here it is.']);
  });
});
