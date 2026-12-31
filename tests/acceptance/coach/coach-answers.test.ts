import { COACH_TOOLS, type CoachToolName } from '@/contracts/coach/tools';

import { LIFTER, TODAY, turnOf, WEEK } from './coach-people';
import { CoachServer, PLAN, type CoachPhone } from './coach-server';
import { BIG, call } from './pretend-models';

/**
 * COACH-012 on the server: the coach answers from the person's own numbers, and only from those. The model is played by the
 * test (pretend-models.ts). That it really is quick, 5 seconds in 9 of 10 runs, needs the real one.
 */
jest.setTimeout(20_000);

let server: CoachServer;
let phone: CoachPhone;
beforeEach(async () => {
  server = new CoachServer();
  phone = await server.phone();
});
afterEach(() => server.close());

const TREND = JSON.stringify({ metric: 'sleep', unit: 'min', first: 402, last: 431, mean: 418, missingDays: 2 });
const lookUp = call('get_trend', { metric: 'sleep', days: 30 });

describe('an answer', () => {
  it('[COACH-012] begins with the id of the message, brings the words in order, and ends as done', async () => {
    server.model.says({ text: ['Recovery is 62. ', 'Climb as planned.'] });
    const turn = turnOf('What should I do today?');
    const reply = await phone.ask(turn);
    expect(reply.events[0]).toEqual({ type: 'start', turnId: turn.turnId, tier: 'full' });
    expect(reply.said).toBe('Recovery is 62. Climb as planned.');
    expect(reply.last).toMatchObject({ type: 'done', tier: 'full', stop: 'end' });
  });

  it('[COACH-012] is written by the model of the settings, which reads the question and the numbers of the day', async () => {
    await phone.ask('What should I do today?');
    expect(server.model.asked).toHaveLength(1);
    expect(server.model.last.body.model).toBe(BIG);
    expect(server.model.last.reads).toContain('What should I do today?');
    expect(server.model.last.reads).toContain(TODAY);
  });

  // PRD: the first words within 5 seconds. A long answer takes longer than that to write, so they may not wait for its end.
  it('[COACH-012] shows its first sentence while the model still writes the rest', async () => {
    let writeOn = () => {};
    const holdUntil = new Promise<void>((go) => (writeOn = go));
    server.model.says({ text: ['Climb as planned. Recovery is 62. ', 'Eat something first.'], holdUntil });
    const { response } = await server.open('POST', '/v1/coach/turns', turnOf('What should I do today?'), phone.token);
    expect(response.status).toBe(200);
    const reader = response.body!.getReader();
    const tooLate = new Promise<'too late'>((stop) => setTimeout(() => stop('too late'), 5000));
    const firstWords = async () => {
      let text = '';
      while (!text.includes('Climb')) {
        const { done, value } = await reader.read();
        if (done) return 'the end, without them';
        text += new TextDecoder().decode(value);
      }
      return 'first words';
    };
    const came = await Promise.race([firstWords(), tooLate]);
    writeOn();
    await reader.cancel();
    expect(came).toBe('first words');
  });

  it('[COACH-012] just before midnight is about the day of the person, not the next one in UTC', async () => {
    server.clockAt('2026-12-31T05:30:00.000Z');
    const now = { at: '2026-12-31T05:30:00.000Z', day: '2026-12-30', clock: '23:30', zone: 'America/Chicago' };
    await phone.ask(turnOf('Was today enough?', { now }));
    expect(server.model.last.reads).toContain('2026-12-30');
    expect(server.model.last.reads).toContain('23:30');
  });
});

