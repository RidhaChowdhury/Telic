import type { ConsentKind } from '@/contracts/consent';
import type { FoodItem, WorkoutSession } from '@/domain/log';
import { DEFAULT_LIFTING, planFor, type Exercise } from '@/domain/lifting/types';
import { EMPTY_LOG, logReducer, type LogAction, type LogState } from '@/state/logStore';

/** One invented person's day, for DATA-001, 004, 005, 008 and 011. */
export const DAY = '2026-12-30';
/** A time on December 30. The clock of these tests stands at 18:00. */
export const at = (clock: string) => `${DAY}T${clock}:00.000Z`;

/** The four rows of the backup screen. */
export const BACKUP = ['training', 'food', 'recovery', 'body'] as const satisfies readonly ConsentKind[];

export const oats: FoodItem = {
  key: 'oats',
  name: 'Overnight oats',
  brand: null,
  servingLabel: '1 bowl',
  perServing: { kcal: 310, proteinG: 12, carbsG: null, fatG: null },
  barcode: null,
};

export const workout: WorkoutSession = {
  id: 'legs-1',
  kind: 'lift',
  title: 'Legs',
  day: DAY,
  startedAt: at('07:00'),
  endedAt: at('07:50'),
  exercises: [
    {
      name: 'Back squat',
      sets: [
        { weightKg: 102.5, reps: 5, done: true },
        { weightKg: 105, reps: 4, done: true },
      ],
    },
  ],
  run: null,
  mobility: null,
  notes: '',
};

export const eat = (id: string, clock: string, item: FoodItem = oats): LogAction => ({
  type: 'food/add',
  entry: { id, day: DAY, at: at(clock), meal: 'breakfast', item, quantity: 2, source: 'search' },
});
export const drink = (id: string, clock: string, ml = 473.176): LogAction => ({
  type: 'water/add',
  entry: { id, day: DAY, at: at(clock), ml, vessel: null },
});

/** An exercise of the person's own. */
const press: Exercise = {
  id: 'own-press',
  name: 'Landmine press',
  liftType: 'compound',
  equipment: 'barbell',
  lowerBody: false,
  primaryMuscles: ['shoulders'],
  secondaryMuscles: [],
  custom: true,
};

/** Two drinks, one food, one workout, one recovery check, a goal and a weight. */
export const DAY_ACTIONS: readonly LogAction[] = [
  drink('drink-1', '08:00'),
  drink('drink-2', '10:00', 250),
  eat('oats-1', '08:05'),
  { type: 'session/put', session: workout },
  { type: 'check/put', check: { day: DAY, viewedAt: null, feel: 4, waterMl: 0 } },
  { type: 'profile', patch: { goal: 'gain', weightKg: 81.4 } },
];

/** What somebody sets up besides a day: a routine, a program, an exercise of their own, and what they chose. */
export const PLAN_ACTIONS: readonly LogAction[] = [
  { type: 'exercise/put', exercise: press },
  { type: 'routine/put', routine: { id: 'push-1', name: 'Pushing day', order: 0, exercises: [planFor(press, 'k1')] } },
  {
    type: 'program/put',
    program: {
      id: 'spring-1',
      name: 'Spring plan',
      kind: 'rotation',
      days: ['push-1', null],
      position: 0,
      lastDay: null,
      block: null,
    },
  },
  { type: 'prefs', prefs: { onSkippedWorkout: 'adjust', onMissedFood: 'let-go', snoozed: {} } },
  { type: 'lifting', patch: { restSec: { ...DEFAULT_LIFTING.restSec, compound: 205 } } },
];

/** The day, on top of what is there. */
export const aDay = (start: LogState = EMPTY_LOG): LogState => DAY_ACTIONS.reduce(logReducer, start);
