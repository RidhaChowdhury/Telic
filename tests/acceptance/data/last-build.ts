import { PullResponse, PushResponse } from '@/contracts/api/payloads';

import type { Phone } from './server';

/**
 * The calls of the last build, as src/data/api.ts makes them: a change has an id, `deleted` and a body, and nothing
 * says when it was edited or from which version. Everything is read at once, without `since` and `limit`.
 */
export async function sendAsLastBuild(phone: Phone, records: Readonly<Record<string, unknown>>) {
  // Null: the person removed it.
  const changes = Object.entries(records).map(([id, body]) => ({ id, deleted: body === null, body }));
  const answer = await phone.send('POST', '/v1/entries', { changes });
  if (answer.status !== 200) throw new Error(`POST /v1/entries answered ${answer.status}: ${JSON.stringify(answer.body)}`);
  const { accepted, invalid = [] } = PushResponse.parse(answer.body);
  return { accepted, invalid };
}

type Entry = { readonly id: string; readonly body: unknown };

/** The last build adds every workout it is given to its list, so one that comes twice is there twice. */
function bodiesOnce(entries: readonly Entry[]): Record<string, unknown> {
  const ids = entries.map((e) => e.id);
  const twice = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (twice.length > 0) throw new Error(`Given back twice: ${twice.join(', ')}`);
  return Object.fromEntries(entries.map((e) => [e.id, e.body]));
}

export async function readAsLastBuild(phone: Phone) {
  const answer = await phone.send('GET', '/v1/entries');
  if (answer.status !== 200) throw new Error(`GET /v1/entries answered ${answer.status}: ${JSON.stringify(answer.body)}`);
  const { entries, deleted } = PullResponse.parse(answer.body);
  return { bodies: bodiesOnce(entries), deleted, text: JSON.stringify(answer.body) };
}

/** Everything, page after page, as a build from release 1 on reads it. */
export async function readAsNewBuild(phone: Phone) {
  const entries: Entry[] = [];
  const deleted: string[] = [];
  for (let since = '0', pages = 0; pages < 100; pages++) {
    const answer = await phone.send('GET', `/v1/entries?since=${encodeURIComponent(since)}&limit=500`);
    if (answer.status !== 200) throw new Error(`GET /v1/entries answered ${answer.status}: ${JSON.stringify(answer.body)}`);
    const page = PullResponse.parse(answer.body);
    entries.push(...page.entries);
    deleted.push(...(page.deleted ?? []));
    if (!page.more) return { bodies: bodiesOnce(entries), deleted };
    if (page.cursor === undefined) throw new Error('GET /v1/entries says there is more, but not from where');
    since = page.cursor;
  }
  throw new Error('GET /v1/entries never came to an end');
}

/**
 * A workout without the ids of its sets. The last build gives them none; the server may add them to what it gives back,
 * and that build keeps a field it does not know.
 */
export function withoutSetIds(workout: unknown): unknown {
  const { exercises, ...head } = workout as { exercises: { sets: { id?: string }[] }[] };
  return { ...head, exercises: exercises.map((e) => ({ ...e, sets: e.sets.map(({ id: _id, ...set }) => set) })) };
}
