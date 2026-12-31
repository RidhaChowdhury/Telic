import type { ConsentKind } from '@/contracts/consent';
import type { Kind } from '@/contracts/records';

import { at } from './two-phones';

/**
 * One record of every kind that release 1 keeps, with the yes it needs. The yes is written out here and not read from
 * records.ts, so a wrong one there is seen. `mark` is a text that only this record holds, to look for in the database.
 */
export interface Sample {
  readonly kind: Kind;
  readonly id: string;
  readonly yes: ConsentKind;
  readonly mark: string;
  readonly body: object;
}

const DAY = '2026-12-30';
const plan = {
  key: 'squat',
  exerciseId: 'squat',
  name: 'Back squat',
  liftType: 'compound',
  equipment: 'barbell',
  lowerBody: true,
  sets: 3,
  repMin: 6,
  repMax: 8,
  stepKg: null,
  restSec: null,
  warmups: 1,
  superset: null,
};
const item = (key: string, name: string) => ({
  key,
  name,
  brand: null,
  servingLabel: '1 bowl',
  perServing: { kcal: 310, proteinG: 11, carbsG: 50, fatG: 7 },
  barcode: null,
});

const TRAINING: Omit<Sample, 'yes'>[] = [
  { kind: 'prefs', id: 'prefs', mark: 'tighten', body: { onSkippedWorkout: null, onMissedFood: 'tighten', snoozed: {} } },
  {
    kind: 'lifting',
    id: 'lifting',
    mark: 'warmupRestSec',
    body: {
      activeProgramId: null,
      seeded: true,
      askEffort: false,
      restSec: { compound: 180, 'two-muscle': 120, isolation: 90 },
      warmupRestSec: 60,
      sound: true,
      lockScreen: true,
      focusAlerts: false,
      bar: { lb: 45, kg: 20 },
      plates: { lb: [45, 25, 10, 5, 2.5], kg: [20, 10, 5, 2.5, 1.25] },
    },
  },
  {
    kind: 'sports',
    id: 'sports',
    mark: 'Bouldering',
    body: { sports: [{ id: 'climb', name: 'Bouldering', aim: null, fixedDays: [1, 3] }] },
  },
  { kind: 'setting', id: 'setting:units.weight', mark: 'units.weight', body: { value: 'lb' } },
  {
    kind: 'session',
    id: 'session:w1',
    mark: 'Easy evening run',
    body: {
      id: 'w1',
      kind: 'run',
      title: 'Easy evening run',
      day: DAY,
      startedAt: at('07:00'),
      endedAt: at('07:30'),
      run: { distanceKm: 5.2, durationSec: null },
      mobility: null,
      notes: '',
      exercises: [],
    },
  },
  {
    kind: 'set',
    id: 'set:w2.squat.0',
    mark: 'w2.squat.0',
    body: { id: 'w2.squat.0', sessionId: 'w2', exerciseKey: 'squat', order: 0, weightKg: 102.5, reps: 5, done: true },
  },
  { kind: 'routine', id: 'routine:legs', mark: 'Leg day', body: { id: 'legs', name: 'Leg day', exercises: [plan], order: 0 } },
  {
    kind: 'program',
    id: 'program:p1',
    mark: 'My week',
    body: { id: 'p1', name: 'My week', kind: 'rotation', days: ['legs', null], position: 0, lastDay: null, block: null },
  },
  {
    kind: 'exercise',
    id: 'exercise:own-1',
    mark: 'Belt squat',
    body: {
      id: 'own-1',
      name: 'Belt squat',
      liftType: 'compound',
      equipment: 'machine',
      lowerBody: true,
      primaryMuscles: ['quadriceps'],
      secondaryMuscles: [],
      custom: true,
    },
  },
  {
    kind: 'week',
    id: 'week',
    mark: 'Club night',
    body: {
      mode: 'cycle',
      days: [
        [
          {
            sportId: 'climb',
            title: 'Club night',
            style: null,
            minutes: 90,
            distanceKm: null,
            grade: null,
            routineId: null,
            fixed: true,
          },
        ],
        [],
      ],
    },
  },
  {
    kind: 'planned',
    id: 'planned:s1',
    mark: 'Long ride',
    body: {
      id: 's1',
      day: DAY,
      order: 0,
      sportId: 'ride',
      routineId: null,
      title: 'Long ride',
      minutes: 120,
      effort: 'easy',
      fixed: false,
      status: 'planned',
      offer: null,
    },
  },
  {
    kind: 'day_choice',
    id: `day_choice:${DAY}`,
    mark: 'plannedId',
    body: { day: DAY, sportId: 'ride', plannedId: null, pick: 'lighter', routineId: null, skipped: false },
  },
  {
    kind: 'reminder',
    id: 'reminder:r1',
    mark: 'Pack the shoes',
    body: { id: 'r1', text: 'Pack the shoes', day: DAY, time: '17:30', state: 'set' },
  },
  {
    kind: 'situation',
    id: 'situation:x1',
    mark: 'hurting',
    body: { id: 'x1', kind: 'hurting', from: DAY, until: null, detail: ['knee'], minutes: null },
  },
  {
    kind: 'change',
    id: 'change:c1',
    mark: 'One set fewer',
    body: {
      id: 'c1',
      at: at('08:00'),
      by: 'you',
      area: 'session',
      tool: null,
      input: null,
      summary: 'One set fewer',
      why: null,
      permission: 'ask',
      status: 'waiting',
      decidedAt: null,
      putBackAt: null,
      after: [],
      before: [],
    },
  },
  {
    kind: 'health_workout',
    id: 'health_workout:h1',
    mark: 'Test Watch',
    body: {
      id: 'h1',
      day: DAY,
      start: at('06:00'),
      end: at('06:40'),
      activity: 'climbing',
      minutes: 40,
      kcal: null,
      distanceKm: null,
      avgHr: null,
      source: 'Test Watch',
    },
  },
  {
    kind: 'coach_prefs',
    id: 'coach_prefs',
    mark: 'keepHistory',
    body: {
      enabled: false,
      instructions: [],
      memoryEnabled: true,
      may: { foodLog: 'ask', session: 'ask', week: 'ask', foodTarget: 'ask', reminders: 'ask', goal: 'ask' },
      see: { recovery: true, training: true, food: true, body: true, places: false, cycle: false, photos: false },
      tone: 'direct',
      length: 'short',
      numbers: true,
      reach: { enabled: true, maxPerDay: 2, morning: true, session: true, weekly: true, offTrack: true, food: false },
      keepHistory: '90d',
    },
  },
  {
    kind: 'coach_memory',
    id: 'coach_memory:m1',
    mark: 'Trains before work',
    body: {
      id: 'm1',
      kind: 'preference',
      text: 'Trains before work',
      from: 'said',
      messageId: null,
      createdAt: at('08:00'),
      lastUsedAt: null,
      until: null,
      status: 'live',
      replaces: null,
    },
  },
  {
    kind: 'coach_summary',
    id: 'coach_summary',
    mark: 'Talked about squats',
    body: { throughMessageId: 'msg1', text: 'Talked about squats', madeAt: at('08:00') },
  },
  {
    kind: 'coach_message',
    id: 'coach_message:msg1',
    mark: 'Can I move leg day',
    body: {
      id: 'msg1',
      at: at('08:00'),
      turnId: null,
      from: 'you',
      kind: 'text',
      text: 'Can I move leg day?',
      about: null,
      changeId: null,
      origin: 'typed',
      tier: null,
      status: 'sent',
    },
  },
];