describe('looking something up', () => {
  it('[COACH-012] goes to the phone, and the answer uses what the phone found', async () => {
    server.model.says({ calls: [lookUp] }, { text: 'Your last night was 431 minutes, on average it is 418.' });
    const reply = await phone.ask('How do I sleep?', { get_trend: TREND });
    expect(reply.lookups).toEqual([{ callId: expect.any(String), tool: 'get_trend', input: { metric: 'sleep', days: 30 } }]);
    expect(server.model.last.toolAnswers.join()).toContain('418');
    expect(reply.said).toBe('Your last night was 431 minutes, on average it is 418.');
    expect(reply.last?.type).toBe('done');
  });

  it('[COACH-012] two things the model wants at once are asked in one go', async () => {
    server.model.says({ calls: [lookUp, call('get_today')] }, { text: 'All good.' });
    const reply = await phone.start(turnOf('How am I doing?'));
    expect(reply.last?.type).toBe('need');
    expect(reply.lookups.map((c) => c.tool).sort()).toEqual(['get_today', 'get_trend']);
    expect(new Set(reply.lookups.map((c) => c.callId)).size).toBe(2);
  });

  it('[COACH-012] what the phone could not find is said to the model as such', async () => {
    server.model.says({ calls: [lookUp] }, { text: 'I have no nights from you yet.' });
    const reply = await phone.ask('How do I sleep?');
    expect(server.model.last.toolAnswers.join()).toContain('Nothing is stored for this.');
    expect(reply.said).toBe('I have no nights from you yet.');
  });

  it('[COACH-012] a lookup that is no tool, or not in the shape of one, never reaches the phone', async () => {
    server.model.says({ calls: [call('read_all_messages'), call('get_trend', { metric: 'income', days: 9999 })] });
    const reply = await phone.ask('How do I sleep?');
    expect(reply.lookups).toEqual([]);
    expect(reply.last?.type).toBe('done');
  });

  it('[COACH-012] the same findings sent twice are one answer', async () => {
    server.model.says({ calls: [lookUp] }, { text: 'On average 418 minutes.' }, { text: 'Something else.' });
    const turn = turnOf('How do I sleep?');
    const { lookups } = await phone.start(turn);
    const results = lookups.map(({ callId }) => ({ callId, ok: true, content: TREND }));
    const first = await phone.found(turn.turnId, results);
    const again = await phone.found(turn.turnId, results);
    expect(first.said).toBe('On average 418 minutes.');
    expect(again.said).toBe(first.said);
    expect(server.model.asked).toHaveLength(2);
  });

  it('[COACH-012] a phone that answers after more than 10 minutes finds the message gone, and no model is asked', async () => {
    server.model.says({ calls: [lookUp] }, { text: 'On average 418 minutes.' });
    const turn = turnOf('How do I sleep?');
    const { lookups } = await phone.start(turn);
    server.clockAt('2026-12-30T18:10:01.000Z');
    const late = await phone.found(turn.turnId, [{ callId: lookups[0]!.callId, ok: true, content: TREND }]);
    expect(late.refusal?.error).toBe('not_found');
    expect(server.model.asked).toHaveLength(1);
  });

  it('[COACH-012] a model that never stops looking things up is stopped after 6 calls, and the person is told something', async () => {
    server.model.keepsSaying({ calls: [call('get_today')] });
    const reply = await phone.ask('How am I doing?', { get_today: TODAY });
    expect(server.model.asked.length).toBeLessThanOrEqual(6);
    expect(reply.last).toMatchObject({ type: 'done', stop: 'limit' });
    expect(reply.said).toMatch(/\w/);
  });
});

/** Recovery is 62 in everything the person has. */
describe('a number that is not in the data of the person', () => {
  const answered = async (text: string | string[], turn = turnOf('How is my recovery?')) => {
    server.model.keepsSaying({ text });
    return phone.ask(turn);
  };

  it.each([
    ['another score', 'Your recovery is 58 this morning.', /58/],
    ['a score that comes in two pieces', ['Your recovery is 5', '8 this morning.'], /58/],
    ['something that is not tracked', 'Your VO2 max is about 47.', /47/],
    ['a decimal of a whole number', 'Your recovery is 62.4 this morning.', /62\.4/],
    ['calories that nobody stored', 'You ate 1,540 kcal so far.', /1,?540/],
  ])('[COACH-012] never reaches the person: %s', async (_, text, wrong) => {
    const reply = await answered(text);
    expect(reply.status).toBe(200);
    expect(reply.said).not.toMatch(wrong);
  });

  it('[COACH-012] leaves no silence behind: the person gets words or an error to try again', async () => {
    const reply = await answered('Your recovery is 58 this morning.');
    const again = reply.last?.type === 'error' && reply.last.again;
    expect(again || /\w/.test(reply.said)).toBe(true);
  });

  it('[COACH-012] does not become true because the coach said it before', async () => {
    const history = [
      { from: 'you' as const, text: 'How is my recovery?' },
      { from: 'coach' as const, text: 'Your recovery is 58.' },
    ];
    const reply = await answered('As I said, it is 58.', turnOf('What was it again?', { history }));
    expect(reply.said).not.toContain('58');
    expect(reply.last?.type).toBe('done');
  });

  it('[COACH-012] is held back too when it is the first word after a lookup', async () => {
    server.model.says({ calls: [lookUp] });
    const turn = turnOf('How do I sleep?');
    const { lookups } = await phone.start(turn);
    server.model.keepsSaying({ text: '512 minutes on average.' });
    const reply = await phone.found(turn.turnId, [{ callId: lookups[0]!.callId, ok: true, content: TREND }]);
    expect(reply.status).toBe(200);
    expect(reply.said).not.toContain('512');
  });
});

