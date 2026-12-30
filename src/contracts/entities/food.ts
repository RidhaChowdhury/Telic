import { z } from 'zod';

import { DayKey, Grams, IsoTime, Kcal, RecordId, ShortText, list } from '../common';

export const Nutrients = z
  .object({
    kcal: Kcal,
    /** Null = the source did not say. Never shown as 0. */
    proteinG: Grams.nullable(),
    carbsG: Grams.nullable(),
    fatG: Grams.nullable(),
  })
  .meta({ id: 'Nutrients' });

export const FoodItem = z
  .object({
    /** Stable key: "off:<barcode>", "fdc:<id>", "own:<id>", "menu:<dish>", "photo:<id>" or "quick:<name>:<kcal>". */
    key: z.string().min(1).max(400),
    name: z.string().min(1).max(300),
    brand: z.string().max(300).nullable(),
    servingLabel: z.string().max(120),
    perServing: Nutrients,
    barcode: z.string().max(32).nullable(),
    /** Null or missing = nobody weighed a serving, so grams and ounces are not offered. */
    gramsPerServing: Grams.nullable().optional(),
    /** Where the numbers come from. Missing = a food database. */
    mark: z.enum(['confirmed', 'estimate', 'yours']).optional(),
    /** Filled in by the food index and the foods that ship with the app. */
    kind: z.enum(['basic', 'brand', 'dish']).optional(),
    source: z.enum(['usda', 'maker', 'chain', 'off']).optional(),
    /** Other words people type for it. */
    aka: list(z.string().max(60), 12).optional(),
    /** Servings usually eaten at once. */
    usual: z.number().positive().max(100).optional(),
    /** How often everyone logs it, 0 to 1. Used to order results. */
    popularity: z.number().min(0).max(1).optional(),
  })
  .meta({ id: 'FoodItem' });

export const Meal = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);
export const FoodSource = z.enum(['search', 'line', 'barcode', 'recent', 'quick', 'photo', 'label', 'own', 'menu', 'coach']);

/** A logged food keeps its own copy of the numbers, so a changed database never rewrites history. */
export const FoodEntry = z
  .object({
    id: RecordId,
    day: DayKey,
    at: IsoTime,
    meal: Meal,
    item: FoodItem,
    /** Number of servings. */
    quantity: z.number().min(0).max(1000),
    source: FoodSource,
    /** The unit it was typed in ("g", "oz"), so it reads back the way it was entered. */
    unit: z.string().max(20).optional(),
    /** Foods logged or dragged together share a group. */
    group: RecordId.optional(),
    /** Calories it could be, from a photo. Null once the person set the amount. */
    guess: z.object({ low: Kcal, high: Kcal }).nullable().optional(),
  })
  .meta({ id: 'FoodEntry' });

/** A food typed by hand, or a saved meal. */
export const OwnFood = z
  .object({
    id: RecordId,
    kind: z.enum(['food', 'meal']),
    item: FoodItem,
    /** kind = meal: what is in it, in servings. */
    parts: list(z.object({ item: FoodItem, quantity: z.number().min(0).max(1000) }), 50).optional(),
  })
  .meta({ id: 'OwnFood' });

/** One drink. Replaces the single waterMl counter on RecoveryCheck; the day's total is the sum. */
export const WaterEntry = z
  .object({ id: RecordId, day: DayKey, at: IsoTime, ml: z.number().min(1).max(20000), vessel: ShortText.nullable() })
  .meta({ id: 'WaterEntry' });

export const Bottle = z
  .object({
    id: RecordId,
    name: ShortText,
    shape: ShortText,
    ml: z.number().min(100).max(5000),
    color: ShortText,
    catalogId: ShortText.nullable(),
  })
  .meta({ id: 'Bottle' });
