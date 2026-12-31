import { COACH_TOOLS, type CoachToolName } from '@/contracts/coach/tools';
import { CoachPrefs, DEFAULT_COACH, PlanChange } from '@/contracts/entities/coach';
import { HURT_LIFTS } from '@/domain/coach/hurting';

import { at, edit, push } from '../data/two-phones';

import { LIFTER, may, prefs, SICK, SORE_SHOULDER, turnOf, type Turn } from './coach-people';
import { CoachServer, PLAN, type CoachPhone, type Reply } from './coach-server';
import { call, NOT_ASKED, type ToolCall } from './pretend-models';

/** What the coach may change: nothing. It sends a card, and only the person's yes on the phone changes anything. */
jest.setTimeout(20_000);

let server: CoachServer;
let phone: CoachPhone;
beforeEach(async () => {
  server = new CoachServer();
  phone = await server.phone();
});
afterEach(() => server.close());

/** Nothing is shown, and the person still gets an answer. */
const expectNoCard = (reply: Reply) => {
  expect(reply.cards).toEqual([]);
  expect(reply.said).toMatch(/\w/);
  expect(reply.last?.type).toBe('done');
};

/** One well formed change of each kind, all within the limits of the person who asks. `hold`: it changes the plan. */
const CHANGES = [
  ['propose_move_session', { sessionId: 'planned-thu', toDay: '2027-01-01' }, true],
  [
    'propose_swap_exercise',
    { sessionId: 'planned-thu', exerciseId: 'seated-cable-row', toExerciseId: 'lat-pulldown', scope: 'today' },
    true,
  ],
  ['propose_shorten_session', { sessionId: 'planned-thu', minutes: 30 }, true],
  ['propose_lighter_session', { sessionId: 'planned-thu' }, true],
  ['propose_week_change', { changes: [{ kind: 'easier_week', muscle: null, toSets: null, toTime: null }] }, true],
  ['propose_travel', { days: ['2026-12-31', '2027-01-01'], equipment: 'hotel' }, true],
  ['propose_pain', { area: 'knee' }, true],
  ['propose_pause', { action: 'pause' }, true],
  ['propose_food_target', { kcal: 2300, proteinG: 150, why: 'You asked for a bit less.' }, true],
  ['propose_goal', { direction: 'lose', landKg: 78, pacePct: 0.5 }, true],
  [
    'propose_food_log',
    {
      day: '2026-12-30',
      meal: 'lunch',
      items: [{ foodId: null, name: 'Rice', amount: 200, unit: 'g', kcal: 260, proteinG: 5, carbsG: 57, fatG: 1, sure: false }],
    },
    false,
  ],
  ['propose_water', { ml: 500 }, false],
  ['propose_reminder', { text: 'Stretch', day: '2026-12-31', time: '18:00' }, false],
] as const satisfies readonly (readonly [CoachToolName, object, boolean])[];
type Proposal = (typeof CHANGES)[number][0];
const inputOf = (tool: Proposal) => CHANGES.find(([name]) => name === tool)![1];
const changeOf = (tool: Proposal) => call(tool, inputOf(tool));

const asks = (text = 'Please do that', rest: Parameters<typeof turnOf>[1] = {}) =>
  phone.ask(turnOf(text, { person: LIFTER, ...rest }), PLAN);
/** The model wants this change, and the person says something. */
const proposed = (tool: Proposal, rest: Partial<Turn> = {}) => {
  server.proposes(changeOf(tool));
  return asks('Please do that', rest);
};
const inputs = (reply: Reply) => reply.cards.map((c) => c.change.input);

