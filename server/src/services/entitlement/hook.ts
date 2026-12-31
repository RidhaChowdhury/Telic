import { z } from 'zod';

import type { RevenueCatHook } from '../../../../src/contracts/api/payloads';

import { refresh, type PlanEnv } from './index';
import { PRODUCTS } from './rules';

/**
 * A message from RevenueCat. It only says whom to look at again: the plan is read back from RevenueCat. So a message that
 * is late, repeated, out of order or made up changes nothing that is not so.
 */

/** Ids of handled messages are kept this long (docs/SCHEMA.md). */
const KEPT_MS = 90 * 86_400_000;
const MOST_IDS = 20;

const digest = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

/**
 * Is the header our secret, alone or after "Bearer"? Compared as two digests, which are as long as each other, and every
 * byte is looked at, so the time says nothing about the secret. No secret on the server: nothing is.
 */
export async function fromRevenueCat(request: Request, env: PlanEnv): Promise<boolean> {
  const secret = env.REVENUECAT_WEBHOOK_SECRET;
  if (!secret) return false;
  const header = request.headers.get('Authorization') ?? '';
  const [said, ours] = await Promise.all([digest(header.replace(/^Bearer\s+/i, '')), digest(secret)]);
  return said.reduce((differs, byte, i) => differs | (byte ^ (ours[i] ?? 0)), 0) === 0;
}

/** Fields that only some messages have. One that is not as RevenueCat writes it is left aside. */
const texts = z.array(z.string()).catch([]);
const More = z.object({
  original_app_user_id: z.string().optional().catch(undefined),
  aliases: texts,
  transferred_from: texts,
  transferred_to: texts,
  new_product_id: z.enum(PRODUCTS).optional().catch(undefined),
});

/** Throws when RevenueCat does not answer, so the message is not marked as handled and RevenueCat sends it again. */
export async function handle(env: PlanEnv, { event }: z.infer<typeof RevenueCatHook>, now: string): Promise<void> {
  const db = env.DB;
  if (await db.prepare('SELECT 1 AS yes FROM hook_events WHERE id = ?').bind(event.id).first()) return;
  const more = More.parse(event);
  const ids = [event.app_user_id, more.original_app_user_id, ...more.aliases, ...more.transferred_from, ...more.transferred_to];
  // Whose they are. An id we do not have is nobody, and nobody is made for it.
  const { results } = await db
    .prepare(
      `SELECT p.id AS person, p.id AS customer FROM json_each(?1) j JOIN people p ON p.id = j.value
       UNION SELECT i.person_id, i.customer_id FROM json_each(?1) j JOIN purchase_ids i ON i.customer_id = j.value`,
    )
    .bind(JSON.stringify([...new Set(ids.filter(Boolean))].slice(0, MOST_IDS)))
    .all<{ person: string; customer: string }>();
  for (const person of new Set(results.map((r) => r.person))) {
    await refresh(
      env,
      person,
      now,
      results.filter((r) => r.person === person).map((r) => r.customer),
    );
    // What RevenueCat only says in the message: the plan changes to this one at the next renewal. By now the person may
    // have joined an account.
    if (event.type === 'PRODUCT_CHANGE' && more.new_product_id)
      await db
        .prepare(
          `UPDATE entitlements SET next_product = CASE WHEN product IS ?2 THEN NULL ELSE ?2 END
           WHERE person_id = coalesce((SELECT person_id FROM purchase_ids WHERE customer_id = ?1), ?1) AND plan = 'pro'`,
        )
        .bind(person, more.new_product_id)
        .run();
  }
  await db.batch([
    db
      .prepare('INSERT INTO hook_events (id, type, received_at) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING')
      .bind(event.id, event.type, now),
    db.prepare('DELETE FROM hook_events WHERE received_at < ?').bind(new Date(Date.parse(now) - KEPT_MS).toISOString()),
  ]);
}
