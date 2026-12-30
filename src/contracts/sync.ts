import { z } from 'zod';

import { IsoTime } from './common';

/**
 * The owner's rule, December 29, 2026: last edit wins, per record, with the edit time and a version;
 * the server refuses stale writes. Pure, so the Worker and its tests run the same function.
 */
export const Change = z
  .object({
    /** "kind:id", or the kind alone when there is one per person. */
    id: z.string().min(1).max(200),
    deleted: z.boolean(),
    /** The record. Null when deleted. */
    body: z.unknown().nullable(),
    /** When the person made the edit, by the phone's clock. Missing from builds before release 1. */
    editedAt: IsoTime.optional(),
    /** The version this edit was made from. 0 = the phone made the record. */
    baseVersion: z.number().int().min(0).optional(),
  })
  .meta({ id: 'Change' });
export type Change = z.infer<typeof Change>;

export interface Stored {
  readonly version: number;
  readonly editedAt: string;
}

export type Verdict =
  | { readonly take: true; readonly version: number; readonly editedAt: string }
  /** Sent twice, for example because the first answer was lost. */
  | { readonly take: false; readonly why: 'same'; readonly version: number }
  | { readonly take: false; readonly why: 'stale'; readonly version: number };

/** A phone whose clock runs ahead must not win for ever: its edit time is cut to the server's. */
export const clampEdit = (editedAt: string | undefined, now: string) =>
  editedAt === undefined || editedAt > now ? now : editedAt;

export function judge(change: Pick<Change, 'editedAt' | 'baseVersion'>, stored: Stored | null, now: string): Verdict {
  const editedAt = clampEdit(change.editedAt, now);
  if (!stored) return { take: true, version: 1, editedAt };
  if (change.editedAt !== undefined && editedAt === stored.editedAt) return { take: false, why: 'same', version: stored.version };
  const made = change.baseVersion ?? stored.version;
  // Nobody wrote in between: accept, even if this phone's clock runs behind.
  if (made >= stored.version)
    return { take: true, version: stored.version + 1, editedAt: editedAt > stored.editedAt ? editedAt : stored.editedAt };
  return editedAt > stored.editedAt
    ? { take: true, version: stored.version + 1, editedAt }
    : { take: false, why: 'stale', version: stored.version };
}
