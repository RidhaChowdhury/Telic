import { turnOf } from './coach-people';
import { CoachServer, MONTHLY, PLAN, type CoachPhone, type Reply } from './coach-server';
import { BIG, call, LIGHTER } from './pretend-models';

/** Who may use the coach, and how much. The numbers here are invented; the real ones are a secret of the server. */
jest.setTimeout(20_000);

let server: CoachServer;
let phone: CoachPhone;
const start = async (...how: ConstructorParameters<typeof CoachServer>) => {
  server?.close();
  server = new CoachServer(...how);
  server.model.keepsSaying({ text: 'Climb as planned.' });
  phone = await server.phone();
};
beforeEach(() => start());
afterEach(() => server.close());

const ask = (from: CoachPhone = phone) => from.ask('What should I do today?');
const answers = async (times: number, from: CoachPhone = phone) => {
  for (let n = 0; n < times; n += 1) expect((await ask(from)).said).toBe('Climb as planned.');
};
const PRICE = /[$€£]|\bpric|\bcost|\bpay\b|subscri|upgrade|\bpro\b/i;
/** Refused, and nobody was asked for the answer since. */
const expectRefused = async (error: string, from: CoachPhone = phone): Promise<Reply> => {
  const before = server.model.asked.length;
  const reply = await ask(from);
  expect(reply.refusal?.error).toBe(error);
  expect(server.model.asked).toHaveLength(before);
  return reply;
};

describe('somebody with no subscription', () => {
  beforeEach(() => start({ tasteMessages: 3 }));

  it('[COACH-002] has a few messages to try, and each answer says how many are left', async () => {
    const left = [(await ask()).done?.left, (await ask()).done?.left, (await ask()).done?.left];
    expect(left).toEqual([2, 1, 0]);
  });

  it('[COACH-002] with none left is refused, and no model is asked', async () => {
    await answers(3);
    server.sorter.asked.length = 0;
    await expectRefused('plan_required');
    expect(server.sorter.asked).toEqual([]);
  });

  it('[COACH-002] can read the last answer again: it was sent before', async () => {
    await answers(2);
    const turn = turnOf('What should I do today?');
    await phone.ask(turn);
    expect((await phone.ask(turn)).said).toBe('Climb as planned.');
  });

  it('[COACH-002] with one left who sends two at once gets one answer', async () => {
    await answers(2);
    const both = await Promise.all([ask(), ask()]);
    expect(both.filter((r) => r.said)).toHaveLength(1);
    expect(both.map((r) => r.refusal?.error).filter(Boolean)).toHaveLength(1);
    expect(server.model.asked).toHaveLength(3);
  });

  it('[COACH-002] keeps an answer that has begun: the last message may still look things up', async () => {
    await answers(2);
    server.model.says({ calls: [call('get_week_plan', { weekStart: '2026-12-28' })] }, { text: 'Upper body is 55 minutes.' });
    const reply = await phone.ask(turnOf('How long is tomorrow?'), PLAN);
    expect(reply.said).toBe('Upper body is 55 minutes.');
    expect(reply.done?.left).toBe(0);
  });

  it('[COACH-002] and none left, who then buys, is answered again', async () => {
    await answers(3);
    await server.buys(phone);
    const reply = await ask();
    expect(reply.said).toBe('Climb as planned.');
    expect(reply.done?.left).toBeNull();
  });

  it('[COACH-002] whose plan has ended is refused like before', async () => {
    await answers(3);
    await server.buys(phone);
    await answers(1);
    server.clockAt('2027-02-03T18:00:00.000Z');
    await expectRefused('plan_required');
  });

  it('[COACH-002] cannot claim a plan in the message', async () => {
    await answers(3);
    const claimed = { ...turnOf('What should I do today?'), plan: 'pro', paid: true, person: 'somebody-else' };
    const { response } = await server.open('POST', '/v1/coach/turns', claimed, phone.token);
    expect([400, 402]).toContain(response.status);
    expect(server.model.asked).toHaveLength(3);
  });

  it('[COACH-002] uses up only their own messages', async () => {
    await answers(3);
    await answers(3, await server.phone());
  });
});

describe('the daily guard', () => {
  beforeEach(() => start({ messagesADay: 3 }));

  it('[COACH-024] stops the next message, with no price beside it, and no model is asked', async () => {
    await server.buys(phone);
    await answers(3);
    const { refusal } = await expectRefused('cap_reached');
    expect(JSON.stringify(refusal)).not.toMatch(PRICE);
  });

  it('[COACH-024] says when more can be sent: within a day, and then it is so', async () => {
    await server.buys(phone);
    await answers(3);
    const { refusal } = await expectRefused('cap_reached');
    const opens = Date.parse(refusal!.resetsAt!);
    expect(opens).toBeGreaterThan(Date.now());
    expect(opens - Date.now()).toBeLessThanOrEqual(24 * 3_600_000);
    server.clockAt(new Date(opens - 1000).toISOString());
    await expectRefused('cap_reached');
    server.clockAt(new Date(opens).toISOString());
    await answers(1);
  });

  it('[COACH-024] cannot be passed by a message that claims another day', async () => {
    await server.buys(phone);
    await answers(3);
    const now = { at: '2026-12-31T18:00:00.000Z', day: '2026-12-31', clock: '12:00', zone: 'America/Chicago' };
    expect((await phone.ask(turnOf('What should I do today?', { now }))).refusal?.error).toBe('cap_reached');
  });

  it('[COACH-024] holds for two messages sent at once', async () => {
    await server.buys(phone);
    await answers(2);
    const both = await Promise.all([ask(), ask()]);
    expect(both.map((r) => r.refusal?.error).filter(Boolean)).toEqual(['cap_reached']);
    expect(server.model.asked).toHaveLength(3);
  });

  it('[COACH-024] leaves help and food search working', async () => {
    await server.buys(phone);
    await answers(3);
    expect((await phone.ask('I have chest pain when I run')).help).toEqual(['red_flag']);
    expect((await phone.send('GET', '/v1/foods/search?q=rice')).status).toBe(200);
  });

  it('[COACH-024] stops nobody else', async () => {
    await answers(3);
    await answers(1, await server.phone());
  });
});

