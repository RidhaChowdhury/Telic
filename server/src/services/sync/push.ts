import type { Caller, D1Database } from '../../d1';

import { checkChange, type Asked, type Refused } from './check';
import { decide, type Decided } from './decide';
import { read, save } from './store';

/** Two phones of one person now and then write at the same moment. This often in a row is something else. */
const TRIES = 20;

/** Takes what a phone sends: the later edit of each record wins, and what does not count is handed back. */
export async function push(
  db: D1Database,
  who: Caller,
  changes: readonly unknown[],
  now: string,
): Promise<Omit<Decided, 'needs'>> {
  const checked = changes.map(checkChange);
  const asked = checked.filter((c): c is Asked => 'change' in c);
  const misshapen = checked.filter((c): c is Refused => 'reason' in c);
  for (let i = 0; i < TRIES; i++) {
    const held = await read(db, who.person, asked);
    const { needs, refused, ...taken } = decide(asked, held.draft, held.yes, now, () => crypto.randomUUID());
    const kept = new Set(taken.accepted);
    const removed = asked.filter((a) => a.change.deleted && kept.has(a.change.id)).map((a) => a.change.id);
    if (await save(db, who, held, needs, removed, now)) return { ...taken, refused: [...misshapen, ...refused] };
  }
  throw new Error('Somebody else kept writing');
}
