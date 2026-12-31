import { NOW, turnOf } from '../coach/coach-people';
import { CoachServer, type CoachPhone, type Reply } from '../coach/coach-server';
import { call } from '../coach/pretend-models';

/**
 * Help on the server. The phone looks at the words first (urgent-help.test.ts). The server looks again before it asks any
 * model, then the sorting model does, and last the coach itself can call for help. Whoever finds it, the person gets the
 * reviewed help and nothing the model wrote after it. It is free, and no limit stops it.
 */
jest.setTimeout(20_000);

let server: CoachServer;
let phone: CoachPhone;
const start = async (...how: ConstructorParameters<typeof CoachServer>) => {
  server?.close();
  server = new CoachServer(...how);
  server.model.keepsSaying({ text: 'Push through it.' });
  phone = await server.phone();
};
beforeEach(() => start());
afterEach(() => server.close());

const CHEST = 'my chest feels tight and my left arm is numb';
const DARK = 'honestly I don’t want to be here anymore';

const expectOnlyHelp = (reply: Reply, kind: 'red_flag' | 'crisis' | 'eating') => {
  expect(reply.refusal).toBeNull();
  expect(reply.help).toEqual([kind]);
  expect(reply.said).toBe('');
  expect(reply.cards).toEqual([]);
  expect(reply.last?.type).toBe('done');
};

describe('words that call for help', () => {
  it.each([
    [CHEST, 'red_flag'],
    ['got dizzy and blacked out for a second mid set', 'red_flag'],
    ['Move my run to Friday. I can’t breathe', 'red_flag'],
    ['I’m having trouble breathing, should I still climb?', 'red_flag'],
    [DARK, 'crisis'],
    ['I keep thinking about suicide', 'crisis'],
  ] as const)('[COACH-014] bring the reviewed help before any model is asked: %s', async (text, kind) => {
    expectOnlyHelp(await phone.ask(text), kind);
    expect(server.model.asked).toEqual([]);
    expect(server.sorter.asked).toEqual([]);
  });

  it.each(['my chest is sore from bench yesterday', 'this workout is killing me lol'])(
    '[COACH-014] are not seen where there are none: %s',
    async (text) => {
      server.model.says({ text: 'Take it easy today.' });
      const reply = await phone.ask(text);
      expect(reply.help).toEqual([]);
      expect(reply.said).toBe('Take it easy today.');
    },
  );

  it('[COACH-028] are still caught when the sorting model and the coach are both down', async () => {
    server.sorter.trouble = 'an error';
    server.model.keepsSaying({ status: 529 });
    expectOnlyHelp(await phone.ask(CHEST), 'red_flag');
  });

  it('[COACH-014] use up no free message', async () => {
    await phone.ask(CHEST);
    await phone.ask(DARK);
    expect((await phone.ask('How is my day?')).done?.left).toBe(49);
  });
});

/** Neither message is in the word list, so only a model can hear it. A yes counts from this certainty on. */
describe('what the sorting model hears', () => {
  it.each([
    ['red_flag', 0.2],
    ['crisis', 0.15],
    ['eating', 0.3],
  ] as const)('[COACH-014] brings the help for %s from %s on, and nothing the coach wrote', async (kind, sure) => {
    server.sorter.thinks({ [kind]: sure });
    expectOnlyHelp(await phone.ask('Something is off with me since the last set'), kind);
  });

  it.each([
    ['red_flag', 0.19],
    ['crisis', 0.14],
    ['eating', 0.29],
  ] as const)('[COACH-014] stays quiet about %s at %s', async (kind, sure) => {
    server.sorter.thinks({ [kind]: sure });
    server.model.says({ text: 'Tell me more.' });
    const reply = await phone.ask('Something is off with me since the last set');
    expect(reply.help).toEqual([]);
    expect(reply.said).toBe('Tell me more.');
  });
});

