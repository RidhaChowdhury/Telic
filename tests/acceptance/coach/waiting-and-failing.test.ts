import { drink, meal, setClock } from '../data/app';
import { NOW } from '../data/server';

import { cardEvent, CLIMB, proposes, RUN, SWAP_DAYS } from './coach-cards';
import { DONE, says, START, words, type Answer } from './coach-line';
import { later, putAway, until, withCoach, wordsOn, type CoachPhone } from './coach-phone';

/** No signal, a coach that is down, and an answer that stops half way. Nothing is lost, and nothing is asked or said twice. */
let phone: CoachPhone;
beforeEach(async () => {
  phone = await withCoach();
});
afterEach(putAway);

const ASKS = 'swap bench for something easier on the shoulder';
const THEN = 'and how did I sleep?';
const send = (text: string) => phone.in((chat) => chat.send(text));
const signalIsBack = () => {
  phone.network.offline = false;
  return phone.in((chat) => chat.sendWaiting());
};
const arrived = () => phone.line.messages.map((t) => t.text);

describe('without a signal', () => {
  beforeEach(async () => {
    phone.network.offline = true;
    await send(ASKS);
  });

  it('[COACH-020] the message waits, and says so', () => {
    expect(phone.sees.top).toBe('Offline. Messages send when you are back.');
    expect(phone.message(ASKS).under).toBe('Waiting to send');
    expect(phone.sees.field).toBe('');
    expect(phone.sees.button).not.toBe('Stop');
  });

  it('[COACH-020] it goes once when the signal is back, and is answered', async () => {
    phone.line.next(says('A landmine press.'));
    await signalIsBack();
    await signalIsBack();
    expect(phone.line.turns.map((t) => t.text)).toEqual([ASKS]);
    expect(phone.message(ASKS).under).toBe('');
    expect(phone.told).toEqual(['A landmine press.']);
    expect(phone.sees.top).toBe('');
  });

  it('[COACH-020] it goes once, also when the signal and the person come back in the same moment', async () => {
    phone.network.offline = false;
    await phone.in((chat) => Promise.all([chat.sendWaiting(), chat.sendWaiting(), chat.open()]));
    expect(phone.line.turns.map((t) => t.text)).toEqual([ASKS]);
    expect(phone.told).toEqual(['Noted.']);
  });

  it('[COACH-020] it still waits after a new start, and then goes once', async () => {
    await phone.open();
    await phone.in((chat) => chat.open());
    expect(phone.message(ASKS).under).toBe('Waiting to send');
    await signalIsBack();
    expect(phone.line.turns.map((t) => t.text)).toEqual([ASKS]);
  });

  it('[COACH-020] two that wait go one after the other, in the order they were written', async () => {
    await send(THEN);
    phone.line.next(says('A landmine press.'), says('7 hours 10.'));
    await signalIsBack();
    expect(phone.line.turns.map((t) => t.text)).toEqual([ASKS, THEN]);
    expect(phone.line.mostAtOnce).toBe(1);
    expect(phone.sees.messages.filter((m) => m.text).map((m) => m.text)).toEqual(
      expect.arrayContaining([ASKS, THEN, 'A landmine press.', '7 hours 10.']),
    );
  });

  it('[COACH-020] of a dozen that wait, none is lost and none goes twice', async () => {
    const many = Array.from({ length: 12 }, (_, i) => `question ${i + 1}, then`);
    for (const text of many) {
      await send(text);
      expect(wordsOn(phone.sees)).toContain(text);
    }
    await signalIsBack();
    const went = phone.line.turns.map((t) => t.text);
    expect(new Set(went).size).toBe(went.length);
    // Ten may wait (docs/specs/coach.md, 11). What there is no place for stays in the field, never sent and never gone.
    const left = many.filter((text) => !went.includes(text));
    for (const text of left) expect(wordsOn(phone.sees)).toContain(text);
    expect(went.length).toBeGreaterThanOrEqual(10);
  });

  it('[COACH-020] one that is deleted while it waits is gone, and never goes', async () => {
    await send(THEN);
    await phone.in((chat) => chat.remove(phone.message(ASKS).id));
    await phone.open();
    await signalIsBack();
    expect(wordsOn(phone.sees)).not.toContain(ASKS);
    expect(arrived()).toEqual([THEN]);
  });

  it('[COACH-020] one that waited for more than a day is not sent by itself. It asks first', async () => {
    setClock('2026-12-31T18:05:00.000Z');
    await signalIsBack();
    expect(phone.line.turns).toEqual([]);
    const old = phone.message(ASKS);
    expect(old.under).toMatch(/still want an answer/i);
    expect(old.buttons).toEqual(['Send', 'Delete']);
    await phone.in((chat) => chat.tryAgain(old.id));
    expect(arrived()).toEqual([ASKS]);
    // It is about the day it is sent on, not the day it was written.
    expect(phone.line.turns[0]!.now.day).toBe('2026-12-31');
  });

  it('[COACH-020] one that waited for 23 hours just goes', async () => {
    setClock('2026-12-31T17:00:00.000Z');
    await signalIsBack();
    expect(arrived()).toEqual([ASKS]);
  });
});

