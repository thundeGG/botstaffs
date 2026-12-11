import type { DatabaseSync } from "node:sqlite";
import { hashPassword, verifyPassword } from "./admin-auth";
import { addAdminRow, removeAdminRow } from "./db";

export type AccountRow = { login: string; added_by: string; ts: number };

export function ensureAccountsTable(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_credentials (
      login TEXT PRIMARY KEY,
      pw_hash TEXT NOT NULL,
      added_by TEXT NOT NULL,
      ts INTEGER NOT NULL
    );
  `);
}

export function listAccounts(db: DatabaseSync): AccountRow[] {
  ensureAccountsTable(db);
  return db
    .prepare("SELECT login, added_by, ts FROM admin_credentials ORDER BY ts")
    .all() as AccountRow[];
}

// Password accounts reuse the DB admin-row channel so existing isAdmin
// recognizes them without touching the shared admin logic.
export function addAccount(db: DatabaseSync, login: string, password: string, addedBy: string): void {
  ensureAccountsTable(db);
  const norm = login.trim().toLowerCase();
  db.prepare(
    "INSERT INTO admin_credentials (login, pw_hash, added_by, ts) VALUES (?, ?, ?, ?)",
  ).run(norm, hashPassword(password), addedBy, Date.now());
  addAdminRow(db, { login: norm, note: "账号密码账号", addedBy });
}

export function removeAccount(db: DatabaseSync, login: string): boolean {
  ensureAccountsTable(db);
  const r = db.prepare("DELETE FROM admin_credentials WHERE login = ?").run(login);
  removeAdminRow(db, login);
  return r.changes > 0;
}

export function verifyAccount(db: DatabaseSync, login: string, password: string): boolean {
  ensureAccountsTable(db);
  const row = db
    .prepare("SELECT pw_hash FROM admin_credentials WHERE login = ?")
    .get(login.trim().toLowerCase()) as { pw_hash: string } | undefined;
  return verifyPassword(password, row?.pw_hash);
}