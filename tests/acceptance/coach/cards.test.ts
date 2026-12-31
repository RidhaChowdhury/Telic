import { DEFAULT_COACH, type CoachPrefs } from '@/contracts/entities/coach';

import { drink, meal } from '../data/app';
import { NOW } from '../data/server';

import { cardEvent, CLIMB, PLATE, proposed, RUN, SWAP_DAYS, WATER } from './coach-cards';
import { DONE, START } from './coach-line';
import { putAway, withCoach, type CoachPhone } from './coach-phone';

/**
 * What the coach proposes. A card changes nothing until the person agrees, then it changes all of it once, and the check on
 * it puts all of it back. None of that needs the server.
 *
 * SWAP_DAYS changes two sessions of the plan and makes a reminder, so its button has to be held. WATER only logs, so a tap
 * is enough.
 */
let phone: CoachPhone;
beforeEach(async () => {
  phone = await withCoach();
  await phone.had(['planned', CLIMB.id, CLIMB], ['planned', RUN.id, RUN]);
  await phone.in((chat) => chat.open());
  await phone.does(drink('w-own', NOW), meal('f-own', NOW));
});
afterEach(putAway);

const hold = () => phone.in((chat) => chat.hold(SWAP_DAYS.id));
const putBack = () => phone.in((chat) => chat.putBack(SWAP_DAYS.id));
const days = () => Object.fromEntries(phone.holds('planned').map((p) => [p.id, p.day]));
const SWAPPED = { [CLIMB.id]: RUN.day, [RUN.id]: CLIMB.day };
const AS_PLANNED = { [CLIMB.id]: CLIMB.day, [RUN.id]: RUN.day };

describe('a card that changes the plan', () => {
  it('[COACH-025] changes nothing by being there, and says what it would do', async () => {
    const before = phone.plan;
    await proposed(phone, SWAP_DAYS);
    expect(phone.plan).toEqual(before);
    expect(phone.card(SWAP_DAYS.id)).toMatchObject({ title: SWAP_DAYS.summary, done: false });
  });

  it('[COACH-025] tapped, it changes nothing and says to hold', async () => {
    await proposed(phone, SWAP_DAYS);
    const before = phone.plan;
    await phone.in((chat) => chat.press(SWAP_DAYS.id));
    expect(phone.plan).toEqual(before);
    expect(phone.card(SWAP_DAYS.id)).toMatchObject({ said: 'Press and hold', done: false });
  });

  it('[COACH-025] held, it changes all of it, and stays set after a new start', async () => {
    await proposed(phone, SWAP_DAYS);
    await hold();
    for (const start of [false, true]) {
      if (start) {
        await phone.open();
        await phone.in((chat) => chat.open());
      }
      expect(days()).toEqual(SWAPPED);
      expect(phone.holds('reminder').map((r) => r.text)).toEqual(['Stretch']);
      expect(phone.card(SWAP_DAYS.id).done).toBe(true);
    }
  });

  it('[COACH-025] held twice, it changes it once', async () => {
    await proposed(phone, SWAP_DAYS);
    await phone.in((chat) => Promise.all([chat.hold(SWAP_DAYS.id), chat.hold(SWAP_DAYS.id)]));
    await hold();
    expect(days()).toEqual(SWAPPED);
    expect(phone.card(SWAP_DAYS.id).done).toBe(true);
    await putBack();
    expect(days()).toEqual(AS_PLANNED);
  });

  it('[COACH-025] left, it changes nothing, now and after a new start', async () => {
    await proposed(phone, SWAP_DAYS);
    const before = phone.plan;
    await phone.in((chat) => chat.leave(SWAP_DAYS.id));
    expect(phone.plan).toEqual(before);
    expect(phone.card(SWAP_DAYS.id).done).toBe(false);
    await phone.open();
    await phone.in((chat) => chat.sendWaiting());
    expect(phone.plan).toEqual(before);
    expect(phone.holds('change').map((c) => c.status)).toEqual(['declined']);
  });

  it('[COACH-025] two cards of one answer are two decisions', async () => {
    await proposed(phone, SWAP_DAYS, WATER);
    await phone.in((chat) => chat.press(WATER.id));
    expect(phone.holds('water').map((w) => w.id)).toEqual(['w-coach', 'w-own']);
    expect(days()).toEqual(AS_PLANNED);
  });
});