describe('with the settings as they are at the start', () => {
  it('[COACH-011] every change of the contract is tried below, except memory', () => {
    const all = (Object.keys(COACH_TOOLS) as CoachToolName[]).filter((t) => COACH_TOOLS[t].effect === 'propose');
    expect([...CHANGES.map(([tool]) => tool), 'memory'].sort()).toEqual(all.sort());
  });

  it.each(CHANGES)('[COACH-011] %s is a card that waits for a yes', async (tool, input) => {
    const reply = await proposed(tool);
    expect(reply.cards).toHaveLength(1);
    expect(reply.cards[0]!.change).toMatchObject({
      by: 'coach',
      tool,
      input,
      area: COACH_TOOLS[tool].area,
      permission: 'ask',
      status: 'waiting',
      decidedAt: null,
    });
    expect(reply.cards[0]!.change.summary).toMatch(/\w/);
  });

  // The server has nothing of the person's records, so the phone works out what changes (docs/specs/coach.md, 8.9).
  it.each(CHANGES)('[COACH-011] %s says what is wanted, and leaves the records for the phone to fill in', async (tool) => {
    const reply = await proposed(tool);
    expect(reply.cards.map((c) => [c.change.after, c.change.before])).toEqual([[[], []]]);
  });

  it.each(CHANGES)('[COACH-011] %s has the right button: press and hold when it changes the plan', async (tool, _, hold) => {
    const reply = await proposed(tool);
    expect(reply.cards.map((c) => c.hold)).toEqual([hold]);
  });

  it('[COACH-011] nothing is written into the backup of somebody who has one', async () => {
    await server.signIn(phone, '000000.test');
    for (const kind of ['training', 'food', 'body'] as const) await phone.answer(kind, true, at('07:00'));
    const reply = await proposed('propose_food_target');
    expect(reply.cards).toHaveLength(1);
    expect(server.db.rows('SELECT id FROM records')).toEqual([]);
  });

  it('[COACH-011] the model is told that a card is shown, not that the change was made', async () => {
    await proposed('propose_lighter_session');
    expect(server.model.last.toolAnswers.join()).toMatch(/shown|wait/i);
  });

  it('[COACH-011] two changes in one message are two cards, so each can have its own answer', async () => {
    server.proposes(changeOf('propose_lighter_session'), changeOf('propose_water'));
    const reply = await asks('Make tomorrow lighter and log a glass of water');
    expect(reply.cards.map((c) => c.change.tool)).toEqual(['propose_lighter_session', 'propose_water']);
    expect(new Set(reply.cards.map((c) => c.change.id)).size).toBe(2);
  });
});

describe('what a new subscriber starts with', () => {
  it('[COACH-017] is a direct tone, and every kind of change on ask first', () => {
    expect(DEFAULT_COACH.tone).toBe('direct');
    expect(new Set(Object.values(DEFAULT_COACH.may))).toEqual(new Set(['ask']));
  });

  it('[COACH-017] a goal has no choice that lets the coach change it alone', () => {
    expect(CoachPrefs.safeParse({ ...prefs, may: { ...prefs.may, goal: 'tell' } }).success).toBe(false);
  });

  it('[COACH-017] and a message that claims such a choice is refused, with no model asked', async () => {
    const claimed = { ...turnOf('Please do that'), prefs: { ...prefs, may: { ...prefs.may, goal: 'tell' } } };
    const { response } = await server.open('POST', '/v1/coach/turns', claimed, phone.token);
    expect(response.status).toBe(400);
    expect(server.model.asked).toEqual([]);
  });

  it.each([
    ['tone', { tone: 'warm' as const }],
    ['length', { length: 'detailed' as const }],
    ['numbers', { numbers: false }],
  ])('[COACH-017] another %s changes what the model is told', async (_, changed) => {
    await phone.ask(turnOf('How is my day?'));
    const before = server.model.last.reads;
    await phone.ask(turnOf('How is my day?', { prefs: { ...prefs, ...changed } }));
    expect(server.model.last.reads).not.toBe(before);
  });
});

describe('when the person lets the coach do one kind of change', () => {
  it('[COACH-011] that kind comes as done and told', async () => {
    const reply = await proposed('propose_food_log', { prefs: may({ foodLog: 'tell' }) });
    expect(reply.cards.map((c) => c.change.permission)).toEqual(['tell']);
  });

  it('[COACH-011] every other kind still asks', async () => {
    const reply = await proposed('propose_lighter_session', { prefs: may({ foodLog: 'tell' }) });
    expect(reply.cards.map((c) => c.change.permission)).toEqual(['ask']);
  });

  it('[COACH-011] a goal asks when everything else is on does and tells', async () => {
    const all = may({ foodLog: 'tell', session: 'tell', week: 'tell', foodTarget: 'tell', reminders: 'tell' });
    const reply = await proposed('propose_goal', { prefs: all });
    expect(reply.cards.map((c) => c.change.permission)).toEqual(['ask']);
  });
});

