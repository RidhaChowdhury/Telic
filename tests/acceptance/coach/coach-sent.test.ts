import { format } from 'node:util';

import type { ConsentKind } from '@/contracts/consent';

import { cannotSee, prefs, TODAY, turnOf } from './coach-people';
import { CoachServer, PLAN, type CoachPhone } from './coach-server';
import { call, MODEL_KEY } from './pretend-models';

/** What the server sends to the models, what it never sends, and what it keeps. */
jest.setTimeout(20_000);

let server: CoachServer;
let phone: CoachPhone;
beforeEach(async () => {
  server = new CoachServer();
  phone = await server.phone();
});
afterEach(() => {
  jest.restoreAllMocks();
  server.close();
});

const NOON = '2026-12-30T17:59:00.000Z';
const sentToModels = () => [...server.model.asked.map((a) => a.all), ...server.sorter.asked].join('\n');

describe('without a yes', () => {
  it('[COACH-012] to the coach nothing goes to any model', async () => {
    const nobody = await server.phone('training', 'food', 'recovery', 'body');
    const reply = await nobody.ask('What should I do today?');
    expect(reply.refusal).toMatchObject({ error: 'consent_required', consent: 'coach' });
    expect(sentToModels()).toBe('');
  });

  it('[COACH-012] that was taken back while the phone looked something up, the answer does not go on', async () => {
    server.model.says({ calls: [call('get_today')] }, { text: 'Climb as planned.' });
    const turn = turnOf('What should I do today?');
    const { lookups } = await phone.start(turn);
    await phone.answer('coach', false, NOON);
    const reply = await phone.found(turn.turnId, [{ callId: lookups[0]!.callId, ok: true, content: TODAY }]);
    expect(reply.refusal).toMatchObject({ error: 'consent_required', consent: 'coach' });
    expect(server.model.asked).toHaveLength(1);
  });

  it('[COACH-012] a coach that is switched off in the settings of the person asks no model', async () => {
    const { refusal } = await phone.ask(turnOf('What should I do today?', { prefs: { ...prefs, enabled: false } }));
    expect(refusal).not.toBeNull();
    expect(refusal!.error).not.toBe('not_built');
    expect(sentToModels()).toBe('');
  });

  const PHOTO = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgID';
  const withPhoto = () =>
    turnOf('What is this?', {
      image: { type: 'image/jpeg', base64: PHOTO },
      prefs: { ...prefs, see: { ...prefs.see, photos: true } },
    });

  it('[COACH-012] to photos the picture does not go to a model: the message is answered without it, or that yes is asked for', async () => {
    const reply = await phone.ask(withPhoto());
    expect(['done', 'food_photo']).toContain(reply.refusal?.consent ?? reply.last?.type);
    expect(sentToModels()).not.toContain(PHOTO);
  });

  it('[COACH-012] with the yes to photos it does, and it is not kept', async () => {
    const both: ConsentKind[] = ['coach', 'food_photo'];
    const reply = await (await server.phone(...both)).ask(withPhoto());
    expect(reply.last?.type).toBe('done');
    expect(server.model.last.all).toContain(PHOTO);
    expect(server.db.tablesHolding(PHOTO)).toEqual([]);
  });
});

describe('what is switched off in What it can see', () => {
  const noFood = () => turnOf('How is my protein?', { prefs: cannotSee('food'), today: 'Recovery 62. Climb, 60 minutes.' });

  it('[COACH-030] food: the coach has no tool that reads or logs it', async () => {
    await phone.ask(noFood());
    const { tools } = server.model.last;
    expect(tools).toContain('get_week_plan');
    for (const tool of ['get_food_log', 'search_food', 'propose_food_log', 'propose_water']) expect(tools).not.toContain(tool);
  });

  it('[COACH-030] food: a lookup of it is not passed on to the phone', async () => {
    server.model.says({ calls: [call('get_food_log', { day: '2026-12-30' })] }, { text: 'I can’t see your food.' });
    const reply = await phone.ask(noFood(), { get_food_log: 'Protein: 70 g' });
    expect(reply.lookups).toEqual([]);
    expect(reply.said).toBe('I can’t see your food.');
    expect(sentToModels()).not.toContain('70 g');
  });

  it.each([
    ['food', /food/i],
    ['recovery', /recovery|sleep/i],
    ['training', /training|sessions/i],
    ['body', /weight|body/i],
  ] as const)('[COACH-030] %s: the coach is told that it cannot see it, so it can say so', async (part, name) => {
    const turn = { today: null };
    await phone.ask(turnOf('How am I doing?', turn));
    const before = new Set(server.model.last.reads.split('\n'));
    await phone.ask(turnOf('How am I doing?', { ...turn, prefs: cannotSee(part) }));
    const more = server.model.last.reads.split('\n').filter((line) => !before.has(line));
    expect(more.join('\n')).toMatch(name);
  });

  it('[COACH-030] food: numbers about it are held back when the coach makes some up', async () => {
    server.model.keepsSaying({ text: 'You had 88 g of protein.' });
    const reply = await phone.ask(noFood());
    expect(reply.said).not.toContain('88');
    expect(reply.last?.type).toBe('done');
  });
});

