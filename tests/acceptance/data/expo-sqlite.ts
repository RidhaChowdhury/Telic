import Database from 'better-sqlite3';

/**
 * A stand-in for the package expo-sqlite in tests: a real SQLite database in memory, behind the calls an app makes.
 * Everything above those calls is the app's own code, so it may be built in any way. `open` gives the same database
 * again, as a phone does when the app is closed and opened.
 */
type Value = string | number | bigint | null | Uint8Array;
type Row = Record<string, unknown>;

const forSqlite = (v: unknown): Value => {
  if (v === undefined) throw new TypeError('expo-sqlite: undefined cannot be stored');
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v as Value;
};

/** Both ways expo-sqlite takes values: a list or a named object, and one after the other. */
const bound = (params: unknown[]) => {
  const given = params.length === 1 && params[0] !== null && typeof params[0] === 'object' ? params[0] : params;
  if (Array.isArray(given)) return given.map(forSqlite);
  if (given instanceof Uint8Array) return [given];
  return [Object.fromEntries(Object.entries(given as Row).map(([k, v]) => [k.replace(/^[$:@]/, ''), forSqlite(v)]))];
};

export class PhoneDatabase {
  readonly file = new Database(':memory:');

  /** What `import ... from 'expo-sqlite'` gets. */
  readonly module = {
    __esModule: true as const,
    openDatabaseSync: () => this.client,
    openDatabaseAsync: async () => this.client,
  };

  /** Rows, for a test to look at. */
  rows<T extends Row = Row>(sql: string, ...values: Value[]) {
    return this.file.prepare(sql).all(...values) as T[];
  }

  /** Everything in the file, whatever its tables are called. */
  dump() {
    const tables = this.rows<{ name: string; sql: string }>(
      "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    return {
      version: this.file.pragma('user_version', { simple: true }),
      tables: tables.map(({ name, sql }) => ({ name, sql, rows: this.rows(`SELECT * FROM "${name}"`) })),
    };
  }

  /** The phone has no space left, so SQLite refuses whatever makes the file grow. */
  full(yes: boolean) {
    const pages = this.file.pragma('page_count', { simple: true });
    this.file.pragma(`max_page_count = ${yes ? pages : 1_000_000}`);
  }

  private execute(sql: string, params: unknown[]) {
    const statement = this.file.prepare(sql);
    const values = bound(params);
    if (statement.reader) return { rows: statement.all(...values) as Row[], changes: 0, lastInsertRowId: 0 };
    const { changes, lastInsertRowid } = statement.run(...values);
    return { rows: [] as Row[], changes, lastInsertRowId: Number(lastInsertRowid) };
  }

  private raw(sql: string, params: unknown[]) {
    const statement = this.file.prepare(sql);
    const values = bound(params);
    if (statement.reader) return { rows: statement.raw().all(...values) as unknown[][], changes: 0, lastInsertRowId: 0 };
    const { changes, lastInsertRowid } = statement.run(...values);
    return { rows: [] as unknown[][], changes, lastInsertRowId: Number(lastInsertRowid) };
  }

  private result<T>({ rows, changes, lastInsertRowId }: { rows: T[]; changes: number; lastInsertRowId: number }) {
    return {
      changes,
      lastInsertRowId,
      getAllSync: () => rows,
      getFirstSync: () => rows[0] ?? null,
      getAllAsync: async () => rows,
      getFirstAsync: async () => rows[0] ?? null,
      resetSync: () => undefined,
      resetAsync: async () => undefined,
      *[Symbol.iterator]() {
        yield* rows;
      },
    };
  }

  private prepare(sql: string) {
    const executeSync = (...params: unknown[]) => this.result(this.execute(sql, params));
    const executeForRawResultSync = (...params: unknown[]) => this.result(this.raw(sql, params));
    return {
      executeSync,
      executeForRawResultSync,
      executeAsync: async (...params: unknown[]) => executeSync(...params),
      executeForRawResultAsync: async (...params: unknown[]) => executeForRawResultSync(...params),
      finalizeSync: () => undefined,
      finalizeAsync: async () => undefined,
    };
  }

  private inTransaction<T>(work: () => T): T {
    this.file.exec('BEGIN');
    try {
      const out = work();
      this.file.exec('COMMIT');
      return out;
    } catch (e) {
      if (this.file.inTransaction) this.file.exec('ROLLBACK');
      throw e;
    }
  }

  private async inTransactionAsync(work: (tx: unknown) => Promise<void>) {
    this.file.exec('BEGIN');
    try {
      await work(this.client);
      this.file.exec('COMMIT');
    } catch (e) {
      if (this.file.inTransaction) this.file.exec('ROLLBACK');
      throw e;
    }
  }

  readonly client = {
    databasePath: 'telic.db',
    execSync: (sql: string) => void this.file.exec(sql),
    runSync: (sql: string, ...params: unknown[]) => this.execute(sql, params),
    getAllSync: (sql: string, ...params: unknown[]) => this.execute(sql, params).rows,
    getFirstSync: (sql: string, ...params: unknown[]) => this.execute(sql, params).rows[0] ?? null,
    prepareSync: (sql: string) => this.prepare(sql),
    withTransactionSync: (work: () => void) => this.inTransaction(work),
    isInTransactionSync: () => this.file.inTransaction,
    closeSync: () => undefined,
    execAsync: async (sql: string) => void this.file.exec(sql),
    runAsync: async (sql: string, ...params: unknown[]) => this.execute(sql, params),
    getAllAsync: async (sql: string, ...params: unknown[]) => this.execute(sql, params).rows,
    getFirstAsync: async (sql: string, ...params: unknown[]) => this.execute(sql, params).rows[0] ?? null,
    prepareAsync: async (sql: string) => this.prepare(sql),
    withTransactionAsync: (work: () => Promise<void>) => this.inTransactionAsync(work),
    withExclusiveTransactionAsync: (work: (tx: unknown) => Promise<void>) => this.inTransactionAsync(work),
    isInTransactionAsync: async () => this.file.inTransaction,
    closeAsync: async () => undefined,
  };
}