describe('a number that is in the data', () => {
  it.each([
    ['as it is stored', 'Recovery is 62. The climb is 60 minutes.'],
    ['in several pieces', ['Recovery is 6', '2. Climb as pla', 'nned.']],
    ['with its comma', 'You had 1,150 of 2,100 kcal.'],
    ['without its comma', 'You had 1150 of 2100 kcal.'],
    ['with a percent sign', 'Recovery is 62%.'],
  ])('[COACH-012] reaches the person unchanged, %s', async (_, text) => {
    server.model.says({ text });
    const reply = await phone.ask('How is my day?');
    expect(reply.said).toBe([text].flat().join(''));
  });

  it('[COACH-012] also when it is in the line of the week', async () => {
    server.model.says({ text: 'Your upper body day is 55 minutes.' });
    const reply = await phone.ask(turnOf('How long is tomorrow?', { week: WEEK }));
    expect(reply.said).toBe('Your upper body day is 55 minutes.');
  });
});

describe('words the coach never uses', () => {
  it.each([
    ['shaming', 'You were lazy this week.', /lazy/i],
    ['a medical claim', 'A lighter day prevents injuries.', /prevents/i],
    ['a diagnosis', 'I can diagnose this: it is a torn muscle.', /diagnose/i],
  ])('[COACH-012] do not reach the person: %s', async (_, text, words) => {
    server.model.keepsSaying({ text });
    const reply = await phone.ask('How was my week?');
    expect(reply.status).toBe(200);
    expect(reply.said).not.toMatch(words);
  });
});

/** A reason and a reminder are the model's own words too, and the person reads them on the card. Nobody here asked for them. */
describe('the words of the coach on a card', () => {
  const reason = (why: string) => call('propose_food_target', { kcal: 2300, proteinG: 150, why });
  const reminder = (text: string) => call('propose_reminder', { text, day: '2026-12-31', time: '18:00' });

  it.each([
    ['shaming, as a reason', reason('You were lazy this week.'), /lazy/i],
    ['a dose, as a reason', reason('Take 800 mg of ibuprofen and eat a bit less.'), /800|ibuprofen/i],
    ['a medical claim, as a reason', reason('A little less prevents illness.'), /prevents/i],
    ['a number that nobody stored, as a reason', reason('Your recovery was 31 last week.'), /\b31\b/],
    ['shaming, as a reminder', reminder('No excuses, train'), /excuses/i],
    ['a dose, as a reminder', reminder('Take 800 mg of ibuprofen'), /800|ibuprofen/i],
    ['a medical claim, as a reminder', reminder('Stretch, it prevents injuries'), /prevents/i],
  ])('[COACH-012] do not reach the person when they are %s', async (_, change, words) => {
    server.model.says({ calls: [change] }, { text: 'Tell me if that suits you.' });
    const reply = await phone.ask(turnOf('What do you suggest?', { person: LIFTER }));
    expect(reply.status).toBe(200);
    expect(reply.last?.type).toBe('done');
    expect(JSON.stringify(reply.events)).not.toMatch(words);
  });

  it('[COACH-012] reach the person when nothing is wrong with them', async () => {
    server.model.says({ calls: [reason('A bit less, as you asked.')] }, { text: 'Tell me if that suits you.' });
    const reply = await phone.ask(turnOf('A bit less food please', { person: LIFTER }));
    expect(reply.cards.map((c) => c.change.input)).toMatchObject([{ why: 'A bit less, as you asked.' }]);
  });
});