describe('a card that only logs', () => {
  it('[COACH-025] logs nothing until it is tapped, and then once', async () => {
    await proposed(phone, WATER);
    expect(phone.holds('water').map((w) => w.id)).toEqual(['w-own']);
    await phone.in((chat) => Promise.all([chat.press(WATER.id), chat.press(WATER.id)]));
    expect(phone.holds('water').map((w) => [w.id, w.ml])).toEqual([
      ['w-coach', 500],
      ['w-own', 250],
    ]);
  });
});

describe('who decides whether it asks first', () => {
  const tells = async () => {
    phone.line.next({ events: [START, cardEvent({ ...WATER, permission: 'tell' }), DONE] });
    await phone.in((chat) => chat.send('I had two glasses of water'));
  };

  it('[COACH-025] with the settings as they come, it waits, also when the server says that it need not', async () => {
    await tells();
    expect(phone.holds('water').map((w) => w.id)).toEqual(['w-own']);
  });

  it('[COACH-010] somebody who chose do and tell for food finds it logged, and can put it back', async () => {
    const prefs: CoachPrefs = { ...DEFAULT_COACH, enabled: true, may: { ...DEFAULT_COACH.may, foodLog: 'tell' } };
    phone.database.rows(`DELETE FROM records WHERE kind = 'coach_prefs' RETURNING id`);
    await phone.had(['coach_prefs', 'coach_prefs', prefs]);
    await phone.in((chat) => chat.open());
    await tells();
    expect(phone.holds('water').map((w) => w.id)).toEqual(['w-coach', 'w-own']);
    expect(phone.card(WATER.id).done).toBe(true);
    await phone.in((chat) => chat.putBack(WATER.id));
    expect(phone.holds('water').map((w) => w.id)).toEqual(['w-own']);
  });
});

describe('putting it back', () => {
  it('[COACH-010] every record is what it was, what was made is gone, and nothing else is touched', async () => {
    const before = phone.plan;
    await proposed(phone, SWAP_DAYS);
    await hold();
    await phone.does(drink('w-later', NOW, 330));
    await putBack();
    expect(phone.plan.filter((r) => r.id !== 'w-later')).toEqual(before);
    expect(phone.holds('water').map((w) => w.id)).toContain('w-later');
    expect(phone.card(SWAP_DAYS.id).done).toBe(false);
  });

  it('[COACH-010] the card can be used again, as often as they like', async () => {
    await proposed(phone, SWAP_DAYS);
    for (let round = 0; round < 3; round += 1) {
      await hold();
      expect(days()).toEqual(SWAPPED);
      await putBack();
      expect(days()).toEqual(AS_PLANNED);
      expect(phone.holds('reminder')).toEqual([]);
    }
  });

  it('[COACH-010] it works a week later, after a new start', async () => {
    const before = phone.plan;
    await proposed(phone, SWAP_DAYS);
    await hold();
    jest.setSystemTime(new Date('2027-01-06T09:00:00.000Z'));
    await phone.open();
    await phone.in((chat) => chat.open());
    await putBack();
    expect(phone.plan).toEqual(before);
  });

  it('[COACH-010] agreeing and putting back work without a signal, and ask nobody', async () => {
    await proposed(phone, SWAP_DAYS);
    phone.network.offline = true;
    const tried = [...phone.tried];
    await hold();
    expect(days()).toEqual(SWAPPED);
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
    await proposed(phone, SWAP_DAYS);
    await hold();
    await movedByHand();
    const before = phone.plan;
    await putBack();
    expect(phone.plan).toEqual(before);
    expect(phone.card(SWAP_DAYS.id).said).toMatch(/changed since/i);
  });

  it('[COACH-025] changed before it was set, holding it changes nothing, and the card says so', async () => {
    await proposed(phone, SWAP_DAYS);
    await movedByHand();
    const before = phone.plan;
    await hold();
    expect(phone.plan).toEqual(before);
    expect(phone.card(SWAP_DAYS.id)).toMatchObject({ done: false });
    expect(phone.card(SWAP_DAYS.id).said).toMatch(/nothing changed/i);
  });
});

describe('a change that cannot be made whole', () => {
  it('[COACH-025] is not made at all: one record of three is not valid', async () => {
    const [climb, run, stretch] = SWAP_DAYS.after;
    const broken = { ...stretch!, body: { ...(stretch!.body as object), time: 'after dinner' } };
    await proposed(phone, { ...SWAP_DAYS, after: [climb!, run!, broken] });
    const before = phone.plan;
    await hold();
    expect(phone.plan).toEqual(before);
    expect(phone.holds('change').filter((c) => c.status === 'applied')).toEqual([]);
  });
});