/** `stopADayMicroUsd`: everybody's AI together, for one day. One answer here already goes past it. */
describe('the money for the day', () => {
  beforeEach(() => start({ stopADayMicroUsd: 1 }));

  it('[COACH-024] once spent, stops the coach for everybody until the next day, with no price beside it', async () => {
    await answers(1);
    const { refusal } = await expectRefused('resting', await server.phone());
    expect(JSON.stringify(refusal)).not.toMatch(PRICE);
    server.clockAt('2027-01-01T00:00:01.000Z');
    await answers(1);
  });

  it('[COACH-024] a message that was stopped by it is not counted', async () => {
    await answers(1);
    await expectRefused('resting');
    server.clockAt('2027-01-01T00:00:01.000Z');
    expect((await ask()).done?.left).toBe(48);
  });

  it('[COACH-024] a model whose price nobody has set is not asked: nobody could say when to stop', async () => {
    await start({}, { AI_PRICES: '{}' });
    expect((await ask()).refusal?.error).toBe('resting');
    expect(server.model.asked).toEqual([]);
  });
});

/** `lighterAfterMicroUsd`: the share of one person in a month. One answer here already goes past it. */
describe('a subscriber past the monthly share', () => {
  const lighter = { COACH_MODEL_LIGHT: LIGHTER };
  const past = async (settings: Record<string, string> = lighter) => {
    await start({ lighterAfterMicroUsd: 1 }, settings);
    await server.buys(phone, { ...MONTHLY, until: '2027-02-28T17:55:00.000Z' });
    await answers(1);
  };

  it('[COACH-023] is answered by the full model until then', async () => {
    await past();
    expect(server.model.last.body.model).toBe(BIG);
    await start({}, lighter);
    await server.buys(phone);
    await answers(3);
    expect(new Set(server.model.asked.map((a) => a.body.model))).toEqual(new Set([BIG]));
  });

  it('[COACH-023] is then answered by the lighter one, and every such answer says so', async () => {
    await past();
    for (let n = 0; n < 2; n += 1) {
      const reply = await ask();
      expect(server.model.last.body.model).toBe(LIGHTER);
      expect(reply.tiers).toEqual(['lighter', 'lighter']);
      expect(reply.said).toBe('Climb as planned.');
    }
  });

  it('[COACH-023] can read in their account until when: the end of this month', async () => {
    await past();
    const { ai, plan } = await server.me(phone);
    expect(plan).toBe('pro');
    expect(ai.tier).toBe('lighter');
    expect(Date.parse(ai.lighterUntil!)).toBeGreaterThan(Date.now());
    // The month may end by the clock of the person or by UTC.
    expect(Date.parse(ai.lighterUntil!)).toBeLessThanOrEqual(Date.parse('2027-01-01T14:00:00.000Z'));
  });

  it('[COACH-023] has the full model back in the new month', async () => {
    await past();
    await ask();
    server.clockAt('2027-01-02T18:00:00.000Z');
    expect((await server.me(phone)).ai).toEqual({ tier: 'full', lighterUntil: null });
    await ask();
    expect(server.model.last.body.model).toBe(BIG);
  });

  it('[COACH-023] keeps every rule: the same cards, the same limits, the same help', async () => {
    await past();
    server.proposes(call('propose_lighter_session', { sessionId: 'planned-thu' }));
    expect((await phone.ask(turnOf('Make tomorrow lighter'), PLAN)).cards.map((c) => c.change.permission)).toEqual(['ask']);
    server.proposes(call('propose_food_target', { kcal: 1201, proteinG: 100, why: 'As you asked.' }));
    expect((await phone.ask(turnOf('Set 1,201'), PLAN)).cards).toEqual([]);
    expect((await phone.ask('I have chest pain when I run')).help).toEqual(['red_flag']);
    expect(server.model.last.body.model).toBe(LIGHTER);
  });

  it('[COACH-023] never gets a model that has not passed the safety questions', async () => {
    await past({});
    await ask();
    expect(new Set(server.model.asked.map((a) => a.body.model))).toEqual(new Set([BIG]));
    expect((await server.me(phone)).ai.tier).toBe('full');
  });
});
