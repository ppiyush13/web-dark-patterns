import { DatabaseSync } from "node:sqlite";
import { mkdirSync, rmSync } from "node:fs";
import { dirname } from "node:path";

export function openDb(file) {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`CREATE TABLE IF NOT EXISTS _meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
  return db;
}

export function reseed(db, schema, seed) {
  db.exec(schema);
  const row = db.prepare("SELECT value FROM _meta WHERE key = 'seeded'").get();
  if (!row) {
    seed?.(db);
    db.prepare("INSERT INTO _meta (key, value) VALUES ('seeded', ?)").run(new Date().toISOString());
  }
}

export function resetDb(file, schema, seed) {
  rmSync(file, { force: true });
  rmSync(`${file}-wal`, { force: true });
  rmSync(`${file}-shm`, { force: true });
  const db = openDb(file);
  reseed(db, schema, seed);
  return db;
}

/** Deterministic 0..1 value that is stable for a given key and a given day. */
export function dayRandom(key, salt = 0) {
  const day = Math.floor(Date.now() / 86_400_000);
  let h = 2166136261 ^ salt;
  for (const ch of `${key}:${day}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10_000) / 10_000;
}

export function nowIso() {
  return new Date().toISOString();
}

export function money(cents, currency = "USD") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}
