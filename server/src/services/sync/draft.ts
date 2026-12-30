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

  constructor(held: Iterable<Held>) {
    for (const row of held) this.lay(row);
  }

  get(id: string): Held | null {
    return this.rows.get(id) ?? null;
  }

  put(row: Held) {
    this.lay(row);
    this.written.add(row.id);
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
