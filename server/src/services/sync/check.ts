import type { z } from 'zod';

import type { PushResponse } from '../../../../src/contracts/api/payloads';
import type { ConsentKind } from '../../../../src/contracts/consent';
import type { PlanChange as PlanChangeShape } from '../../../../src/contracts/entities/coach';
import { WorkoutSession } from '../../../../src/contracts/entities/training';
import { isKind, KINDS, readSyncId, RECORDS, type Kind } from '../../../../src/contracts/records';
import { isWhole } from '../../../../src/contracts/sessionParts';
import { Change } from '../../../../src/contracts/sync';
import { fieldOf } from '../../http';

import type { WholeWorkout } from './workout';

type PlanChange = z.infer<typeof PlanChangeShape>;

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
  /** The yeses it takes to store this, each with the field that asks for it. Null is the record itself. */
  readonly needs: ReadonlyMap<ConsentKind, string | null>;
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
  const asked: Asked = { change, kind, needs: new Map([[RECORDS[kind].consent, null]]) };
  if (change.deleted) return fromOldBuild ? { ...asked, whole: null } : asked;

  if (new TextEncoder().encode(JSON.stringify(body ?? null)).byteLength > MAX_RECORD_BYTES)
    return { id, reason: 'too_large', field: null };
  const whole = fromOldBuild && isWhole(body) ? body : undefined;
  // Only checked, never cleaned: a field that a newer app wrote is kept (docs/SCHEMA.md, section 1).
  const good = (whole ? WorkoutSession : (RECORDS[kind].schema as z.ZodType)).safeParse(body);
  if (!good.success) return { id, reason: isUnsafe(kind, good.error) ? 'unsafe' : 'bad_body', field: fieldOf(good.error) };
  if (kind === 'change') return withCarried(asked, body as PlanChange);
  return whole ? { ...asked, whole } : asked;
}

const isUnsafe = (kind: Kind, error: z.ZodError) => error.issues.some((i) => i.code === 'custom' && i.path[0] === SAFETY[kind]);

/**
 * A change to the plan has whole records inside, as they were and as they become. Each is held to what it would be held
 * to by itself, its yes too. Or a weight could be stored under the yes for training.
 */
function withCarried(asked: Asked, body: PlanChange): Asked | Refused {
  const { id } = asked.change;
  const needs = new Map(asked.needs);
  for (const side of ['after', 'before'] as const)
    for (const [i, { kind, body: record }] of body[side].entries()) {
      const at = `${side}.${i}`;
      // One change does not change another. Inside it, more records could hide.
      if (!isKind(kind) || !TAKEN.has(kind) || kind === 'change') return { id, reason: 'unknown_kind', field: `${at}.kind` };
      const good = record === null ? null : (RECORDS[kind].schema as z.ZodType).safeParse(record);
      if (good?.error)
        return { id, reason: isUnsafe(kind, good.error) ? 'unsafe' : 'bad_body', field: `${at}.body.${fieldOf(good.error)}` };
      const { consent } = RECORDS[kind];
      if (!needs.has(consent)) needs.set(consent, `${at}.kind`);
    }
  return { ...asked, needs };
}