const FOOD: Omit<Sample, 'yes'>[] = [
  {
    kind: 'food',
    id: 'food:f1',
    mark: 'Porridge',
    body: {
      id: 'f1',
      day: DAY,
      at: at('07:10'),
      meal: 'breakfast',
      item: item('quick:Porridge:310', 'Porridge'),
      quantity: 1.5,
      source: 'quick',
    },
  },
  {
    kind: 'own_food',
    id: 'own_food:soup',
    mark: 'Lentil soup',
    body: { id: 'soup', kind: 'food', item: { ...item('own:soup', 'Lentil soup'), mark: 'yours' } },
  },
  {
    kind: 'target',
    id: 'target',
    mark: 'restingKcal',
    body: {
      from: DAY,
      kcal: 2100,
      proteinG: 120,
      carbsG: 250,
      fatG: 70,
      adjustKcal: 0,
      basis: { sex: 'male', restingKcal: 1780 },
    },
  },
  { kind: 'water', id: 'water:d1', mark: '473.176', body: { id: 'd1', day: DAY, at: at('08:00'), ml: 473.176, vessel: null } },
  {
    kind: 'bottle',
    id: 'bottle:b1',
    mark: 'Blue flask',
    body: { id: 'b1', name: 'Blue flask', shape: 'flask', ml: 750, color: 'blue', catalogId: null },
  },
];

