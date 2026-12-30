import type { Stored } from '../../../../src/contracts/sync';

import type { OneSet } from './workout';

/** A record as the server holds it. */
export interface Held extends Stored {
  readonly id: string;
  readonly kind: string;
  /** Null when deleted. */
  readonly body: unknown;
}

/** What the server holds of a person, with the changes of one call laid over it. Nothing is stored before all are decided. */
export class Draft {
  private readonly rows = new Map<string, Held>();
  private readonly written = new Set<string>();
  /** Ids of the sets that are or were in a workout. */
  private readonly sets = new Map<string, Set<string>>();

  /** `floors`: per kind, the highest version that went with a no (forgetRefused in consents.ts). */
  constructor(
    held: Iterable<Held>,
    private readonly floors: ReadonlyMap<string, number>,
  ) {
    for (const row of held) this.lay(row);
  }

  get(id: string): Held | null {
    return this.rows.get(id) ?? null;
  }

  /** Whether something of this kind went with a no. Then the server may have had a record that it does not know now. */
  forgot(kind: string): boolean {
    return this.floors.has(kind);
  }

  /** The next version of a record. A phone may still have one from before a no, and must not take a new record for it. */
  put(row: Omit<Held, 'version'>): Held {
    // Also for a row that a no left alone because it was empty: `save` takes the numbers of a no as a sign that there was
    // one, and that number only rises when what goes is above it.
    const version = Math.max(this.get(row.id)?.version ?? 0, this.floors.get(row.kind) ?? 0) + 1;
    const next = { ...row, version };
    this.lay(next);
    this.written.add(row.id);
    return next;
  }

  setsOf(sessionId: string): OneSet[] {
    return [...(this.sets.get(sessionId) ?? [])]
      .map((id) => this.rows.get(id)?.body as OneSet | null)
      .filter((s): s is OneSet => s?.sessionId === sessionId)
      .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
  }

  changed(): Held[] {
    return [...this.written].map((id) => this.rows.get(id)!);
  }

  private lay(row: Held) {
    this.rows.set(row.id, row);
    if (row.kind !== 'set' || !row.body) return;
    const { sessionId } = row.body as OneSet;
    this.sets.set(sessionId, (this.sets.get(sessionId) ?? new Set()).add(row.id));
  }
}
