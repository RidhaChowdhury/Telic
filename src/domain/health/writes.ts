import type { z } from 'zod';

import type { BodyMeasure } from '@/contracts/entities/recovery';
import type { WaterEntry } from '@/contracts/entities/food';
import { entryNutrients, sameContent, type FoodEntry } from '@/domain/log';
import { appleTypesOf } from '@/domain/sports';

import { sportOf, type LoggedSession } from './oneSession';

/**
 * What goes from the log to Apple Health, and when: once when it is logged, again when it changes, and out again when it is
 * taken out. Where it ended up is not kept here. Health itself is asked, by the id each thing has there, so a restart or
 * another phone cannot write it twice.
 */
export interface Logged {
  readonly food: readonly FoodEntry[];
  readonly water: readonly z.infer<typeof WaterEntry>[];
  readonly weights: readonly z.infer<typeof BodyMeasure>[];
  readonly sessions: readonly LoggedSession[];
}

export type Amount = 'energy' | 'protein' | 'carbs' | 'fat' | 'water' | 'weight';
/** What one kind of entry can put in Health, so that everything of it is found again. */
export const AMOUNTS = {
  food: ['energy', 'protein', 'carbs', 'fat'],
  water: ['water'],
  measure: ['weight'],
} as const satisfies Record<string, readonly Amount[]>;

export interface EntryInHealth {
  readonly at: string;
  /** In kcal, g, ml and kg. A number nobody knows is not here, so Health never gets a 0 for it. */
  readonly amounts: Readonly<Partial<Record<Amount, number>>>;
  /** What the Health app shows beside a food. */
  readonly name?: string;
}
export interface WorkoutInHealth {
  /** The first of Apple's types for the sport. */
  readonly activity: string;
  readonly sportId: string;
  readonly start: string;
  readonly end: string;
  readonly distanceKm: number | null;
}
export type InHealth = EntryInHealth | WorkoutInHealth;

const ofFood = (e: FoodEntry): EntryInHealth => {
  const { kcal, proteinG, carbsG, fatG } = entryNutrients(e);
  const amounts = Object.entries({ energy: kcal, protein: proteinG, carbs: carbsG, fat: fatG }).filter(([, v]) => v !== null);
  return { at: e.at, amounts: Object.fromEntries(amounts) as EntryInHealth['amounts'], name: e.item.name };
};

/** A session that is not finished yet is not a workout yet. One from another app's export has no real time to save. */
const ofSession = (s: LoggedSession): WorkoutInHealth | null =>
  s.endedAt === null || s.importKey
    ? null
    : {
        activity: appleTypesOf(sportOf(s))[0],
        sportId: sportOf(s),
        start: s.startedAt,
        end: s.endedAt,
        distanceKm: s.run?.distanceKm ?? s.sport?.distanceKm ?? null,
      };

/** Everything of one kind by its id in the queue, "food:mjr1k2". Only what may go to Health. */
function idsIn(log: Logged, kind: keyof Logged): Map<string, { readonly entry: unknown; readonly inHealth: () => InHealth }> {
  switch (kind) {
    case 'food':
      return new Map(log.food.map((e) => [`food:${e.id}`, { entry: e, inHealth: () => ofFood(e) }]));
    case 'water':
      return new Map(
        // A day's total from before each drink was kept. Nobody drank it at one time.
        log.water.flatMap((e) =>
          e.id === `w${e.day}`
            ? []
            : [[`water:${e.id}`, { entry: e, inHealth: () => ({ at: e.at, amounts: { water: e.ml } }) }] as const],
        ),
      );
    case 'weights':
      return new Map(
        // What was read from Health is there already.
        log.weights.flatMap((e) =>
          e.kind === 'weight' && e.source === 'typed'
            ? [[`measure:${e.id}`, { entry: e, inHealth: () => ({ at: e.at, amounts: { weight: e.value } }) }] as const]
            : [],
        ),
      );
    case 'sessions':
      return new Map(
        log.sessions.flatMap((e) => {
          const workout = ofSession(e);
          return workout ? [[`session:${e.id}`, { entry: e, inHealth: () => workout }] as const] : [];
        }),
      );
  }
}
const KINDS = ['food', 'water', 'weights', 'sessions'] as const;

/** What one thing is in Health, as the log has it now. Null: it is not in the log any more. */
export function inHealth(log: Logged, id: string): InHealth | null {
  const kind = id.startsWith('measure:') ? 'weights' : id.startsWith('session:') ? 'sessions' : id.split(':')[0];
  return (
    idsIn(log, kind as keyof Logged)
      .get(id)
      ?.inHealth() ?? null
  );
}

/**
 * What waits to be put right in Health. `new`: Telic may add it. `change`: only what is in Health already is changed or taken
 * out. So an entry from before Telic could write, or one that another phone logged, is never added later.
 */
export type Waiting = Readonly<Record<string, 'new' | 'change'>>;

/**
 * What changed between two moments of the log. `loggedHere` says whether an entry that was not there before was logged on
 * this phone. The rest came from the server, and the phone it was logged on wrote it.
 */
export function changed(before: Logged, after: Logged, loggedHere: (id: string) => boolean): Waiting {
  const out: Record<string, 'new' | 'change'> = {};
  for (const kind of KINDS) {
    if (before[kind] === after[kind]) continue;
    const [was, is] = [idsIn(before, kind), idsIn(after, kind)];
    for (const [id, { entry, inHealth: now }] of is) {
      const old = was.get(id);
      if (!old) {
        if (loggedHere(id)) out[id] = 'new';
      } else if (old.entry !== entry && !sameContent(old.inHealth(), now())) out[id] = 'change';
    }
    for (const id of was.keys()) if (!is.has(id)) out[id] = 'change';
  }
  return out;
}

/** The two together. What Telic still has to add stays that, also when it changed since. */
export const alsoWaiting = (waiting: Waiting, more: Waiting): Waiting => ({
  ...waiting,
  ...Object.fromEntries(Object.entries(more).map(([id, how]) => [id, waiting[id] === 'new' ? 'new' : how])),
});

/** Health keeps numbers in units of its own, so what comes back can differ in the last digits. */
export const sameAmount = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