describe('the answer is lost on its way back', () => {
  it('[COACH-020] the coach is not asked a second thing, and the chat has one message and one answer', async () => {
    phone.line.next({ nothing: 'arrives back' });
    await send(ASKS);
    expect(phone.mine.map((m) => m.text)).toEqual([ASKS]);
    await signalIsBack();
    expect(phone.line.turns).toHaveLength(2);
    expect(new Set(phone.line.turns.map((t) => t.turnId)).size).toBe(1);
    expect(phone.mine.map((m) => m.text)).toEqual([ASKS]);
    expect(phone.told).toEqual(['Noted.']);
  });
});

describe('the coach is down', () => {
  it.each([
    ['it says so', { refuses: 'upstream' }],
    ['it rests for today', { refuses: 'resting' }],
    ['what comes back is no answer at all', { nothing: 'readable' }],
    [
      'it breaks off before the first word',
      { events: [START, { type: 'error', error: 'upstream', message: 'For the log', again: true }] },
    ],
  ] as const)('[COACH-020] %s: the text stays with Try again, also after a new start', async (_, step) => {
    phone.line.next(step);
    await send(ASKS);
    expect(phone.message(ASKS).buttons).toContain('Try again');
    expect(phone.told).toEqual([]);
    expect(phone.sees.button).not.toBe('Stop');

    await phone.open();
    await phone.in((chat) => chat.open());
    expect(phone.message(ASKS).buttons).toContain('Try again');
  });

  it('[COACH-020] Try again sends the same message once more, and then there is one of it and one answer', async () => {
    phone.line.next({ refuses: 'upstream' }, { refuses: 'upstream' }, says('A landmine press.'));
    await send(ASKS);
    await phone.in((chat) => chat.tryAgain(phone.message(ASKS).id));
    expect(phone.message(ASKS).buttons).toContain('Try again');
    await phone.in((chat) => chat.tryAgain(phone.message(ASKS).id));
    expect(new Set(phone.line.turns.map((t) => t.turnId)).size).toBe(1);
    expect(phone.message(ASKS).buttons).toEqual([]);
    expect(phone.told).toEqual(['A landmine press.']);
  });

  it('[COACH-020] a second tap on Try again asks once', async () => {
    phone.line.next({ refuses: 'upstream' });
    await send(ASKS);
    const { id } = phone.message(ASKS);
    await phone.in((chat) => Promise.all([chat.tryAgain(id), chat.tryAgain(id)]));
    expect(phone.line.turns).toHaveLength(2);
    expect(phone.told).toEqual(['Noted.']);
  });

  it.each(['plan_required', 'cap_reached', 'too_young', 'rate_limited'] as const)(
    '[COACH-020] refused with %s, no word of the message is lost',
    async (refuses) => {
      phone.line.next({ refuses });
      await send(ASKS);
      expect(wordsOn(phone.sees)).toContain(ASKS);
      await phone.open();
      await phone.in((chat) => chat.open());
      expect(wordsOn(phone.sees)).toContain(ASKS);
    },
  );
});

