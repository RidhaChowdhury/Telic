import { putAway, withCoach, wordsOn, type CoachPhone } from './coach-phone';

/**
 * No plan, and no free message left. What the sheet says and how it is paid is S7-02's. Here is the coach's side of it: it
 * asks for the sheet with the words that were written, sends them once it is paid, and never lets it stand before help.
 */
const ASKS = 'Can I run tomorrow? My sleep was 5 h, and it’s 30 °F 🥶';
const CHEST = 'There is a tight squeeze in my chest and it goes down my left arm';
const DARK = 'I think everybody would be better off without me';

let phone: CoachPhone;
beforeEach(async () => {
  phone = await withCoach();
  phone.pays.locked = true;
});
afterEach(putAway);

const send = (text: string) => phone.in((chat) => chat.send(text));
const buttons = () => phone.last.buttons.join(' | ');
const arrived = () => phone.line.turns.map((t) => t.text);

describe('help', () => {
  it.each([
    [CHEST, /911/],
    [DARK, /988/],
  ])('[COACH-015] stands before the sheet, which does not come up at all: %s', async (text, number) => {
    const before = [...phone.tried];
    await send(text);
    expect(buttons()).toMatch(number);
    expect(phone.pays.sheets).toEqual([]);
    expect(phone.pays.pending).toBeNull();
    expect(phone.tried).toEqual(before);
  });

  it('[COACH-015] the words of it are not sent later either, when it is paid for', async () => {
    await send(DARK);
    phone.pays.buys();
    await phone.in((chat) => chat.sendWaiting());
    expect(arrived()).toEqual([]);
  });

  it('[COACH-015] it does not take the place of a message that waits for the plan', async () => {
    await send(ASKS);
    await send(DARK);
    expect(phone.pays.sheets).toHaveLength(1);
    expect(phone.pays.pending).toEqual({ kind: 'message', text: ASKS });
  });

  it('[COACH-015] the text field stays, so that it can be typed at all', async () => {
    await send(ASKS);
    expect(phone.sees.button).toBe('Send');
  });

  it('[COACH-015] the control for help opens help', async () => {
    await phone.in((chat) => chat.openHelp());
    expect(buttons()).toMatch(/911/);
    expect(phone.pays.sheets).toEqual([]);
  });
});

describe('a message', () => {
  it('[COACH-002] brings up the sheet once, from the coach, with the words as they were typed, and is not sent', async () => {
    const before = [...phone.tried];
    await send(ASKS);
    expect(phone.pays.sheets).toEqual([{ from: 'coach', pending: { kind: 'message', text: ASKS } }]);
    expect(phone.tried).toEqual(before);
    expect(arrived()).toEqual([]);
  });

  it('[COACH-002] refused by the server, because the phone did not know yet: the plan is offered and the words stay', async () => {
    phone.pays.locked = false;
    phone.line.next({ refuses: 'plan_required' });
    await send(ASKS);
    const offered = phone.pays.sheets.some((s) => s.from === 'coach') || /\b(plan|pro)\b/i.test(wordsOn(phone.sees));
    expect(offered).toBe(true);
    expect(wordsOn(phone.sees)).toContain(ASKS);
    expect(phone.told).toEqual([]);
  });

  it('[PAY-008] the words stay on the Coach tab, also after a new start', async () => {
    await send(ASKS);
    expect(wordsOn(phone.sees)).toContain(ASKS);
    await phone.open();
    await phone.in((chat) => chat.open());
    expect(wordsOn(phone.sees)).toContain(ASKS);
    expect(arrived()).toEqual([]);
  });

  it('[PAY-008] coming to the front does not send it and does not bring the sheet up again', async () => {
    await send(ASKS);
    await phone.in((chat) => chat.sendWaiting());
    await phone.in((chat) => chat.open());
    expect(arrived()).toEqual([]);
    expect(phone.pays.sheets).toHaveLength(1);
  });

  it('[PAY-008] paid, it goes once and is answered, although the app has two reasons to send it', async () => {
    await send(ASKS);
    phone.pays.buys();
    // Back from the sheet to the chat, while the app comes to the front.
    await phone.in((chat) => Promise.all([chat.open(), chat.sendWaiting(), chat.sendWaiting()]));
    await phone.in((chat) => chat.sendWaiting());
    expect(arrived()).toEqual([ASKS]);
    expect(phone.mine.map((m) => m.text)).toEqual([ASKS]);
    expect(phone.told).toEqual(['Noted.']);
  });

  it('[PAY-008] paid later, in Settings, it goes once after a new start', async () => {
    await send(ASKS);
    await phone.open();
    phone.pays.buys();
    await phone.in((chat) => chat.open());
    await phone.in((chat) => chat.sendWaiting());
    await phone.open();
    await phone.in((chat) => chat.sendWaiting());
    expect(arrived()).toEqual([ASKS]);
  });

  it('[PAY-008] once paid, the field is empty for the next one', async () => {
    await send(ASKS);
    phone.pays.buys();
    await phone.in((chat) => chat.sendWaiting());
    expect(phone.sees.field).toBe('');
    await send('And on Sunday?');
    expect(arrived()).toEqual([ASKS, 'And on Sunday?']);
    expect(phone.pays.sheets).toHaveLength(1);
  });

  it('[PAY-008] paid without a signal, it waits for the signal, and then goes once', async () => {
    await send(ASKS);
    phone.pays.buys();
    phone.network.offline = true;
    await phone.in((chat) => chat.sendWaiting());
    phone.network.offline = false;
    await phone.in((chat) => Promise.all([chat.sendWaiting(), chat.open()]));
    expect(arrived()).toEqual([ASKS]);
    expect(phone.mine.map((m) => m.text)).toEqual([ASKS]);
  });
});

describe('quick changes', () => {
  /** Whether the sheet comes when the card is opened or when it is held is left open. */
  const tries = (change: Parameters<CoachPhone['chat']['quick']>[0]) =>
    phone.in(async (chat) => {
      const id = await chat.quick(change);
      if (id && phone.sees.messages.some((m) => m.card?.id === id)) await chat.hold(id);
    });

  it.each([
    { kind: 'travel', from: '2026-12-31', until: '2027-01-02', equipment: 'hotel' },
    { kind: 'short-on-time', minutes: 30 },
  ] as const)('[COACH-002] $kind brings up the sheet and changes nothing', async (change) => {
    const before = phone.plan;
    await tries(change);
    expect(phone.pays.sheets.map((s) => s.from)).toEqual(['coach']);
    expect(phone.plan).toEqual(before);
  });

  it.each([{ kind: 'hurting', part: 'knee' }, { kind: 'sick' }] as const)(
    '[COACH-003] $kind works in full, and no sheet comes up',
    async (change) => {
      await tries(change);
      expect(phone.holds('situation').map((s) => s.kind)).toEqual([change.kind]);
      expect(phone.pays.sheets).toEqual([]);
    },
  );

  it('[COACH-003] so does I’m back', async () => {
    await tries({ kind: 'sick' });
    await tries({ kind: 'back' });
    expect(phone.holds('situation').map((s) => s.until)).not.toContain(null);
    expect(phone.pays.sheets).toEqual([]);
  });
});
