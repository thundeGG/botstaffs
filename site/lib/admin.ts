import type { DatabaseSync } from "node:sqlite";
import { isDbAdmin, openDb } from "./db";

export const DEFAULT_OWNER = "thundeGG";

// 只有超级管理员能看到「管理员名单」入口并维护名单。
export const DEFAULT_SUPER_ADMIN = "zhangleidev";

export function normalizeLogin(login: string): string {
  return login.trim().toLowerCase();
}

/** Static admins from ADMIN_LOGINS (falls back to the default owner). */
export function adminLogins(): string[] {
  return (process.env.ADMIN_LOGINS ?? DEFAULT_OWNER)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Super admins from SUPER_ADMIN_LOGINS (defaults to zhangleidev). */
export function superAdminLogins(): string[] {
  return (process.env.SUPER_ADMIN_LOGINS ?? DEFAULT_SUPER_ADMIN)
    .split(",")
    .map(normalizeLogin)
    .filter(Boolean);
}

export function isSuperAdmin(login: string | null | undefined): boolean {
  return Boolean(login) && superAdminLogins().includes(normalizeLogin(login!));
}

/** Deduped env-provided admins: ADMIN_LOGINS plus the password-login ADMIN_USER. */
export function envAdminLogins(): string[] {
  const all = [...adminLogins(), process.env.ADMIN_USER ?? ""]
    .map(normalizeLogin)
    .filter(Boolean);
  return [...new Set(all)];
}

export function isEnvAdmin(login: string | null | undefined): boolean {
  return Boolean(login) && envAdminLogins().includes(normalizeLogin(login!));
}

/**
 * An admin is either env-provided (static, cannot be removed in the UI) or
 * stored in the `admins` table. Pass a db to reuse an open connection.
 */
export function isAdmin(login: string | null | undefined, db?: DatabaseSync): boolean {
  if (!login) return false;
  if (isSuperAdmin(login)) return true;
  if (isEnvAdmin(login)) return true;
  if (db) {
    try {
      return isDbAdmin(db, login);
    } catch {
      return false;
    }
  }
  let conn: DatabaseSync | undefined;
  try {
    conn = openDb();
    return isDbAdmin(conn, login);
  } catch {
    return false;
  } finally {
    conn?.close();
  }
}