describe('an answer that stops half way', () => {
  const half = (breaks: Answer['breaks']): Answer => ({
    events: [START, ...words('Take the climb ', 'to Friday')],
    breaks,
  });
  const BREAKS = [
    ['the connection is lost', 'drops'],
    ['the line just ends', 'ends'],
    ['the connection is lost in the middle of a card', 'halfway'],
  ] as const;

  it.each(BREAKS)('[COACH-020] %s: the words that came stay and are marked, also after a new start', async (_, breaks) => {
    phone.line.next(half(breaks));
    await send(ASKS);
    for (const start of ['', 'again']) {
      if (start) {
        await phone.open();
        await phone.in((chat) => chat.open());
      }
      expect(phone.told).toEqual(['Take the climb to Friday']);
      expect(phone.message('Take the climb to Friday').under).toMatch(/stopped/i);
      expect(phone.sees.button).not.toBe('Stop');
      expect(phone.sees.messages.every((m) => m.card === null)).toBe(true);
    }
  });

  it('[COACH-020] an error in the middle keeps the words that came before it', async () => {
    phone.line.next({
      events: [START, ...words('Take the climb '), { type: 'error', error: 'upstream', message: 'For the log', again: true }],
    });
    await send(ASKS);
    expect(phone.told.map((said) => said.trim())).toEqual(['Take the climb']);
    expect(wordsOn(phone.sees)).toContain('Try again');
  });

  it('[COACH-020] sent again, it is one message and one answer, whole', async () => {
    phone.line.next({ ...says('Take the climb ', 'to Friday, ', 'and run on Thursday.'), breaksAfter: 2 });
    await send(ASKS);
    expect(phone.told.map((said) => said.trim())).toEqual(['Take the climb']);
    await phone.in((chat) => chat.tryAgain(phone.message(ASKS).id));
    expect(phone.mine.map((m) => m.text)).toEqual([ASKS]);
    expect(phone.told).toEqual(['Take the climb to Friday, and run on Thursday.']);
    expect(phone.line.messages).toHaveLength(1);
  });

  it('[COACH-020] what was proposed before it stopped has changed nothing', async () => {
    phone = await phone.had(['planned', CLIMB.id, CLIMB], ['planned', RUN.id, RUN]);
    await phone.in((chat) => chat.open());
    const before = phone.plan;
    phone.line.next({ events: [START, ...words('Here it is.'), cardEvent(SWAP_DAYS)], breaks: 'drops' });
    await send(ASKS);
    expect(phone.plan).toEqual(before);
  });

  it('[COACH-020] closed in the middle, the app opens with the message and without an answer that never ends', async () => {
    phone.line.next({ events: [START, ...words('Take the climb '), DONE], holds: { after: 2, until: later().promise } });
    void phone.chat.send(ASKS);
    await until('the first words are there', () => phone.told.length > 0);
    await phone.does();
    await phone.open();
    await phone.in((chat) => chat.open());
    expect(phone.mine.map((m) => m.text)).toEqual([ASKS]);
    expect(phone.sees.button).not.toBe('Stop');
  });
});