const RECOVERY: Omit<Sample, 'yes'>[] = [
  { kind: 'check', id: `check:${DAY}`, mark: 'viewedAt', body: { day: DAY, viewedAt: null, feel: 4, waterMl: 0 } },
  {
    kind: 'day',
    id: `day:${DAY}`,
    mark: 'restingHr',
    body: {
      day: DAY,
      score: 71,
      band: 'push',
      confidence: 'full',
      hrvMs: 62,
      hrvKind: 'sdnn',
      restingHr: 52,
      steps: 0,
      activeKcal: null,
      trainedMin: 0,
      load: null,
      kcal: null,
      proteinG: null,
      waterMl: null,
    },
  },
  {
    kind: 'night',
    id: `night:${DAY}`,
    mark: 'asleepMin',
    body: {
      day: DAY,
      start: '2026-12-29T22:30:00.000Z',
      end: at('06:30'),
      asleepMin: 450,
      inBedMin: 480,
      source: 'Test Watch',
      stages: [{ at: 0, min: 90, stage: 'core' }],
    },
  },
];

const BODY: Omit<Sample, 'yes'>[] = [
  {
    kind: 'profile',
    id: 'profile',
    mark: 'birthYear',
    body: {
      sex: 'female',
      birthYear: 1990,
      heightCm: 170,
      weightKg: 68.4,
      targetWeightKg: null,
      goal: 'maintain',
      intensity: 'steady',
      focus: 'general',
      activity: 'moderate',
      weightUnit: 'lb',
      workoutTime: null,
      notificationsPerDay: 0,
      waterTargetMl: 2500,
      noLossTargets: false,
    },
  },
  {
    kind: 'measure',
    id: 'measure:k1',
    mark: 'waist',
    body: { id: 'k1', kind: 'waist', day: DAY, at: at('07:00'), value: 81.5, source: 'typed' },
  },
  {
    kind: 'goal',
    id: 'goal:g1',
    mark: 'startWeightKg',
    body: {
      id: 'g1',
      direction: 'maintain',
      startedOn: DAY,
      endedOn: null,
      startWeightKg: 68.4,
      landKg: null,
      pace: null,
      watch: ['strength'],
      holds: false,
      better: [],
    },
  },
];

const PLACES: Omit<Sample, 'yes'>[] = [
  {
    kind: 'gym',
    id: 'gym:home',
    mark: 'Garage',
    body: {
      id: 'home',
      name: 'Garage',
      kind: 'home',
      listedId: null,
      unit: 'kg',
      usual: true,
      visitingUntil: null,
      facts: { len: null, lap: null, grade: null },
      bars: { barbell: 20, trap: 0, ez: 0 },
      plates: [{ size: 20, pairs: 2 }],
      dumbbells: null,
      pieces: [],
      spotPlates: [],
    },
  },
];

export const ONE_OF_EACH: readonly Sample[] = [
  ...TRAINING.map((s) => ({ ...s, yes: 'training' as const })),
  ...FOOD.map((s) => ({ ...s, yes: 'food' as const })),
  ...RECOVERY.map((s) => ({ ...s, yes: 'recovery' as const })),
  ...BODY.map((s) => ({ ...s, yes: 'body' as const })),
  ...PLACES.map((s) => ({ ...s, yes: 'places' as const })),
];
