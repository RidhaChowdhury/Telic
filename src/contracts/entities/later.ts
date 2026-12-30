import { z } from 'zod';

import { DayKey, IsoTime, NoteText, RecordId, ShortText, list } from '../common';

/**
 * Records for updates after release 1. Drafted now so nothing already saved has to change.
 * No table, endpoint or permission question for these ships before its feature does.
 */

/** Held until a company, a clinician and a lawyer are in place. Never shown to the coach or Crew. */
export const Medicine = z
  .object({
    id: RecordId,
    name: ShortText,
    form: z.enum(['shot', 'pill']),
    every: z.enum(['day', 'week']),
    weekday: z.number().int().min(0).max(6).nullable(),
    startedOn: DayKey,
    stoppedOn: DayKey.nullable(),
  })
  .meta({ id: 'Medicine' });

/** The label's words are saved as written. No unit is ever converted. */
export const MedicineLog = z
  .object({
    id: RecordId,
    medicineId: RecordId.nullable(),
    day: DayKey,
    at: IsoTime,
    dose: ShortText.nullable(),
    spot: ShortText.nullable(),
    feels: list(ShortText, 10),
    note: NoteText.nullable(),
  })
  .meta({ id: 'MedicineLog' });

/** The picture itself is a file; this is its label. */
export const ProgressPhoto = z
  .object({ id: RecordId, day: DayKey, at: IsoTime, pose: z.enum(['front', 'side', 'back']), bytes: z.number().int().positive() })
  .meta({ id: 'ProgressPhoto' });

/** The drawn line of a recorded route, kept apart from its session so it can need its own yes. From run/SPEC.md. */
export const Route = z
  .object({
    /** The session's id. */
    id: RecordId,
    /** Encoded polyline, 5 decimals, simplified at 3 m. */
    line: z.string().max(20_000),
  })
  .meta({ id: 'Route' });
