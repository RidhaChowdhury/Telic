import type { z } from 'zod';

import type { Consent, ConsentKind } from '@/contracts/consent';

import { consentFor, hasYes, pendingChanges, syncableIds, yesAgain, type LogAction, type LogState } from './logStore';

/** An import can add thousands of records; the server takes 500 at a time. */
export const SYNC_BATCH = 200;

type ConsentRow = z.infer<typeof Consent>;

/** The calls a sync makes, so a test can stand in for the server. */
export interface SyncApi {
  /** Resolves with the answers the server holds now. `mayRegister`: may this phone make itself known for it? */
  putConsents: (consents: readonly ConsentRow[], mayRegister: boolean) => Promise<readonly ConsentRow[]>;
  /** The answers the server holds now, told nothing. */
  getConsents: () => Promise<readonly ConsentRow[]>;
  /** The id of every record the server knows, deleted ones too. */
  knownIds: () => Promise<readonly string[]>;
  pushChanges: (
    changes: readonly { id: string; deleted: boolean; body: unknown }[],
  ) => Promise<{ accepted: readonly string[]; invalid: readonly { id: string; reason: string }[] }>;
}

/** Brings back what the server keeps, before a yes: after it this phone sends all it has, and would write over the good copy. */
export async function runRestore(
  pull: () => Promise<readonly { id: string; body: unknown }[]>,
  dispatch: (a: LogAction) => void,
): Promise<'restored' | 'nothing' | 'failed'> {
  try {
    const entries = await pull();
    if (entries.length === 0) return 'nothing';
    dispatch({ type: 'restore', entries, at: new Date().toISOString() });
    return 'restored';
  } catch {
    return 'failed';
  }
}

/**
 * Sends what has a yes. Answers go first: records follow only once the server knows them. The state is
 * read again before every call, so a no given meanwhile stops the rest and a new change is picked up.
 * With nothing agreed and nothing taken back it makes no call at all.
 *
 * It asks first what was answered on the person's other phones: a no there deleted what this one had sent.
 */
export async function runSync(
  get: () => LogState,
  dispatch: (a: LogAction) => void,
  api: SyncApi,
  now: () => string = () => new Date().toISOString(),
): Promise<void> {
  /** Sent in this run, by revision. What the server refused waits for the next run instead of going round. */
  const tried = new Map<string, number | undefined>();
  const toldAgain = new Set<ConsentKind>();
  const learn = async (sent: Readonly<Record<string, number>>, answers: readonly ConsentRow[]) => {
    const again = yesAgain(get(), { sent, answers }).size > 0;
    dispatch({ type: 'consents/synced', sent, answers, ...(again ? { known: await api.knownIds() } : {}) });
  };
  const start = get();
  if (Object.keys(start.consentOutbox).length === 0 && Object.keys(start.consents).some((k) => hasYes(start, k as ConsentKind)))
    await learn({}, await api.getConsents());
  for (;;) {
    const s = get();
    const waiting = Object.keys(s.consentOutbox) as ConsentKind[];
    if (waiting.length > 0) {
      const rows = waiting.flatMap((kind) => {
        const answer = s.consents[kind];
        return answer ? [{ kind, ...answer }] : [];
      });
      const agreed = Object.keys(s.consents).some((k) => hasYes(s, k as ConsentKind));
      await learn(s.consentOutbox, await api.putConsents(rows, agreed));
      continue;
    }

    const ids = syncableIds(s)
      .filter((id) => tried.get(id) !== s.outbox[id])
      .slice(0, SYNC_BATCH);
    if (ids.length === 0) return;
    const { accepted, invalid } = await api.pushChanges(pendingChanges(s, ids));
    for (const id of ids) tried.set(id, s.outbox[id]);

    const taken = new Set(accepted);
    const sent = Object.fromEntries(Object.entries(s.outbox).filter(([id]) => taken.has(id)));
    if (Object.keys(sent).length > 0) dispatch({ type: 'synced', sent, at: now() });

    const unknown = new Set(
      invalid.flatMap(({ id, reason }) => {
        const kind = reason === 'no_consent' ? consentFor(id) : null;
        return kind && !toldAgain.has(kind) ? [kind] : [];
      }),
    );
    unknown.forEach((k) => toldAgain.add(k));
    if (unknown.size > 0) dispatch({ type: 'consents/again', kinds: [...unknown] });
  }
}
