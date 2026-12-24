import Database from "@tauri-apps/plugin-sql";
import { invoke } from "@tauri-apps/api/core";
import { MIGRATIONS } from "./migrations";

export interface AppPaths {
  db_path: string;
  backups_dir: string;
}

export interface Stmt {
  sql: string;
  params?: unknown[];
}

let dbPromise: Promise<Database> | null = null;

export function getPaths(): Promise<AppPaths> {
  return invoke<AppPaths>("get_paths");
}

/**
 * Single entry point to the SQLite file (app-data folder). Reads and simple
 * writes go through tauri-plugin-sql; multi-statement writes go through
 * `runBatch`, which runs them in one Rust-side transaction.
 */
export function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const paths = await getPaths();
      const db = await Database.load(`sqlite:${paths.db_path}`);
      await runMigrations(db);
      return db;
    })();
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

async function runMigrations(db: Database) {
  await db.execute(
    "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const applied = await db.select<{ version: number }[]>("SELECT version FROM schema_migrations");
  const done = new Set(applied.map((r) => r.version));

  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue;
    await runBatch([
      ...m.statements.map((sql) => ({ sql })),
      {
        sql: "INSERT INTO schema_migrations (version, applied_at) VALUES (?, datetime('now','localtime'))",
        params: [m.version],
      },
    ]);
  }
}

export async function select<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = await getDb();
  return db.select<T[]>(sql, params);
}

/** Returns the first row, or null. */
export async function selectOne<T>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await select<T>(sql, params);
  return rows[0] ?? null;
}

export async function execute(sql: string, params: unknown[] = []): Promise<void> {
  const db = await getDb();
  await db.execute(sql, params);
}

/** Runs all statements in ONE atomic transaction. Returns last_insert_rowid per statement. */
export async function runBatch(statements: Stmt[]): Promise<number[]> {
  await getPaths(); // make sure the Rust side is ready before the first write
  return invoke<number[]>("db_batch", {
    statements: statements.map((s) => ({ sql: s.sql, params: s.params ?? [] })),
  });
}
