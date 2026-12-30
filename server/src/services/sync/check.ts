import type { z } from 'zod';

import type { PushResponse } from '../../../../src/contracts/api/payloads';
import { WorkoutSession } from '../../../../src/contracts/entities/training';
import { KINDS, readSyncId, RECORDS, type Kind } from '../../../../src/contracts/records';
import { isWhole } from '../../../../src/contracts/sessionParts';
import { Change } from '../../../../src/contracts/sync';
import { fieldOf } from '../../http';

import type { WholeWorkout } from './workout';

const MAX_RECORD_BYTES = 64 * 1024;

/** The rest of RECORDS waits for its release. */
const TAKEN: ReadonlySet<Kind> = new Set(KINDS.filter((k) => RECORDS[k].release === 'R1'));

/** Where a safety rule speaks, and not only the shape. The rules are in the contracts of these two. */
const SAFETY: Partial<Record<Kind, string>> = { target: 'kcal', goal: 'pace' };

export type Refused = NonNullable<z.infer<typeof PushResponse>['invalid']>[number];

/** A change that has the shape of its contract. */
export interface Asked {
  readonly change: Change;
  readonly kind: Kind;
  /**
   * Builds before release 1 know a workout only with its sets inside, and so what they say is about all of it: these
   * sets and no others. Null when they removed it. They send no edit time, which is how they are known: a newer build
   * may send a session without lifts, and that says nothing about sets.
   */
  readonly whole?: WholeWorkout | null;
}

export function checkChange(raw: unknown): Asked | Refused {
  const parsed = Change.safeParse(raw);
  if (!parsed.success) {
    const id = (raw as { id?: unknown } | null)?.id;
    return { id: typeof id === 'string' ? id.slice(0, 200) : '', reason: 'bad_body', field: fieldOf(parsed.error) };
  }
  const change = parsed.data;
  const { id, body } = change;
  const kind = readSyncId(id)?.kind;
  if (!kind || !TAKEN.has(kind)) return { id, reason: 'unknown_kind', field: null };
  const fromOldBuild = kind === 'session' && change.editedAt === undefined;
  if (change.deleted) return fromOldBuild ? { change, kind, whole: null } : { change, kind };

  if (new TextEncoder().encode(JSON.stringify(body ?? null)).byteLength > MAX_RECORD_BYTES)
    return { id, reason: 'too_large', field: null };
  const whole = fromOldBuild && isWhole(body) ? body : undefined;
  // Only checked, never cleaned: a field that a newer app wrote is kept (docs/SCHEMA.md, section 1).
  const good = (whole ? WorkoutSession : (RECORDS[kind].schema as z.ZodType)).safeParse(body);
  if (good.success) return whole ? { change, kind, whole } : { change, kind };
  const unsafe = good.error.issues.some((i) => i.code === 'custom' && i.path[0] === SAFETY[kind]);
  return { id, reason: unsafe ? 'unsafe' : 'bad_body', field: fieldOf(good.error) };
}