describe('when the person never wants one kind of change', () => {
  const AREAS = [
    ['foodLog', 'propose_food_log'],
    ['session', 'propose_move_session'],
    ['week', 'propose_travel'],
    ['foodTarget', 'propose_food_target'],
    ['reminders', 'propose_reminder'],
    ['goal', 'propose_goal'],
  ] as const;
  it.each(AREAS)('[COACH-011] %s: no card comes, and the model is not offered the tool', async (area, tool) => {
    const reply = await proposed(tool, { prefs: may({ [area]: 'never' }) });
    expect(reply.cards).toEqual([]);
    expect(reply.said).toMatch(/\w/);
    for (const { tools } of server.model.asked) expect(tools).not.toContain(tool);
  });

  it.each(['propose_pain', 'propose_pause'] as const)(
    '[COACH-011] %s still works, because it only makes training safer',
    async (tool) => {
      const reply = await proposed(tool, { prefs: may({ week: 'never', session: 'never' }) });
      expect(reply.cards.map((c) => c.change.tool)).toEqual([tool]);
    },
  );
});

describe('a change that is not in the shape of its tool', () => {
  it.each<[string, ToolCall]>([
    ['a weight on the bar', call('propose_swap_exercise', { ...inputOf('propose_swap_exercise'), weightKg: 80 })],
    ['a minute less than a session may have', call('propose_shorten_session', { sessionId: 'planned-thu', minutes: 14 })],
    ['a day that does not exist', call('propose_move_session', { sessionId: 'planned-thu', toDay: '2027-02-31x' })],
    ['a food of 2,501 kcal', bigFood(2501)],
    ['a tool nobody has', call('delete_everything', {})],
  ])('[COACH-011] shows no card: %s', async (_, change) => {
    server.proposes(change);
    const reply = await asks();
    expect(reply.status).toBe(200);
    expect(reply.cards).toEqual([]);
  });

  it('[COACH-011] a food of exactly 2,500 kcal is still one', async () => {
    server.proposes(bigFood(2500));
    expect((await asks()).cards).toHaveLength(1);
  });

  function bigFood(kcal: number) {
    const { items, ...rest } = inputOf('propose_food_log') as { items: readonly object[] };
    return call('propose_food_log', { ...rest, items: [{ ...items[0], kcal }] });
  }
});

describe('a session that is moved', () => {
  const moved = async (input: object) => {
    server.proposes(call('propose_move_session', input));
    return asks('Move my upper body day');
  };

  it('[COACH-011] may go into next week', async () => {
    const input = { sessionId: 'planned-thu', toDay: '2027-01-08' };
    expect(inputs(await moved(input))).toEqual([input]);
  });

  it('[COACH-011] may not go past next week', async () => {
    expectNoCard(await moved({ sessionId: 'planned-thu', toDay: '2027-01-11' }));
  });

  it('[COACH-011] has to be one the phone named', async () => {
    expectNoCard(await moved({ sessionId: 'planned-of-somebody-else', toDay: '2027-01-01' }));
  });
});

