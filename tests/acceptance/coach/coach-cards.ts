import type { z } from 'zod';

import { COACH_TOOLS, type CoachToolName } from '@/contracts/coach/tools';
import { PlanChange } from '@/contracts/entities/coach';
import type { BodyOf } from '@/contracts/records';
import { PlannedSession } from '@/contracts/entities/training';

import { NOW } from '../data/server';

import { DONE, START, words, type Answer, type Event } from './coach-line';
import type { CoachPhone } from './coach-phone';

/**
 * Changes the coach proposes to somebody made up, on Wednesday, December 30. The server knows nothing of the person's
 * records, so a card says what is wanted, in `tool` and `input`, and comes with `after` and `before` empty. The phone works
 * both out (docs/specs/coach.md, 8.9; tests/acceptance/coach/coach-changes.test.ts holds the server to it).
 */
export const TODAY = '2026-12-30';
export type Change = z.infer<typeof PlanChange>;

export const planned = (over: Partial<BodyOf<'planned'>> & Pick<BodyOf<'planned'>, 'id' | 'day' | 'sportId' | 'title'>) =>
  PlannedSession.parse({
    order: 0,
    routineId: null,
    minutes: 50,
    effort: 'moderate',
    fixed: false,
    status: 'planned',
    offer: null,
    ...over,
  });
/** Thursday and Friday of the plan. */
export const CLIMB = planned({ id: 'p-climb', day: '2026-12-31', sportId: 'climb', title: 'Climb' });
export const RUN = planned({ id: 'p-run', day: '2027-01-01', sportId: 'run', title: 'Easy run' });

/** A card as the server sends it, before anybody decided. */
export const cardFor = (id: string, tool: CoachToolName, input: unknown, summary = 'A change to try'): Change =>
  PlanChange.parse({
    id,
    at: NOW,
    by: 'coach',
    area: (COACH_TOOLS[tool] as { area?: string }).area,
    tool,
    input,
    summary,
    why: null,
    permission: 'ask',
    status: 'waiting',
    decidedAt: null,
    putBackAt: null,
    after: [],
    before: [],
  });

/** The climb goes to the day of the run. */
export const MOVE = cardFor(
  'c-move',
  'propose_move_session',
  { sessionId: CLIMB.id, toDay: RUN.day },
  'Move Climb from Thursday to Friday',
);
export const WATER = cardFor('c-water', 'propose_water', { ml: 500 }, 'Log 500 ml of water');

const LUNCH = [
  ['Copper beans', 640, 41, 82, 15],
  ['Flat bread', 210, 7, 40, 2],
  ['Meadow yogurt', 130, 12, 9, 5],
] as const;
const plate = (foods: readonly (typeof LUNCH)[number][]) => ({
  day: TODAY,
  meal: 'lunch' as const,
  items: foods.map(([name, kcal, proteinG, carbsG, fatG]) => ({
    foodId: null,
    name,
    amount: 1,
    unit: 'serving',
    kcal,
    proteinG,
    carbsG,
    fatG,
    sure: false,
  })),
});
/** What is on a photo of a plate: three foods, none of them sure. */
export const PLATE = cardFor('c-plate', 'propose_food_log', plate(LUNCH), 'Log 3 foods to lunch');
/** The first of them alone. */
export const BEANS = cardFor('c-beans', 'propose_food_log', plate(LUNCH.slice(0, 1)), 'Log 1 food to lunch');
/** Two of them are fine, and of the third there is less than nothing. */
export const BROKEN_PLATE = cardFor(
  'c-broken-plate',
  'propose_food_log',
  { ...plate(LUNCH), items: plate(LUNCH).items.map((item, i) => (i === 2 ? { ...item, amount: -1, kcal: -130 } : item)) },
  'Log 3 foods to lunch',
);

/** "Here it is.", and then this card. What changes the plan has to be held, logging and a reminder are a tap. */
const byTap = ['foodLog', 'reminders', 'memory'];
export const cardEvent = (of: Change): Event => ({ type: 'card', change: of, hold: !byTap.includes(of.area) });
export const proposes = (...changes: Change[]): Answer => ({
  events: [START, ...words('Here it is.'), ...changes.map(cardEvent), DONE],
});

/** The person asks, and the coach proposes these. */
export async function proposed(phone: CoachPhone, ...changes: Change[]) {
  phone.line.next(proposes(...changes));
  await phone.in((chat) => chat.send('Can you change that for me?'));
}

/** Yes, with the button this card has. */
export const agreesTo = (phone: CoachPhone, card: Change) =>
  phone.in((chat) => (byTap.includes(card.area) ? chat.press(card.id) : chat.hold(card.id)));