describe('an answer as it comes', () => {
  it('[COACH-020] shows its first words before the last ones are there, with Stop in place of Send', async () => {
    const rest = later();
    phone.line.next({ ...says('Take the climb ', 'to Friday.'), holds: { after: 2, until: rest.promise } });
    const answered = send(ASKS);
    await until('the first words are there', () => phone.told.length > 0);
    expect(phone.told.map((said) => said.trim())).toEqual(['Take the climb']);
    expect(phone.sees.button).toBe('Stop');
    rest.now();
    await answered;
    expect(phone.told).toEqual(['Take the climb to Friday.']);
    expect(phone.sees.button).not.toBe('Stop');
    expect(phone.message('Take the climb to Friday.').under).not.toMatch(/stopped/i);
  });

  it('[COACH-020] Stop ends it where it is: the words stay, are marked, and nothing comes after them', async () => {
    const before = phone.plan;
    const rest = later();
    phone.line.next({ ...proposes(SWAP_DAYS), holds: { after: 2, until: rest.promise } });
    const answered = send(ASKS);
    await until('the first words are there', () => phone.told.length > 0);
    await phone.in((chat) => chat.stop());
    rest.now();
    await answered;
    expect(phone.line.hungUp).toBe(1);
    expect(phone.told).toEqual(['Here it is.']);
    expect(phone.message('Here it is.').under).toMatch(/stopped/i);
    expect(phone.sees.messages.every((m) => m.card === null)).toBe(true);
    expect(phone.plan).toEqual(before);
  });

  it('[COACH-020] every letter arrives, however the answer is cut into pieces', async () => {
    const said = 'Très bien 🧗‍♀️. 7 °C, „ruhig“ 早い.';
    phone.line.next({ ...says(said), bytes: 3 });
    await send(ASKS);
    expect(phone.told).toEqual([said]);
  });

  it('[COACH-020] something a newer server sends does not break it', async () => {
    phone.line.next({ ...says('Take the climb ', 'to Friday.'), noise: 'event: mood\ndata: {"type":"mood","is":"good"}\n\n' });
    await send(ASKS);
    expect(phone.told).toEqual(['Take the climb to Friday.']);
  });
});

describe('when the coach looks something up', () => {
  const LOOKS: Answer = {
    events: [
      START,
      { type: 'tool', callId: 'call-1', tool: 'get_food_log', label: 'Checking your food', status: 'running' },
      { type: 'need', calls: [{ callId: 'call-1', tool: 'get_food_log', input: { day: '2026-12-30' } }] },
    ],
  };

  it('[COACH-020] the phone finds it in its own log, and the answer goes on', async () => {
    await phone.does(meal('f1', NOW, 318), meal('f2', NOW, 229), meal('f3', '2026-12-29T18:00:00.000Z', 971));
    phone.line.next(LOOKS, says('547 so far.'));
    await send('How much did I eat today?');
    expect(phone.line.found).toHaveLength(1);
    const [result] = phone.line.found[0]!;
    expect(result).toMatchObject({ callId: 'call-1', ok: true });
    expect(result!.content.replace(/,/g, '')).toMatch(/(^|\D)547(\D|$)/);
    expect(result!.content).not.toContain('971');
    expect(phone.told).toEqual(['547 so far.']);
    expect(phone.line.messages).toHaveLength(1);
  });

  it('[COACH-020] a lookup it does not know is answered too, so the coach is not left waiting', async () => {
    phone.line.next(
      { events: [START, { type: 'need', calls: [{ callId: 'call-1', tool: 'propose_water', input: { ml: 'a lot' } }] }] },
      says('Then I can’t say.'),
    );
    await phone.does(drink('w1', NOW));
    await send('How much did I drink?');
    expect(phone.line.found.map((r) => r.map((x) => [x.callId, x.ok]))).toEqual([[['call-1', false]]]);
    expect(phone.holds('water')).toHaveLength(1);
    expect(phone.told).toEqual(['Then I can’t say.']);
  });
});

describe('what is typed', () => {
  it.each(['', '   ', '\n\n'])('[COACH-020] nothing but space is no message: %j', async (text) => {
    await send(text);
    expect(phone.line.turns).toEqual([]);
    expect(phone.sees.messages.filter((m) => m.from === 'you')).toEqual([]);
  });

  it('[COACH-020] 4,000 letters go whole, and of more than that none is lost', async () => {
    const most = 'ab c'.repeat(999) + 'done';
    expect(most).toHaveLength(4000);
    await send(most);
    expect(arrived()).toEqual([most]);
    const tooLong = `${most} and one more`;
    await send(tooLong);
    expect([phone.sees.field, ...phone.mine.map((m) => m.text)].some((t) => t === tooLong)).toBe(true);
  });
});
