import type { z } from 'zod';

import type { Consent, ConsentKind } from '@/contracts/consent';
import { KINDS, RECORDS } from '@/contracts/records';
import { clearProgress, keepPage, readProgress } from '@/data/restoreProgress';
import { canRestore, joinPages, NOTHING_READ } from '@/domain/restore';

import {
  consentFor,
  hasYes,
  pendingChanges,
  syncableIds,
  unsentIds,
  yesAgain,
  type LogAction,
  type LogState,
  type Mark,
  type Page,
  type Pending,
  type Pushed,
} from './logStore';

/** An import can add thousands of records; the server takes 500 at a time. */
export const SYNC_BATCH = 200;

type ConsentRow = z.infer<typeof Consent>;

/** A page of what the server holds after a place, oldest first. `more`: ask again from its cursor. */
export type Pull = (since: string) => Promise<Page & { readonly more: boolean }>;

/** The calls a sync makes, so a test can stand in for the server. */
export interface SyncApi {
  /** Resolves with the answers the server holds now. `mayRegister`: may this phone make itself known for it? */
  putConsents: (consents: readonly ConsentRow[], mayRegister: boolean) => Promise<readonly ConsentRow[]>;
  /** The answers the server holds now, told nothing. */
  getConsents: () => Promise<readonly ConsentRow[]>;
  pullEntries: Pull;
  pushChanges: (changes: readonly Pending[]) => Promise<Omit<Pushed, 'sent'>>;
}

const FROM_THE_START = '0';

/** Everything the server holds, in as many pages as it takes. */
async function readAll(pull: Pull): Promise<Page> {
  let all = NOTHING_READ;
  while (all.more) all = joinPages(all, await pull(all.cursor ?? FROM_THE_START));
  return { entries: all.entries, deleted: all.deleted, cursor: all.cursor };
}

/**
 * Brings back what the server keeps, before a yes: so the person sees what they had, and only what differs is sent.
 * It reaches the log in one piece, once all of it was read. Until then the pages are kept, and the next try goes on there.
 */
export async function runRestore(pull: Pull, dispatch: (a: LogAction) => void): Promise<'restored' | 'nothing' | 'failed'> {
  let resumed = false;
  try {
    let { read: all, pages } = await readProgress();
    resumed = pages > 0;
    while (all.more) {
      const page = await pull(all.cursor ?? FROM_THE_START);
      all = joinPages(all, page);
      if (page.more) await keepPage(pages++, page);
    }
    const held = { entries: all.entries.filter(canRestore), deleted: all.deleted, cursor: all.cursor };
    if (held.entries.length > 0 || held.deleted.length > 0)
      dispatch({ type: 'restore', held, at: new Date().toISOString() });
    await clearProgress();
    return held.entries.length > 0 ? 'restored' : 'nothing';
  } catch (error) {
    // The server does not know the place any more, so the next try starts at the beginning.
    if (resumed && error instanceof Error && error.message.endsWith(' 400')) await clearProgress();
    return 'failed';
  }
}

/**
 * Reads what is new on the server, then sends what has a yes. Answers go first: records follow only once the server
 * knows them. The state is read again before every call, so a no given meanwhile stops the rest and a new change is
 * picked up. With nothing agreed and nothing taken back it makes no call at all.
 *
 * It asks first what was answered on the person's other phones: a no there deleted what this one had sent.
 */
export async function runSync(
  get: () => LogState,
  dispatch: (a: LogAction) => void,
  api: SyncApi,
  now: () => string = () => new Date().toISOString(),
): Promise<void> {
  /** Sent in this run, by the edit. What the server did not take waits for the next run instead of going round. */
  const tried = new Map<string, Mark | undefined>();
  const toldAgain = new Set<ConsentKind>();
  const agreed = () => {
    const s = get();
    return Object.keys(s.consents).some((k) => hasYes(s, k as ConsentKind));
  };
  const waitingAnswers = () => Object.keys(get().consentOutbox) as ConsentKind[];
  // A yes to photos or to the coach backs nothing up, so it is no reason to read the backup or to say there is one.
  const backsUp = () => {
    const s = get();
    return KINDS.some((k) => hasYes(s, RECORDS[k].consent));
  };

  const learn = async (sent: Readonly<Record<string, number>>, answers: readonly ConsentRow[]) => {
    const again = yesAgain(get(), { sent, answers }).size > 0;
    dispatch({ type: 'consents/synced', sent, answers, ...(again ? { held: await readAll(api.pullEntries) } : {}) });
  };
  const tellAnswers = async () => {
    for (let waiting = waitingAnswers(); waiting.length > 0; waiting = waitingAnswers()) {
      const s = get();
      const rows = waiting.flatMap((kind) => {
        const answer = s.consents[kind];
        return answer ? [{ kind, ...answer }] : [];
      });
      await learn(s.consentOutbox, await api.putConsents(rows, agreed()));
    }
  };
  const read = async () => {
    for (let more = true; more && backsUp();) {
      const page = await api.pullEntries(get().cursor ?? FROM_THE_START);
      // Taken back while it was on its way: this phone stopped listening too.
      if (!backsUp()) return;
      dispatch({ type: 'pulled', page });
      // A workout that came back sends the reading to the start, for its sets.
      more = page.more || get().cursor === null;
    }
  };

  if (waitingAnswers().length === 0 && agreed()) await learn({}, await api.getConsents());
  await tellAnswers();
  await read();
  let readAgain = false;
  for (;;) {
    await tellAnswers();
    if (get().cursor === null || readAgain) await read();
    const s = get();
    const ids = unsentIds(s)
      .filter((id) => tried.get(id) !== s.marks[id])
      .slice(0, SYNC_BATCH);
    if (ids.length === 0) break;
    const changes = pendingChanges(s, ids);
    const answer = await api.pushChanges(changes);
    // Another phone wrote just before this. Or an edit lies ahead of this phone's clock, and the server may have cut its time.
    readAgain = answer.stale.length > 0 || changes.some((c) => c.editedAt > now());
    const sent = changes.map(({ id, body }) => ({ id, body, mark: s.marks[id]! }));
    for (const id of ids) tried.set(id, s.marks[id]);
    dispatch({ type: 'synced', sent, ...answer, at: now() });

    const unknown = new Set(
      answer.invalid.flatMap(({ id, reason }) => {
        const kind = reason === 'no_consent' ? consentFor(id) : null;
        return kind && !toldAgain.has(kind) ? [kind] : [];
      }),
    );
    unknown.forEach((k) => toldAgain.add(k));
    if (unknown.size > 0) dispatch({ type: 'consents/again', kinds: [...unknown] });
  }
  if (backsUp() && syncableIds(get()).length === 0) dispatch({ type: 'synced', at: now() });
}
