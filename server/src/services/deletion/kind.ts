import type { Kind } from '../../../../src/contracts/records';
import { PHONES, type Caller, type D1Database } from '../../d1';
import { raiseClock } from '../../people';

/** ?2: the kinds that go, as JSON. */
const GOES = '(SELECT value FROM json_each(?2))';

/**
 * Deletes every record of one kind, as if the person had removed them one by one: what stays is an empty row with the id,
 * so their other phones delete their copies too, and an older one cannot bring them back. It needs no yes. A removed
 * workout takes its sets with it. A change to the plan has whole records inside, so one that holds this kind goes as well.
 */
export async function deleteKind(db: D1Database, who: Caller, kind: Kind, now: string): Promise<void> {
  const kinds = JSON.stringify(kind === 'session' ? ['session', 'set'] : [kind]);
  await db.batch([
    // The old table may still have the text.
    db
      .prepare(
        `UPDATE entries SET body = NULL, deleted = 1 WHERE device_id IN (${PHONES}) AND kind IN ${GOES} AND body IS NOT NULL`,
      )
      .bind(who.person, kinds),
    db
      .prepare(
        `UPDATE records SET version = version + 1, edited_at = max(edited_at, ?3), body = NULL, deleted = 1,
           device_id = ?4, received_at = ?3, seq = (SELECT seq FROM sync_clock) + gone.place
         FROM (
           SELECT id, row_number() OVER (ORDER BY seq, id) AS place FROM records
           WHERE person_id = ?1 AND body IS NOT NULL AND (kind IN ${GOES} OR (kind = 'change' AND (
             EXISTS (SELECT 1 FROM json_each(records.body, '$.after') r WHERE r.value ->> 'kind' IN ${GOES})
             OR EXISTS (SELECT 1 FROM json_each(records.body, '$.before') r WHERE r.value ->> 'kind' IN ${GOES}))))
         ) gone
         WHERE records.person_id = ?1 AND records.id = gone.id`,
      )
      .bind(who.person, kinds, now, who.device),
    raiseClock(db, who.person),
  ]);
}
