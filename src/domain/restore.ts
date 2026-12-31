import { z } from 'zod';

import { readSyncId, type Kind } from '@/contracts/records';

/** Putting a restore together from the pages the server gives. */

export interface RestoreEntry {
  readonly id: string;
  readonly body: unknown;
  readonly updatedAt: string;
  readonly version?: number;
}
export interface RestorePage {
  readonly entries: readonly RestoreEntry[];
  readonly deleted: readonly string[];
  readonly cursor: string | null;
  readonly more: boolean;
}

export const NOTHING_READ: RestorePage = { entries: [], deleted: [], cursor: '0', more: true };

/** The next page on top of what was read before: each record once, as the latest page has it. */
export function joinPages(read: RestorePage, page: RestorePage): RestorePage {
  const entries = new Map(read.entries.map((e) => [e.id, e]));
  const deleted = new Set(read.deleted);
  for (const id of page.deleted) {
    entries.delete(id);
    deleted.add(id);
  }
  for (const e of page.entries) {
    deleted.delete(e.id);
    entries.set(e.id, e);
  }
  return { entries: [...entries.values()], deleted: [...deleted], cursor: page.cursor, more: page.more };
}

const text = z.string();
const named = z.looseObject({ id: text });
/**
 * What the app cannot do without in a record of a kind it shows. Deliberately little: a backup of an older app may lack
 * fields that newer ones have, and dropping such a record would lose it.
 */
const NEEDS: Partial<Record<Kind, z.ZodType>> = {
  food: z.looseObject({ id: text, day: text, at: text, item: z.looseObject({}) }),
  water: z.looseObject({ id: text, day: text, at: text, ml: z.number() }),
  session: z.looseObject({ id: text, day: text, startedAt: text, exercises: z.array(z.unknown()) }),
  set: z.looseObject({ id: text, sessionId: text, exerciseKey: text }),
  check: z.looseObject({ day: text }),
  routine: named,
  program: named,
  exercise: named,
};

/** False for a record that would break the screens that show it. A kind only a newer app knows is kept as it is. */
export function canRestore({ id, body }: RestoreEntry): boolean {
  const read = readSyncId(id);
  if (!read) return true;
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return false;
  return NEEDS[read.kind]?.safeParse(body).success ?? true;
}
