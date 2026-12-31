/** The part of Cloudflare D1 the server uses. Swap for the real types when this folder gets its own package.json. */
export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  meta: { changes: number };
}
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
}
export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

/** Who is asking: a phone, and the person it belongs to. */
export interface Caller {
  readonly device: string;
  readonly person: string;
  /** With Apple. Only then may a phone back up or read a backup. */
  readonly signedIn: boolean;
}

/**
 * Every phone of a person, ?1. The first server knows only `account_id`, which is the same id once signed in. Where the
 * two differ it moved the phone to somebody else, so `account_id` counts alone, or one log would show for two people.
 */
export const PHONES = 'SELECT id FROM devices WHERE account_id = ?1 OR (account_id IS NULL AND person_id = ?1)';

/**
 * The ids that person ?1 has joined with and that are not in the JSON list ?2: a phone joined them since the list was
 * read, so what was found out or done for the list is not all of it.
 */
export const IDS_NOT_IN = `SELECT customer_id AS id FROM purchase_ids
  WHERE person_id = ?1 AND customer_id NOT IN (SELECT value FROM json_each(?2))`;

/** Ends an insert into `consents`. The later answer counts, whatever order they arrive in, and on a tie the no does. */
export const LATER_ANSWER = `ON CONFLICT (person_id, kind) DO UPDATE SET granted = excluded.granted, at = excluded.at, wording = excluded.wording
  WHERE excluded.at > consents.at OR (excluded.at = consents.at AND excluded.granted = 0)`;
