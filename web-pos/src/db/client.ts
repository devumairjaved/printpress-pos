import initSqlJs, { type Database, type SqlValue } from "sql.js";
import sqlWasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { MIGRATIONS } from "./migrations";
import { CLOUD_ENABLED } from "../cloud/supabase";
import { currentUserId, downloadDatabase, markOffline, queueUpload } from "../cloud/sync";

export interface Stmt {
  sql: string;
  params?: unknown[];
}

/**
 * The whole database is SQLite (sql.js, compiled to WebAssembly).
 * - A copy always stays in this browser (IndexedDB), so the app works offline.
 * - When logged in to Supabase, the same file is also kept online in the user's
 *   private Storage folder. It is loaded on login and uploaded after changes.
 */
const DB_NAME = "printpress-pos";
const STORE = "files";
const KEY = "main.sqlite";
const OWNER_KEY = "printpress.cloudOwner"; // which account the local copy belongs to

let dbPromise: Promise<Database> | null = null;
let saveTimer: number | undefined;
let cloudTimer: number | undefined;
let activeUid: string | null = null;

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadBytes(): Promise<Uint8Array | null> {
  const conn = await idb();
  return new Promise((resolve, reject) => {
    const req = conn.transaction(STORE, "readonly").objectStore(STORE).get(KEY);
    req.onsuccess = () => resolve((req.result as Uint8Array | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function saveBytes(bytes: Uint8Array): Promise<void> {
  const conn = await idb();
  return new Promise((resolve, reject) => {
    const tx = conn.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(bytes, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Saves locally shortly after a change, and uploads online a little later (fewer uploads). */
function scheduleSave(db: Database) {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const bytes = db.export();
    void saveBytes(bytes).catch((e) => console.error("Could not save the database", e));
    scheduleCloud(db);
  }, 150);
}

function scheduleCloud(db: Database) {
  if (!activeUid) return;
  window.clearTimeout(cloudTimer);
  cloudTimer = window.setTimeout(() => {
    if (activeUid) queueUpload(activeUid, db.export());
  }, 1500);
}

/** Works out which bytes to start from: the online copy if there is one, else this browser's copy. */
async function startingBytes(SQL: Awaited<ReturnType<typeof initSqlJs>>): Promise<Database> {
  const local = await loadBytes();
  const uid = CLOUD_ENABLED ? await currentUserId() : null;
  if (!uid) {
    return local ? new SQL.Database(local) : new SQL.Database();
  }

  activeUid = uid;
  const owner = localStorage.getItem(OWNER_KEY);
  // A local copy made by another account must never be uploaded to this one.
  const localIsMine = !owner || owner === uid;
  try {
    const remote = await downloadDatabase(uid);
    if (remote) {
      localStorage.setItem(OWNER_KEY, uid);
      return new SQL.Database(remote);
    }
    // No online copy yet: move this browser's data up (if it is ours), or start fresh.
    const db = localIsMine && local ? new SQL.Database(local) : new SQL.Database();
    localStorage.setItem(OWNER_KEY, uid);
    queueUpload(uid, db.export());
    return db;
  } catch (e) {
    // Offline or storage error: keep working on this browser's copy.
    markOffline(e instanceof Error ? e.message : String(e));
    return localIsMine && local ? new SQL.Database(local) : new SQL.Database();
  }
}

export async function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const SQL = await initSqlJs({ locateFile: () => sqlWasmUrl });
      const db = await startingBytes(SQL);
      db.run("PRAGMA foreign_keys = ON");
      runMigrationsSync(db);
      scheduleSave(db);
      return db;
    })();
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

function runMigrationsSync(db: Database) {
  db.run("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)");
  const done = new Set(rowsOf(db, "SELECT version FROM schema_migrations").map((r) => Number(r.version)));
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue;
    db.run("BEGIN");
    try {
      for (const sql of m.statements) db.run(sql);
      db.run("INSERT INTO schema_migrations (version, applied_at) VALUES (?, datetime('now','localtime'))", [m.version]);
      db.run("COMMIT");
    } catch (e) {
      db.run("ROLLBACK");
      throw e;
    }
  }
}

function rowsOf(db: Database, sql: string, params: unknown[] = []): Record<string, unknown>[] {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params as SqlValue[]);
    const out: Record<string, unknown>[] = [];
    while (stmt.step()) out.push(stmt.getAsObject());
    return out;
  } finally {
    stmt.free();
  }
}

export async function select<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = await getDb();
  return rowsOf(db, sql, params) as T[];
}

/** Returns the first row, or null. */
export async function selectOne<T>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await select<T>(sql, params);
  return rows[0] ?? null;
}

export async function execute(sql: string, params: unknown[] = []): Promise<void> {
  const db = await getDb();
  db.run(sql, params as SqlValue[]);
  scheduleSave(db);
}

/** Runs all statements in ONE atomic transaction. Returns last_insert_rowid per statement. */
export async function runBatch(statements: Stmt[]): Promise<number[]> {
  const db = await getDb();
  const ids: number[] = [];
  db.run("BEGIN");
  try {
    for (const s of statements) {
      db.run(s.sql, (s.params ?? []) as SqlValue[]);
      ids.push(Number(rowsOf(db, "SELECT last_insert_rowid() AS id")[0].id));
    }
    db.run("COMMIT");
  } catch (e) {
    db.run("ROLLBACK");
    throw e;
  }
  scheduleSave(db);
  return ids;
}

/** Forces an immediate local save (used before a backup). */
export async function flushDb(): Promise<void> {
  const db = await getDb();
  window.clearTimeout(saveTimer);
  await saveBytes(db.export());
}

/** Exports the raw .sqlite file as bytes. */
export async function databaseBytes(): Promise<Uint8Array> {
  const db = await getDb();
  return db.export();
}
