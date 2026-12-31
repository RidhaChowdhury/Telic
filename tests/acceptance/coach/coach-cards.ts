import type { z } from 'zod';

import { PlanChange } from '@/contracts/entities/coach';
import { FoodEntry, WaterEntry } from '@/contracts/entities/food';
import { Reminder } from '@/contracts/entities/recovery';
import { PlannedSession } from '@/contracts/entities/training';

import { NOW } from '../data/server';

import { DONE, START, words, type Answer, type Event } from './coach-line';
import type { CoachPhone } from './coach-phone';

/** Changes the coach proposes to somebody made up, on Wednesday, December 30. The shapes are those of src/contracts. */
export const TODAY = '2026-12-30';
type Change = z.infer<typeof PlanChange>;
type Written = Change['after'][number];

const planned = (id: string, day: string, sportId: string, title: string) =>
  PlannedSession.parse({
    id,
    day,
    order: 0,
    sportId,
    routineId: null,
    title,
    minutes: 50,
    effort: 'moderate',
    fixed: false,
    status: 'planned',
    offer: null,
  });
/** Thursday and Friday of the plan. */
export const CLIMB = planned('p-climb', '2026-12-31', 'climb', 'Climb');
export const RUN = planned('p-run', '2027-01-01', 'run', 'Easy run');
const STRETCH = Reminder.parse({ id: 'r-stretch', text: 'Stretch', day: '2026-12-31', time: '18:00', state: 'set' });

const record = (kind: string, id: string, body: unknown): Written => ({ kind, id, body });

const change = (of: Pick<Change, 'id' | 'area' | 'tool' | 'input' | 'summary' | 'after' | 'before'>): Change =>
  PlanChange.parse({
    at: NOW,
    by: 'coach',
    why: null,
    permission: 'ask',
    status: 'waiting',
    decidedAt: null,
    putBackAt: null,
    ...of,
  });

/** The climb and the run change places, and a reminder comes with it: two records changed and one that is new. */
export const SWAP_DAYS = change({
  id: 'c-swap-days',
  area: 'session',
  tool: 'propose_move_session',
  input: { sessionId: CLIMB.id, toDay: RUN.day },
  summary: 'Climb on Friday, run on Thursday',
  after: [
    record('planned', CLIMB.id, { ...CLIMB, day: RUN.day }),
    record('planned', RUN.id, { ...RUN, day: CLIMB.day }),
    record('reminder', STRETCH.id, STRETCH),
  ],
  before: [record('planned', CLIMB.id, CLIMB), record('planned', RUN.id, RUN), record('reminder', STRETCH.id, null)],
});

const drink = WaterEntry.parse({ id: 'w-coach', day: TODAY, at: NOW, ml: 500, vessel: null });
export const WATER = change({
  id: 'c-water',
  area: 'foodLog',
  tool: 'propose_water',
  input: { ml: 500 },
  summary: 'Log 500 ml of water',
  after: [record('water', drink.id, drink)],
  before: [record('water', drink.id, null)],
});

const LUNCH = [
  ['Copper beans', 640, 41, 82, 15],
  ['Flat bread', 210, 7, 40, 2],
  ['Meadow yogurt', 130, 12, 9, 5],
] as const;
/** What is on a photo of a plate: three foods, none of them sure. */
export const PLATE = change({
  id: 'c-plate',
  area: 'foodLog',
  tool: 'propose_food_log',
  input: {
    day: TODAY,
    meal: 'lunch',
    items: LUNCH.map(([name, kcal, proteinG, carbsG, fatG]) => ({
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
  },
  summary: 'Log 3 foods to lunch',
  after: LUNCH.map(([name, kcal, proteinG, carbsG, fatG], i) =>
    record(
      'food',
      `f-plate-${i}`,
      FoodEntry.parse({
        id: `f-plate-${i}`,
        day: TODAY,
        at: NOW,
        meal: 'lunch',
        item: {
          key: `photo:plate-${i}`,
          name,
          brand: null,
          servingLabel: '1 serving',
          perServing: { kcal, proteinG, carbsG, fatG },
          barcode: null,
        },
        quantity: 1,
        source: 'photo',
        guess: { low: kcal - 60, high: kcal + 90 },
      }),
    ),
  ),
  before: LUNCH.map((_, i) => record('food', `f-plate-${i}`, null)),
});

/** "Here it is.", and then this card. Moving sessions has to be held, logging is a tap. */
export const cardEvent = (of: Change): Event => ({ type: 'card', change: of, hold: of.area !== 'foodLog' });
export const proposes = (...changes: Change[]): Answer => ({
  events: [START, ...words('Here it is.'), ...changes.map(cardEvent), DONE],
});

/** The person asks, and the coach proposes these. */
export async function proposed(phone: CoachPhone, ...changes: Change[]) {
  phone.line.next(proposes(...changes));
  await phone.in((chat) => chat.send('Can you change that for me?'));
}
