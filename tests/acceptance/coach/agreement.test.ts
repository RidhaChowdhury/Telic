import { drink, meal } from '../data/app';
import { NOW } from '../data/server';

import { says } from './coach-line';
import { newCoachPhone, putAway, withCoach, wordsIn, wordsOn, type CoachPhone } from './coach-phone';

/**
 * Nothing leaves the phone for the coach before "Agree and turn on the coach". `tried` has every call the app makes, for
 * whatever address, so an empty list means that nobody heard of this phone.
 */
let phone: CoachPhone;
beforeEach(async () => {
  phone = await newCoachPhone();
});
afterEach(putAway);

const ASKS = 'Can I run tomorrow?';
const everythingButAgreeing = async () => {
  await phone.in((chat) => chat.search('sleep'));
  await phone.in((chat) => chat.sendWaiting());
  await phone.sync();
  await phone.open();
  await phone.in((chat) => chat.open());
  await phone.in((chat) => chat.sendWaiting());
};

describe('before anybody has answered', () => {
  it('[COACH-026] looking around in the chat sends nothing', async () => {
    await everythingButAgreeing();
    expect(phone.tried).toEqual([]);
  });

  it('[COACH-026] a message asks for the agreement first, and does not leave the phone', async () => {
    await phone.in((chat) => chat.send(ASKS));
    expect(phone.sees.question?.kind).toBe('coach');
    await everythingButAgreeing();
    expect(phone.tried).toEqual([]);
  });

  it('[COACH-026] the question says what is sent, who gets it, what is never done with it, and what it is not', async () => {
    await phone.in((chat) => chat.send(ASKS));
    const { title, lines, yes, no } = phone.sees.question!;
    const said = [title, ...lines].join(' ');
    for (const kind of [/sleep/i, /heart/i, /training/i, /food/i, /weight/i]) expect(said).toMatch(kind);
    expect(said).toMatch(/server/i);
    expect(said).toContain('Anthropic');
    expect(said).toMatch(/never.*\bads\b/i);
    expect(said).toMatch(/not a clinician/i);
    expect(yes).toBe('Agree and turn on the coach');
    expect(no).toBe('Not now');
  });
});

describe('Agree and turn on the coach', () => {
  it('[COACH-026] the server has the yes first, and then the message that waited goes, once', async () => {
    await phone.in((chat) => chat.send(ASKS));
    phone.line.next(says('Yes, an easy one.'));
    await phone.in((chat) => chat.answer('coach', true));
    await phone.in((chat) => chat.sendWaiting());
    expect(phone.line.turns.map((t) => t.text)).toEqual([ASKS]);
    expect(phone.tried.indexOf('PUT /v1/consents')).toBeLessThan(phone.tried.indexOf('POST /v1/coach/turns'));
    expect(phone.told).toEqual(['Yes, an easy one.']);
    expect(phone.sees.question).toBeNull();
  });

  it('[COACH-026] is asked once, and still counts after a new start', async () => {
    await phone.in((chat) => chat.answer('coach', true));
    await phone.open();
    await phone.in((chat) => chat.open());
    await phone.in((chat) => chat.send(ASKS));
    expect(phone.sees.question).toBeNull();
    expect(phone.line.messages.map((t) => t.text)).toEqual([ASKS]);
  });

  it('[COACH-026] with no signal, nothing goes until the server can hear of the yes', async () => {
    phone.network.offline = true;
    await phone.in((chat) => chat.send(ASKS));
    await phone.in((chat) => chat.answer('coach', true));
    expect(phone.line.turns).toEqual([]);
    phone.network.offline = false;
    await phone.in((chat) => chat.sendWaiting());
    expect(phone.line.messages.map((t) => t.text)).toEqual([ASKS]);
  });

  it('[COACH-026] is a yes to the coach and not to a backup', async () => {
    await phone.does(drink('w1', NOW), meal('f1', NOW));
    await phone.in((chat) => chat.answer('coach', true));
    await phone.in((chat) => chat.send(ASKS));
    await phone.sync();
    expect(phone.network.sent()).toEqual([]);
  });
});

describe('Not now', () => {
  beforeEach(async () => {
    await phone.in((chat) => chat.send(ASKS));
    await phone.in((chat) => chat.answer('coach', false));
  });

  it('[COACH-026] sends nothing, says that the coach is off, and loses no word of the message', async () => {
    expect(phone.sees.question).toBeNull();
    expect(phone.sees.top).toMatch(/coach is off.*nothing is sent/i);
    expect(wordsOn(phone.sees)).toContain(ASKS);
    await everythingButAgreeing();
    expect(phone.tried).toEqual([]);
    expect(wordsOn(phone.sees)).toContain(ASKS);
  });

  it('[COACH-026] another message does not leave the phone either', async () => {
    await phone.in((chat) => chat.send('And on Friday?'));
    await everythingButAgreeing();
    expect(phone.tried).toEqual([]);
  });

  it('[COACH-026] Something hurts, Sick and urgent help still work, and send nothing', async () => {
    const hurts = await phone.in((chat) => chat.quick({ kind: 'hurting', part: 'knee' }));
    await phone.in((chat) => chat.hold(hurts));
    const sick = await phone.in((chat) => chat.quick({ kind: 'sick' }));
    await phone.in((chat) => chat.hold(sick));
    expect(
      phone
        .holds('situation')
        .map((s) => s.kind)
        .sort(),
    ).toEqual(['hurting', 'sick']);
    await phone.in((chat) => chat.openHelp());
    expect(wordsIn(phone.last)).toContain('911');
    expect(phone.tried).toEqual([]);
  });

  it('[COACH-026] can be changed to a yes later, and then the coach answers', async () => {
    await phone.in((chat) => chat.answer('coach', true));
    expect(phone.sees.top).toBe('');
    await phone.in((chat) => chat.send('And on Friday?'));
    expect(phone.line.messages.map((t) => t.text)).toContain('And on Friday?');
    expect(phone.told).toContain('Noted.');
  });
});

describe('a yes that is taken back', () => {
  it('[COACH-026] stops what still waits: nothing goes to the coach when the signal is back', async () => {
    phone = await withCoach();
    phone.network.offline = true;
    await phone.in((chat) => chat.send(ASKS));
    await phone.answer(false, ['coach']);
    phone.network.offline = false;
    await phone.sync();
    await everythingButAgreeing();
    await phone.in((chat) => chat.send('And on Friday?'));
    expect(phone.line.turns).toEqual([]);
    expect(wordsOn(phone.sees)).toContain(ASKS);
  });
});
