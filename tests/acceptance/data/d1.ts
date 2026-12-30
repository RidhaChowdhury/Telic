import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * A stand-in for Cloudflare D1 in tests: a real SQLite database in memory, with D1's own calls in front of it.
 * It is as strict as D1 where a mistake would only show on the live server: undefined cannot be bound, BEGIN and
 * COMMIT are refused, foreign keys are checked, and a batch is saved whole or not at all.
 */
type Row = Record<string, unknown>;

const forSqlite = (v: unknown) => {
  if (v === undefined) throw new TypeError("D1_TYPE_ERROR: Type 'undefined' not supported for value 'undefined'");
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (v === null || typeof v === 'number' || typeof v === 'string' || v instanceof Uint8Array) return v;
  throw new TypeError(`D1_TYPE_ERROR: Type '${typeof v}' not supported for value '${String(v)}'`);
};

class Statement {
  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
    private readonly values: readonly ReturnType<typeof forSqlite>[] = [],
  ) {}

  bind(...values: unknown[]) {
    return new Statement(this.db, this.sql, values.map(forSqlite));
  }

  /** What every call below is made of. */
  now() {
    if (/^\s*(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE)\b/i.test(this.sql))
      throw new Error('D1_ERROR: use batch() instead of BEGIN TRANSACTION or SAVEPOINT statements');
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
    return this.now();
  }

  async run() {
    return this.now();
  }

  async first(column?: string) {
    const row = this.now().results[0];
    if (!row) return null;
    if (column === undefined) return row;
    if (!(column in row)) throw new Error(`D1_ERROR: Column not found (${column})`);
    return row[column];
  }

  async raw(options?: { columnNames?: boolean }) {
    const { results } = this.now();
    const rows = results.map((r) => Object.values(r));
    return options?.columnNames && results[0] ? [Object.keys(results[0]), ...rows] : rows;
  }
}

export class TestD1 {
  private readonly db = new DatabaseSync(':memory:');

  prepare(sql: string) {
    return new Statement(this.db, sql);
  }

  async batch(statements: readonly Statement[]) {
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

/** An empty database with the server's own migrations, in the order the deploy runs them. */
export function emptyD1(folder = join(__dirname, '../../../server/migrations')) {
  const db = new TestD1();
  const files = readdirSync(folder)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const f of files) db.load(readFileSync(join(folder, f), 'utf8'));
  return db;
}
