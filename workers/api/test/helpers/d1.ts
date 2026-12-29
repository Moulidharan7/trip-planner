/**
 * Test double for Cloudflare D1 backed by Node's built-in SQLite (node:sqlite, Node ≥ 22.13/24).
 * Implements the subset of the D1 API the Worker uses: prepare/bind/first/all/run and batch (transactional).
 * Applies the real migrations, so tests run against the production schema.
 */
import m0001 from "../../migrations/0001_init.sql?raw";
import m0002 from "../../migrations/0002_auth.sql?raw";

/** Add new migrations here (in order). */
const MIGRATIONS = [m0001, m0002];

interface SqliteStatement {
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Record<string, unknown>[];
  run(...params: unknown[]): { changes: number | bigint };
}
interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
}

// Loaded dynamically so the Worker's type-check (workers-types only, no @types/node globals) stays clean.
const { DatabaseSync } = (await import("node:" + "sqlite")) as { DatabaseSync: new (path: string) => SqliteDb };

class Stmt {
  constructor(
    private db: SqliteDb,
    private sql: string,
    private params: unknown[] = [],
  ) {}
  bind(...params: unknown[]) {
    for (const p of params) if (p === undefined) throw new Error("D1_TYPE_ERROR: undefined bind value");
    return new Stmt(this.db, this.sql, params);
  }
  async first<T>(col?: string): Promise<T | null> {
    const row = this.db.prepare(this.sql).get(...this.params);
    if (!row) return null;
    return (col ? row[col] : { ...row }) as T;
  }
  async all<T>() {
    return { results: this.db.prepare(this.sql).all(...this.params).map((r) => ({ ...r })) as T[], success: true, meta: {} };
  }
  async run() {
    return this.exec();
  }
  exec() {
    const r = this.db.prepare(this.sql).run(...this.params);
    return { success: true, results: [], meta: { changes: Number(r.changes) } };
  }
}

export interface TestD1 extends D1Database {
  /** Synchronous helper for assertions. */
  rows<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[];
}

/** Fresh in-memory database with all migrations applied. */
export function createTestD1(): TestD1 {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const sql of MIGRATIONS) db.exec(sql);
  const d1 = {
    prepare: (sql: string) => new Stmt(db, sql),
    async batch(stmts: Stmt[]) {
      db.exec("BEGIN");
      try {
        const out = stmts.map((s) => s.exec());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    async exec(sql: string) {
      db.exec(sql);
      return { count: 0, duration: 0 };
    },
    rows: (sql: string, ...params: unknown[]) => db.prepare(sql).all(...params).map((r) => ({ ...r })),
  };
  return d1 as unknown as TestD1;
}