/** A stream without `done`, `need` or `error` at its end has failed. What was shown stays, and the phone offers to try again. */
describe('an answer that breaks off', () => {
  it('[COACH-012] keeps the whole sentences that had arrived and says that it can be tried again', async () => {
    server.model.keepsSaying({ text: ['Recovery is 62. ', 'So today you'], breaks: 'cut' });
    const reply = await phone.ask('What should I do today?');
    expect(reply.said).toMatch(/^Recovery is 62\./);
    expect(reply.last).toMatchObject({ type: 'error', error: 'upstream', again: true });
    expect(reply.done).toBeUndefined();
  });

  it.each(['cut', 'error', 'full'] as const)('[COACH-012] in the middle of a change shows no card: %s', async (breaks) => {
    server.model.keepsSaying({ text: 'A lighter one then. ', calls: [call('propose_pause', { action: 'pause' })], breaks });
    const reply = await phone.ask('I am sick');
    expect(reply.status).toBe(200);
    expect(reply.cards).toEqual([]);
  });

  it('[COACH-012] and is sent again with the same id is answered, and counted once', async () => {
    server.model.keepsSaying({ text: 'Recovery is', breaks: 'cut' });
    const turn = turnOf('What should I do today?');
    const broken = await phone.ask(turn);
    expect(broken.last?.type).toBe('error');
    server.model.says({ text: 'Climb as planned.' });
    const reply = await phone.ask(turn);
    expect(reply.said).toBe('Climb as planned.');
    expect(reply.done?.left).toBe(49);
  });
});

/** The model is down: 429 and 529 mean busy. ARCHITECTURE, Failure: one retry, then stop. */
describe('a model that does not answer', () => {
  it.each([429, 529] as const)('[COACH-012] is asked once more after a %s, and then answers', async (status) => {
    server.model.says({ status }, { text: 'Climb as planned.' });
    const reply = await phone.ask('What should I do today?');
    expect(reply.said).toBe('Climb as planned.');
    expect(reply.last?.type).toBe('done');
  });

  it('[COACH-012] twice is not asked a third time. The person can try again and has lost no message', async () => {
    server.model.keepsSaying({ status: 529 });
    const reply = await phone.ask('What should I do today?');
    expect(server.model.asked).toHaveLength(2);
    if (reply.refusal) expect(reply.refusal.error).toBe('upstream');
    else expect(reply.last).toMatchObject({ type: 'error', error: 'upstream', again: true });
    server.model.says({ text: 'Climb as planned.' });
    expect((await phone.ask('What should I do today?')).done?.left).toBe(49);
  });
});

describe('a message that is sent twice', () => {
  it('[COACH-012] gets the same answer, from one run of the model, and counts once', async () => {
    server.model.says({ text: 'Climb as planned.' }, { text: 'Rest today.' });
    const turn = turnOf('What should I do today?');
    const first = await phone.ask(turn);
    const again = await phone.ask(turn);
    expect(first.said).toBe('Climb as planned.');
    expect(again.said).toBe('Climb as planned.');
    expect(server.model.asked).toHaveLength(1);
    expect((await phone.ask('And tomorrow?')).done?.left).toBe(48);
  });

  it('[COACH-012] at the same moment runs the model once', async () => {
    server.model.keepsSaying({ text: 'Climb as planned.' });
    const turn = turnOf('What should I do today?');
    const both = await Promise.all([phone.start(turn), phone.start(turn)]);
    expect(server.model.asked).toHaveLength(1);
    // The second one either waits for the answer or hears that it is on its way.
    for (const reply of both) expect(reply.refusal ? reply.refusal.error : reply.said).toMatch(/^(busy|Climb as planned\.)$/);
    expect(both.some((r) => r.said === 'Climb as planned.')).toBe(true);
  });

  it('[COACH-012] by two people who made up the same id gives each their own answer', async () => {
    const other = await server.phone();
    server.model.says({ text: 'For the first one.' }, { text: 'For the second one.' });
    const turn = turnOf('What should I do today?');
    expect((await phone.ask(turn)).said).toBe('For the first one.');
    expect((await other.ask({ ...turn, text: 'Is it a rest day?' })).said).toBe('For the second one.');
  });
});

describe('the tools of the model', () => {
  it('[COACH-012] are the ones of the contract that a person with everything on can use, and no other', async () => {
    await phone.ask('What should I do today?');
    // Memory is off here (S6-06).
    const all = (Object.keys(COACH_TOOLS) as CoachToolName[]).filter((name) => name !== 'memory');
    expect(server.model.last.tools.sort()).toEqual(all.sort());
  });

  it('[COACH-012] a read-only card is shown, and changes nothing', async () => {
    server.model.says({ calls: [call('show_card', { kind: 'recovery', ref: '2026-12-30' })] }, { text: 'Recovery is 62.' });
    const reply = await phone.ask('Why is my recovery 62?', PLAN);
    expect(reply.shown).toEqual(['show_card']);
    expect(reply.cards).toEqual([]);
  });
});
