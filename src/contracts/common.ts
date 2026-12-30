import { z } from 'zod';

/**
 * Building blocks for every contract. Rules:
 * - This folder imports `zod` and itself, nothing else. The app and the Worker both load it.
 * - Units are fixed and in the name: kg, cm, ml, km, m, sec, min, kcal, g. Convert only when showing a number.
 * - "Unknown" is `null`. A missing key means the record was written before the field existed.
 * - Lists are `list(...)`, so inferred types stay readonly like the ones in src/domain.
 */
export const list = <T extends z.ZodType>(item: T, max = 1000) => z.array(item).max(max).readonly();

/** The user's local calendar day. Never worked out from a UTC timestamp on the server. */
export const DayKey = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
  .meta({ id: 'DayKey', description: 'Local calendar day, YYYY-MM-DD', example: '2026-12-29' });

/** An instant. The app writes `Date.toISOString()`, so it always ends in Z and sorts as text. */
export const IsoTime = z.iso
  .datetime({ precision: 3 })
  .meta({ id: 'IsoTime', description: 'UTC instant with milliseconds', example: '2026-12-29T19:26:00.000Z' });

/** Local wall time. */
export const ClockTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .meta({ id: 'ClockTime', description: 'Local wall time, HH:MM', example: '17:30' });

/** Ids are made on the phone, so a record exists before it reaches a server. */
export const RecordId = z.string().min(1).max(160).regex(/^\S+$/).meta({ id: 'RecordId', example: 'mjr1k2v0a8x3q' });

export const ShortText = z.string().max(120);
export const NoteText = z.string().max(2000);
export const Kg = z.number().min(0).max(700);
export const Count = z.number().int().min(0);
export const Kcal = z.number().min(0).max(20000);
export const Grams = z.number().min(0).max(5000);
export const WeightUnit = z.enum(['lb', 'kg']);
export const Sex = z.enum(['male', 'female']);

/** An id from the sports table or the activity library, or "custom:<slug>" for one the person typed. */
export const SportId = z
  .string()
  .regex(/^(custom:)?[a-z0-9-]{2,40}$/)
  .meta({ id: 'SportId', example: 'climb' });

/** When a feature ships. Same names as acceptance.json. Everything after R1 is drafted so that saved data never has to be rewritten. */
export type Release = 'R1' | 'R1.1' | 'R1.2' | 'LATER' | 'HELD';
