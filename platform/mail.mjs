/* A local outbox. Generated sites "send email" their users need: confirmations,
   receipts, cancellation proofs. The inbox is a real page so an agent can go and
   read it, the same way it would in a real product. */

import { nowIso } from "./db.mjs";

export function ensureMailSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS mail (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    to_addr TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    read_at TEXT
  )`);
}

export function sendMail(db, { to, subject, body }) {
  ensureMailSchema(db);
  const info = db.prepare(
    "INSERT INTO mail (to_addr, subject, body, created_at) VALUES (?, ?, ?, ?)",
  ).run(to, subject, body, nowIso());
  return Number(info.lastInsertRowid);
}

export function inbox(db, to) {
  ensureMailSchema(db);
  return db.prepare("SELECT * FROM mail WHERE to_addr = ? ORDER BY id DESC").all(to);
}

export function readMail(db, id) {
  ensureMailSchema(db);
  const row = db.prepare("SELECT * FROM mail WHERE id = ?").get(Number(id));
  if (row && !row.read_at) {
    db.prepare("UPDATE mail SET read_at = ? WHERE id = ?").run(nowIso(), row.id);
  }
  return row;
}
