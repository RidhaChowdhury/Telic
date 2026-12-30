import { Change } from '../../src/contracts/sync';
import { checkBody, readSyncId, RECORDS, type Kind } from '../../src/contracts/records';

import { PHONES, type Caller, type D1Database, type D1PreparedStatement } from './d1';
import { json, parseJson, refuse } from './http';

const MAX_CHANGES = 500;
const MAX_RECORD_BYTES = 64 * 1024;
/** The kinds the server keeps. Medicine and the rest of RECORDS are left out until there is a table and a yes for them. */
const TAKEN: ReadonlySet<Kind> = new Set<Kind>([
  'profile',
  'prefs',
  'food',
  'session',
  'check',
  'routine',
  'program',
  'exercise',
  'lifting',
  'water',
]);

interface Invalid {
  readonly id: string;
  readonly reason: 'unknown_kind' | 'too_large' | 'bad_body' | 'no_consent';
  readonly field: string | null;
}

export async function putEntries(db: D1Database, text: string, who: Caller, now: string, oldApp: boolean): Promise<Response> {
  const parsed = parseJson(text);
  const sent = parsed.ok ? (parsed.value as { changes?: unknown } | null)?.changes : undefined;
  if (!Array.isArray(sent) || sent.length > MAX_CHANGES)
    return refuse('bad_request', 'Not a list of up to 500 changes', { field: 'changes' });

  const invalid: Invalid[] = [];
  const asked: { id: string; kind: Kind; deleted: boolean; statements: D1PreparedStatement[] }[] = [];
  for (const raw of sent as unknown[]) {
    const change = Change.safeParse(raw);
    if (!change.success) {
      const id = (raw as { id?: unknown } | null)?.id;
      invalid.push({
        id: typeof id === 'string' ? id.slice(0, 200) : '',
        reason: 'bad_body',
        field: change.error.issues[0]?.path.map(String).join('.') ?? null,
      });
      continue;
    }
    const { id, deleted, body } = change.data;
    const kind = readSyncId(id)?.kind;
    if (!kind || !TAKEN.has(kind)) {
      invalid.push({ id, reason: 'unknown_kind', field: null });
      continue;
    }
    if (deleted) {
      // Taking something away needs no yes, and leaves nothing behind that was not there.
      asked.push({
        id,
        kind,
        deleted,
        statements: [
          db
            .prepare(`UPDATE entries SET body = NULL, deleted = 1, updated_at = ?2 WHERE id = ?3 AND device_id IN (${PHONES})`)
            .bind(who.person, now, id),
          // The copy migration 0002 made of it. Nothing reads that yet, but it must not outlive the delete.
          db
            .prepare(
              'UPDATE records SET body = NULL, deleted = 1, edited_at = ?2, received_at = ?2 WHERE person_id = ?1 AND id = ?3',
            )
            .bind(who.person, now, id),
        ],
      });
      continue;
    }
    // Older kinds are kept as they came, as today: S2-02 checks them, once sets are records of their own.
    const good = kind === 'water' ? checkBody(kind, body) : { ok: body !== null && body !== undefined, field: 'body' };
    if (!good.ok) {
      invalid.push({ id, reason: 'bad_body', field: good.field });
      continue;
    }
    const saved = JSON.stringify(body);
    if (new TextEncoder().encode(saved).byteLength > MAX_RECORD_BYTES) {
      invalid.push({ id, reason: 'too_large', field: null });
      continue;
    }
    // The yes is looked up in the same statement that stores, so a no that arrives meanwhile still counts.
    asked.push({
      id,
      kind,
      deleted,
      statements: [
        db
          .prepare(
            `INSERT INTO entries (device_id, id, kind, body, deleted, updated_at)
             SELECT ?1, ?2, ?3, ?4, 0, ?5 WHERE EXISTS (SELECT 1 FROM consents WHERE person_id = ?6 AND kind = ?7 AND granted = 1)
             ON CONFLICT (device_id, id) DO UPDATE SET body = excluded.body, deleted = excluded.deleted, updated_at = excluded.updated_at`,
          )
          .bind(who.device, id, kind, saved, now, who.person, RECORDS[kind].consent),
      ],
    });
  }

  const [answers] = asked.length
    ? await db.batch<{ kind: string }>([
        db.prepare('SELECT kind FROM consents WHERE person_id = ? AND granted = 1').bind(who.person),
        ...asked.flatMap((a) => a.statements),
      ])
    : [];
  const yes = new Set(answers?.results.map((r) => r.kind));
  const accepted: string[] = [];
  for (const a of asked) {
    if (a.deleted || yes.has(RECORDS[a.kind].consent)) accepted.push(a.id);
    else invalid.push({ id: a.id, reason: 'no_consent', field: null });
  }
  // The app before release 1 reads only `accepted`, and shows any 200 as "Last backup, now". It must not say that
  // when nothing was kept. It holds on to what was refused and asks again.
  const missing = invalid.find((i) => i.reason === 'no_consent');
  if (oldApp && missing && accepted.length === 0) {
    const kind = readSyncId(missing.id)?.kind;
    return refuse('consent_required', 'This app version cannot ask for the yes', { consent: kind && RECORDS[kind].consent });
  }
  return json({ accepted, invalid });
}

export async function getEntries(db: D1Database, who: Caller): Promise<Response> {
  // Every phone of the same person; the newest write of each id wins.
  const { results } = await db
    .prepare(`SELECT id, body, deleted, updated_at FROM entries WHERE device_id IN (${PHONES}) ORDER BY updated_at ASC`)
    .bind(who.person)
    .all<{ id: string; body: string | null; deleted: number; updated_at: string }>();
  const latest = new Map(results.map((r) => [r.id, r]));
  const entries = [...latest.values()]
    .filter((r) => !r.deleted && r.body)
    .map((r) => ({ id: r.id, body: JSON.parse(r.body!) as unknown, updatedAt: r.updated_at }));
  // Ids alone. A phone that fills up a backup must not bring back what another phone deleted.
  const deleted = [...latest.values()].filter((r) => r.deleted).map((r) => r.id);
  return json({ entries, deleted });
}