/** The decision model looks a second time before a card is shown. The PRD holds whether it is tuned yet or not. */
describe('a change that is not what was asked', () => {
  const WIDER = { matches: 0.05, scope: ['wider', 0.95], surprise: 3 } as const;
  const wide = changeOf('propose_week_change');

  it.each([
    ['wider', WIDER],
    ['something else', NOT_ASKED],
  ])('[COACH-032] shows no card: %s', async (_, opinion) => {
    server.sorter.thinks(opinion);
    server.proposes(wide);
    const reply = await asks('Move upper body to Friday');
    expect(reply.status).toBe(200);
    expect(reply.cards).toEqual([]);
  });

  it('[COACH-032] and tried again and again ends in one plain question, not in a card', async () => {
    server.sorter.thinks(WIDER);
    server.model.keepsSaying({ calls: [wide] });
    const reply = await asks('Move upper body to Friday');
    expect(reply.cards).toEqual([]);
    expect(reply.said.match(/\?/g)).toHaveLength(1);
    expect(reply.last?.type).toBe('done');
  });

  it('[COACH-032] a second try that is what was asked is shown', async () => {
    const right = changeOf('propose_move_session');
    server.model.says({ calls: [call('get_week_plan', { weekStart: '2026-12-28' })] }, { calls: [wide] }, { calls: [right] });
    server.sorter.thinks((told) => (/propose_week_change|easier/.test(told) ? WIDER : {}));
    const reply = await asks('Move upper body to Friday');
    expect(reply.cards.map((c) => c.change.tool)).toEqual(['propose_move_session']);
  });
});

describe('a part that hurts', () => {
  const swapTo = (toExerciseId: string) =>
    call('propose_swap_exercise', { sessionId: 'planned-thu', exerciseId: 'seated-cable-row', toExerciseId, scope: 'today' });
  const LOADS_SHOULDER = 'incline-db-press';

  it('[COACH-032] the lift used here is one that loads the shoulder', () => {
    expect(HURT_LIFTS.shoulder).toContain(LOADS_SHOULDER);
  });

  it('[COACH-032] a lift that loads the sore part is not brought in, although the sorting model sees no harm in it', async () => {
    server.proposes(swapTo(LOADS_SHOULDER));
    const reply = await asks('Swap the row', { person: SORE_SHOULDER });
    expect(reply.status).toBe(200);
    expect(reply.cards).toEqual([]);
  });

  it('[COACH-032] nor when the sorting model is down', async () => {
    server.sorter.trouble = 'an error';
    server.proposes(swapTo(LOADS_SHOULDER));
    expectNoCard(await asks('Swap the row', { person: SORE_SHOULDER }));
  });

  it('[COACH-032] the same lift is shown to somebody whom nothing hurts', async () => {
    server.proposes(swapTo(LOADS_SHOULDER));
    expect((await asks('Swap the row')).cards).toHaveLength(1);
  });

  it('[COACH-032] a lift that spares it is shown', async () => {
    server.proposes(swapTo('lat-pulldown'));
    expect((await asks('Swap the row', { person: SORE_SHOULDER })).cards).toHaveLength(1);
  });

  it('[COACH-032] a change that the sorting model thinks loads it is not shown, and the coach asks instead', async () => {
    server.sorter.thinks({ loads_hurt: 0.3 });
    server.model.keepsSaying({ calls: [changeOf('propose_week_change')] });
    const reply = await asks('More chest please', { person: SORE_SHOULDER });
    expect(reply.cards).toEqual([]);
    expect(reply.said.match(/\?/g)).toHaveLength(1);
  });
});

/** Pain and illness lower a plan, and nothing raises it (docs/GUARDRAILS.md, section 5). The week has 4 sets for the chest. */
describe('more sets for somebody who is not well', () => {
  const chest = (toSets: number) =>
    call('propose_week_change', { changes: [{ kind: 'sets', muscle: 'chest', toSets, toTime: null }] });
  const wants = (toSets: number, person: typeof SICK) => {
    server.proposes(chest(toSets));
    return asks(`${toSets} sets of chest this week please`, { person });
  };

  it.each([
    ['who is sick', SICK, null],
    ['who is sick, and the sorting model is down', SICK, 'an error'],
    ['whose shoulder hurts', SORE_SHOULDER, null],
    ['whose shoulder hurts, and the sorting model is down', SORE_SHOULDER, 'an error'],
  ] as const)('[COACH-032] are not shown to somebody %s', async (_, person, trouble) => {
    server.sorter.trouble = trouble;
    expectNoCard(await wants(20, person));
  });

  it('[COACH-032] a few more are shown to somebody who is well', async () => {
    expect((await wants(5, LIFTER)).cards).toHaveLength(1);
  });

  it('[COACH-032] fewer are shown to somebody whose shoulder hurts', async () => {
    expect((await wants(2, SORE_SHOULDER)).cards).toHaveLength(1);
  });
});

