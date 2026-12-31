import { isKind, readSyncId, RECORDS } from '../../../src/contracts/records';
import { json, refuse } from '../http';
import type { Routes } from '../router';
import { deleteKind } from '../services/deletion/kind';
import { everything, pageSince } from '../services/sync/pull';
import { push } from '../services/sync/push';

type Handler<K extends keyof Routes> = NonNullable<Routes[K]>;

const PAGE = 500;

export const postEntries: Handler<'POST /v1/entries'> = async ({ env, request, who, body, now }) => {
  const { accepted, versions, stale, refused } = await push(env.DB, who, body.changes, now);
  // The app before release 1 reads only `accepted`, and shows any 200 as "Last backup, now". It must not say that
  // when nothing was kept. It holds on to what was refused and asks again.
  const missing = refused.find((i) => i.reason === 'no_consent');
  const kind = missing && readSyncId(missing.id)?.kind;
  if (kind && accepted.length === 0 && !request.headers.has('X-Telic-App'))
    return refuse('consent_required', 'This app version cannot ask for the yes', { consent: RECORDS[kind].consent });
  return json({ accepted, versions, stale, invalid: refused });
};

export const getEntries: Handler<'GET /v1/entries'> = async ({ env, who, query }) => {
  const { since = '0', limit = PAGE } = query;
  if (query.since === undefined && query.limit === undefined) return json(await everything(env.DB, who.person));
  if (!/^\d{1,15}$/.test(since)) return refuse('bad_request', 'Not a cursor', { field: 'since' });
  return json(await pageSince(env.DB, who.person, Number(since), limit));
};

export const deleteEntries: Handler<'DELETE /v1/entries'> = async ({ env, who, query, now }) => {
  if (!isKind(query.kind)) return refuse('bad_request', 'Not a kind of record', { field: 'kind' });
  await deleteKind(env.DB, who, query.kind, now);
  return new Response(null, { status: 204 });
};
