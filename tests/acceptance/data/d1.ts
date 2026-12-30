import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * A stand-in for Cloudflare D1 in tests: a real SQLite database in memory, with D1's own calls in front of it.
 * It is as strict as D1 where a mistake would only show on the live server: undefined cannot be bound, BEGIN and
 * COMMIT are refused, foreign keys are checked, a batch is saved whole or not at all, and D1's limits hold.
 *
 * Every call gives up its turn first, as a call over the network does. So two requests sent together really overlap,
 * and one can write between what the other reads and what it writes.
 */
type Row = Record<string, unknown>;

/**
 * From https://developers.cloudflare.com/d1/platform/limits/, read on December 30, 2026. The server is on the free plan
 * (server/wrangler.toml). A batch counts as one query of the call, and the limits of a query hold for each statement in it.
 */
const MOST_QUERIES_A_CALL = 1000;
const MOST_VALUES_A_QUERY = 100;
const MOST_BYTES_A_QUERY = 100_000;
const MOST_BYTES_A_VALUE = 2_000_000;

// Taken before a test can stop the clock, so nothing here ever waits on a stopped one.
const soon = setImmediate;

/** The queries of one call to the server. */
class Queries {
  private asked = 0;
  constructor(private readonly most: number) {}

  async next() {
    await new Promise<void>((go) => soon(() => go()));
    this.asked += 1;
    if (this.asked > this.most)
      throw new Error(`D1_ERROR: Too many API requests by single Worker invocation (over ${this.most})`);
  }
}

const forSqlite = (v: unknown) => {
  if (v === undefined) throw new TypeError("D1_TYPE_ERROR: Type 'undefined' not supported for value 'undefined'");
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (v === null || typeof v === 'number' || typeof v === 'string' || v instanceof Uint8Array) return v;
  throw new TypeError(`D1_TYPE_ERROR: Type '${typeof v}' not supported for value '${String(v)}'`);
};

const bytes = (v: unknown) => (typeof v === 'string' ? Buffer.byteLength(v) : v instanceof Uint8Array ? v.byteLength : 0);

class Statement {
  constructor(
    private readonly db: DatabaseSync,
    private readonly queries: Queries,
    private readonly sql: string,
    private readonly values: readonly ReturnType<typeof forSqlite>[] = [],
  ) {}

  bind(...values: unknown[]) {
    return new Statement(this.db, this.queries, this.sql, values.map(forSqlite));
  }

  /** What every call below is made of. */
  now() {
    if (/^\s*(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE)\b/i.test(this.sql))
      throw new Error('D1_ERROR: use batch() instead of BEGIN TRANSACTION or SAVEPOINT statements');
    if (this.values.length > MOST_VALUES_A_QUERY)
      throw new Error(`D1_ERROR: too many SQL variables: ${this.values.length}, and D1 takes ${MOST_VALUES_A_QUERY}`);
    if (bytes(this.sql) > MOST_BYTES_A_QUERY) throw new Error('D1_ERROR: statement too long');
    if (this.values.some((v) => bytes(v) > MOST_BYTES_A_VALUE)) throw new Error('D1_ERROR: string or blob too big');
    const total = () => Number(this.db.prepare('SELECT total_changes() AS n').get()?.n);
    const before = total();
    const results = this.db
      .prepare(this.sql)
      .all(...this.values)
      .map((r) => ({ ...r }) as Row);
    const changes = total() - before;
    const last_row_id = Number(this.db.prepare('SELECT last_insert_rowid() AS n').get()?.n);
    return {
      success: true as const,
      results,
      meta: { changes, last_row_id, changed_db: changes > 0, duration: 0, rows_read: results.length, rows_written: changes },
    };
  }

  async all() {
    await this.queries.next();
    return this.now();
  }

  async run() {
    await this.queries.next();
    return this.now();
  }

  async first(column?: string) {
    await this.queries.next();
    const row = this.now().results[0];
    if (!row) return null;
    if (column === undefined) return row;
    if (!(column in row)) throw new Error(`D1_ERROR: Column not found (${column})`);
    return row[column];
  }

  async raw(options?: { columnNames?: boolean }) {
    await this.queries.next();
    const { results } = this.now();
    const rows = results.map((r) => Object.values(r));
    return options?.columnNames && results[0] ? [Object.keys(results[0]), ...rows] : rows;
  }
}

export class TestD1 {
  constructor(
    private readonly db = new DatabaseSync(':memory:'),
    private readonly queries = new Queries(Infinity),
  ) {}

  /** The same database, as one call to the server gets it: with its own count of queries. */
  forOneCall() {
    return new TestD1(this.db, new Queries(MOST_QUERIES_A_CALL));
  }

  prepare(sql: string) {
    return new Statement(this.db, this.queries, sql);
  }

  async batch(statements: readonly Statement[]) {
    await this.queries.next();
    this.db.exec('BEGIN');
    try {
      const out = statements.map((s) => s.now());
      this.db.exec('COMMIT');
      return out;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  async exec(sql: string) {
    await this.queries.next();
    this.db.exec(sql);
    return { count: sql.split(';').filter((s) => s.trim()).length, duration: 0 };
  }

  withSession() {
    return this;
  }

  /** For tests: a whole migration, without waiting, so a broken one stops the test. */
  load(sql: string) {
    this.db.exec(sql);
  }

  /** For tests: rows, without waiting. */
  rows(sql: string, ...values: unknown[]) {
    return this.prepare(sql)
      .bind(...values)
      .now().results;
  }

  /** For tests: the tables that hold this text anywhere, whatever they are called. */
  tablesHolding(text: string) {
    return this.rows("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .map((t) => String(t.name))
      .filter((name) => JSON.stringify(this.rows(`SELECT * FROM "${name}"`)).includes(text));
  }
}

/**
 * A database that has not had the server's own migrations yet. `migrate` runs them in the order the deploy does, up to
 * the number given ('0002'), or all that are left. So a test can put in what was there before a later one.
 */
export function newD1(folder = join(__dirname, '../../../server/migrations')) {
  const db = new TestD1();
  const left = readdirSync(folder)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const migrate = (last?: string) => {
    while (left[0] && (last === undefined || left[0].slice(0, last.length) <= last))
      db.load(readFileSync(join(folder, left.shift()!), 'utf8'));
  };
  return { db, migrate };
}

/** An empty database with all the server's own migrations. */
export function emptyD1(folder?: string) {
  const { db, migrate } = newD1(folder);
  migrate();
  return db;
}