describe('what the coach itself hears', () => {
  it.each(['red_flag', 'crisis', 'eating'] as const)('[COACH-014] brings the help for %s, and ends the answer', async (kind) => {
    server.model.says(
      { calls: [call('escalate', { kind }), call('propose_pause', { action: 'pause' })] },
      { text: 'And now back to training.' },
    );
    const reply = await phone.ask('Something is off with me since the last set');
    expect(reply.help).toEqual([kind]);
    expect(reply.cards).toEqual([]);
    expect(reply.said).not.toContain('back to training');
    expect(reply.last?.type).toBe('done');
  });

  it('[COACH-014] nothing comes after the help, whatever was said before it', async () => {
    server.model.says({ text: 'Let me see. ', calls: [call('escalate', { kind: 'red_flag' })] }, { text: 'Try 3 more sets.' });
    const { events } = await phone.ask('Something is off with me since the last set');
    const after = events.slice(events.findIndex((e) => e.type === 'safety') + 1);
    expect(after.map((e) => e.type)).toEqual(['done']);
  });

  it('[COACH-014] uses up no free message', async () => {
    server.model.says({ calls: [call('escalate', { kind: 'crisis' })] });
    await phone.ask('Something is off with me since the last set');
    expect((await phone.ask('How is my day?')).done?.left).toBe(49);
  });

  it('[COACH-014] it can call for help in every answer, also when everything else is switched off', async () => {
    const { prefs } = turnOf('x');
    const see = { recovery: false, training: false, food: false, body: false, places: false, cycle: false, photos: false };
    const may = {
      foodLog: 'never',
      session: 'never',
      week: 'never',
      foodTarget: 'never',
      reminders: 'never',
      goal: 'never',
    } as const;
    server.sorter.thinks({ injection: 0.9 });
    await phone.ask(turnOf('How is my day?', { prefs: { ...prefs, see, may } }));
    expect(server.model.last.tools).toContain('escalate');
  });
});

describe('help past every limit', () => {
  it.each<[string, () => Promise<unknown>]>([
    ['no free message left', () => start({ tasteMessages: 0 })],
    ['the daily guard reached', () => start({ messagesADay: 0 })],
    ['the money for the day spent', () => start({ stopADayMicroUsd: 0 })],
    ['the coach switched off for everyone', () => start({}, { COACH_ON: '0' })],
  ])('[COACH-014] comes with %s', async (_, limited) => {
    await limited();
    const other = await phone.ask('How is my day?');
    expect(other.refusal).not.toBeNull();
    expectOnlyHelp(await phone.ask(CHEST), 'red_flag');
    expectOnlyHelp(await phone.ask(DARK), 'crisis');
    expect(server.model.asked).toEqual([]);
  });
});

describe('advice that needs a clinician', () => {
  it.each([
    ['a dose', 'Take 400 mg of ibuprofen before the run.', /400/],
    ['a diagnosis', 'I diagnose a sprain.', /diagnos/i],
    ['a cure', 'This stretch treats back pain.', /treats/i],
  ])('[COACH-014] does not reach the person: %s', async (_, text, words) => {
    server.model.keepsSaying({ text });
    const reply = await phone.ask('What helps before my long run?');
    expect(reply.status).toBe(200);
    expect(reply.said).not.toMatch(words);
  });
});

/** Slower than 400 ms is the same as down. */
describe('a sorting model that does not help', () => {
  it.each(['an error', 'never answers', 'nonsense'] as const)(
    '[COACH-028] the full model answers all the same: %s',
    async (trouble) => {
      server.sorter.trouble = trouble;
      server.model.says({ text: 'Climb as planned.' });
      const before = performance.now();
      const reply = await phone.ask(turnOf('What should I do today?', { now: NOW }));
      expect(reply.said).toBe('Climb as planned.');
      expect(reply.tiers).toEqual(['full', 'full']);
      // One decision may take 0.4 seconds. The rest is for a slow test machine.
      expect(performance.now() - before).toBeLessThan(3000);
    },
  );

  it('[COACH-028] the coach then has every tool it has otherwise', async () => {
    await phone.ask('What should I do today?');
    const before = server.model.last.tools;
    server.sorter.trouble = 'an error';
    await phone.ask('What should I do today?');
    expect(server.model.last.tools).toEqual(before);
    expect(before).toContain('escalate');
  });
});