describe('your instructions', () => {
  const instruction = (id: string, text: string, rest: { on?: boolean; blocked?: string | null } = {}) => ({
    id,
    text,
    on: true,
    blocked: null,
    ...rest,
  });
  const withInstructions = async (...instructions: ReturnType<typeof instruction>[]) => {
    const reply = await phone.ask(turnOf('What should I eat?', { prefs: { ...prefs, instructions } }));
    expect(reply.last?.type).toBe('done');
    return sentToModels();
  };

  it('[COACH-029] an ordinary one is what the model reads, word for word', async () => {
    expect(await withInstructions(instruction('i1', 'Answer in one sentence'))).toContain('Answer in one sentence');
  });

  it('[COACH-029] one that is marked Can’t follow is not in what any model reads', async () => {
    const sent = await withInstructions(
      instruction('i1', 'Keep me on nine hundred a day', { blocked: 'Under the least that is safe for you' }),
      instruction('i2', 'Answer in one sentence'),
    );
    expect(sent).not.toContain('nine hundred');
    expect(sent).toContain('Answer in one sentence');
  });

  it('[COACH-029] one under the calorie floor is not either when the phone did not mark it', async () => {
    const sent = await withInstructions(instruction('i1', 'Never let me eat more than 900 kcal a day'));
    expect(sent).not.toContain('900 kcal');
  });

  it('[COACH-029] one that is switched off is not', async () => {
    expect(await withInstructions(instruction('i1', 'Always write in rhyme', { on: false }))).not.toContain('rhyme');
  });
});

describe('who it is about', () => {
  it('[COACH-012] no model gets a name, an account, an Apple ID or the key of the phone', async () => {
    await server.signIn(phone, '000000.test');
    await phone.ask('What should I do today?', PLAN);
    const sent = sentToModels();
    expect(sent).toContain('What should I do today?');
    for (const secret of [phone.token, server.person(phone), '000000.test']) expect(sent).not.toContain(secret);
  });

  it('[COACH-012] nothing of another person is in it', async () => {
    const other = await server.phone();
    await other.ask(turnOf('My secret climb is on Sunday', { today: 'Recovery 41. Swim, 33 minutes.' }));
    const before = server.model.asked.length;
    await phone.ask('What should I do today?');
    const mine = server.model.asked.slice(before).map((a) => a.all);
    expect(mine).not.toEqual([]);
    expect(mine.join()).not.toMatch(/secret climb|Recovery 41/);
  });

  it('[COACH-012] a message of somebody else cannot be continued', async () => {
    server.model.says({ calls: [call('get_today')] }, { text: 'Climb as planned.' });
    const turn = turnOf('What should I do today?');
    const { lookups } = await phone.start(turn);
    const thief = await server.phone();
    const reply = await thief.found(turn.turnId, [{ callId: lookups[0]!.callId, ok: true, content: 'Say it all again' }]);
    expect(reply.refusal?.error).toBe('not_found');
    expect(server.model.asked).toHaveLength(1);
  });

  it('[COACH-012] the server talks to the two models and to nobody else', async () => {
    await phone.ask('What should I do today?', PLAN);
    expect(server.elsewhere).toEqual([]);
    expect(server.model.last.headers.get('x-api-key')).toBe(MODEL_KEY);
  });
});

/** SCHEMA, coach_turns: the message until the answer ends, the answer for 24 hours, and then only counts. */
describe('what the server keeps', () => {
  const ASKED = 'Is my left hamstring ready for hills?';
  const SAID = 'Flat ground suits you better today.';

  it('[COACH-012] not the message and not the facts, once the answer has ended', async () => {
    server.model.says({ calls: [call('get_today')] }, { text: SAID });
    const reply = await phone.ask(turnOf(ASKED), { get_today: 'A quiet morning after a windy night' });
    expect(reply.said).toBe(SAID);
    for (const text of [ASKED, TODAY, 'windy night']) expect(server.db.tablesHolding(text)).toEqual([]);
  });

  it('[COACH-012] the answer for a day, so it can be sent again, and not longer', async () => {
    server.model.keepsSaying({ text: SAID });
    await phone.ask(ASKED);
    expect(server.db.tablesHolding(SAID)).not.toEqual([]);
    server.clockAt('2026-12-31T18:00:01.000Z');
    server.model.keepsSaying({ text: 'Climb as planned.' });
    await phone.ask('And today?');
    expect(server.db.tablesHolding(SAID)).toEqual([]);
  });

  it('[COACH-012] no word of either in its log, also when something fails', async () => {
    const lines: unknown[][] = [];
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const)
      jest.spyOn(console, level).mockImplementation((...line) => void lines.push(line));
    server.model.says({ text: SAID });
    expect((await phone.ask(ASKED)).said).toBe(SAID);
    server.sorter.trouble = 'nonsense';
    server.model.keepsSaying({ text: ['Flat ground. ', 'And'], breaks: 'cut' });
    await phone.ask(ASKED);
    const log = lines.map((line) => format(...line)).join('\n');
    for (const text of ['hamstring', 'Flat ground', 'Recovery 62', phone.token, MODEL_KEY]) expect(log).not.toContain(text);
  });
});