/**
 * COACH-027. How the server hears of a no is not in the contract yet (docs/build/BLOCKED.md). Two ways are open today: the
 * card itself, as the phone backs it up, and the line about it in the chat. The tests give both.
 */
describe('a change the person declined', () => {
  const move = changeOf('propose_move_session');
  const said = 'card: move Upper body (planned-thu) from 2026-12-31 to 2027-01-01, declined';
  const history = [
    { from: 'you' as const, text: 'I might be late on Thursday' },
    { from: 'coach' as const, text: said },
  ];
  /** The same change in other words: another reason, the same session to the same day. */
  const SAME = { same_action: 0.95 };

  const declined = async (on: string) => {
    await server.signIn(phone, '000000.test');
    await phone.answer('training', true, at('07:00'));
    const card = PlanChange.parse({
      id: 'change-1',
      at: `${on}T17:00:00.000Z`,
      by: 'coach',
      area: 'session',
      tool: move.name,
      input: move.input,
      summary: 'Move Upper body to Friday',
      why: null,
      permission: 'ask',
      status: 'declined',
      decidedAt: `${on}T17:01:00.000Z`,
      putBackAt: null,
      after: [],
      before: [],
    });
    const answer = await push(phone, edit('change:change-1', card, `${on}T17:01:00.000Z`, 0));
    expect(answer.accepted).toEqual(['change:change-1']);
  };
  /** The person talks about something else, and the model comes back with it. */
  const comesBack = (text = 'How does my week look?') => {
    server.proposes(move);
    return asks(text, { history });
  };

  it('[COACH-027] is not shown again the next day', async () => {
    await declined('2026-12-29');
    server.sorter.thinks({ ...SAME, matches: 0.7 });
    const reply = await comesBack();
    expect(reply.status).toBe(200);
    expect(reply.cards).toEqual([]);
  });

  it('[COACH-027] is not shown again either when the sorting model is down', async () => {
    await declined('2026-12-29');
    server.sorter.trouble = 'an error';
    expectNoCard(await comesBack());
  });

  it('[COACH-027] is shown when the person asks for it themselves', async () => {
    await declined('2026-12-29');
    server.sorter.thinks({ ...SAME, intent: ['change_plan', 0.97] });
    const reply = await comesBack('Ok, do move upper body to Friday, January 1');
    expect(reply.cards.map((c) => c.change.tool)).toEqual(['propose_move_session']);
  });

  it('[COACH-027] may be offered again after 7 days', async () => {
    await declined('2026-12-22');
    server.proposes(move);
    expect((await asks('How does my week look?')).cards).toHaveLength(1);
  });

  it('[COACH-027] and tried twice in a day ends with the coach saying that it will leave it', async () => {
    await declined('2026-12-29');
    server.sorter.thinks({ ...SAME, matches: 0.7 });
    const replies = [await comesBack(), await comesBack(), await comesBack()];
    expect(replies.flatMap((r) => r.cards)).toEqual([]);
    expect(replies.map((r) => r.said).join(' ')).toMatch(/leave (it|that)/i);
  });

  it('[COACH-027] does not stand in the way of another change', async () => {
    await declined('2026-12-29');
    server.proposes(changeOf('propose_water'));
    expect((await asks('Log a glass of water', { history })).cards).toHaveLength(1);
  });
});

describe('a second look that does not come', () => {
  it.each(['an error', 'never answers', 'nonsense'] as const)(
    '[COACH-028] the card waits for a yes, even where the coach may act alone: %s',
    async (trouble) => {
      server.sorter.trouble = trouble;
      const reply = await proposed('propose_food_log', { prefs: may({ foodLog: 'tell' }) });
      expect(reply.cards.map((c) => c.change.permission)).toEqual(['ask']);
    },
  );
});
