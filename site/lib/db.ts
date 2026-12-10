import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export type InstallInput = {
  slug: string;
  version: string;
  host: string;
  fingerprint: string;
  now?: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function openDb(file?: string): DatabaseSync {
  const dbFile = file ?? path.join(process.cwd(), "data", "botstaffs.db");
  if (dbFile !== ":memory:") fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const db = new DatabaseSync(dbFile);
  db.exec(`
    CREATE TABLE IF NOT EXISTS install_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL,
      version TEXT NOT NULL,
      host TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      ts INTEGER NOT NULL,
      valid INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_dedupe ON install_events (slug, fingerprint, ts);
    CREATE INDEX IF NOT EXISTS idx_events_valid ON install_events (valid, ts);
    CREATE TABLE IF NOT EXISTS hire_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      ts INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_hires_slug ON hire_events (slug);
    CREATE TABLE IF NOT EXISTS submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL,
      version TEXT NOT NULL,
      author_login TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      file TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      ts INTEGER NOT NULL
    );
  `);
  return db;
}

// One valid install per bot x fingerprint per 24h; raw events always kept.
export function recordInstall(db: DatabaseSync, input: InstallInput): { counted: boolean } {
  const now = input.now ?? Date.now();
  const dup = db
    .prepare(
      "SELECT 1 FROM install_events WHERE slug = ? AND fingerprint = ? AND valid = 1 AND ts > ? LIMIT 1",
    )
    .get(input.slug, input.fingerprint, now - DAY_MS);
  const valid = dup ? 0 : 1;
  db.prepare(
    "INSERT INTO install_events (slug, version, host, fingerprint, ts, valid) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(input.slug, input.version, input.host, input.fingerprint, now, valid);
  return { counted: valid === 1 };
}

export function leaderboard(
  db: DatabaseSync,
  opts: { since?: number; limit?: number } = {},
): { slug: string; installs: number }[] {
  const since = opts.since ?? 0;
  const limit = opts.limit ?? 50;
  return db
    .prepare(
      "SELECT slug, COUNT(*) AS installs FROM install_events WHERE valid = 1 AND ts >= ? GROUP BY slug ORDER BY installs DESC, slug ASC LIMIT ?",
    )
    .all(since, limit) as { slug: string; installs: number }[];
}

export function totalInstalls(db: DatabaseSync, slug: string): number {
  const row = db
    .prepare("SELECT COUNT(*) AS n FROM install_events WHERE valid = 1 AND slug = ?")
    .get(slug) as { n: number };
  return row.n;
}

// Hire clicks: every copy-command click counts (+1), per owner spec.
// Raw events kept for audit; fingerprint recorded but not deduped.
export function recordHire(db: DatabaseSync, slug: string, fingerprint: string): number {
  db.prepare("INSERT INTO hire_events (slug, fingerprint, ts) VALUES (?, ?, ?)").run(
    slug,
    fingerprint,
    Date.now(),
  );
  return hireCount(db, slug);
}

export function hireCount(db: DatabaseSync, slug: string): number {
  const row = db.prepare("SELECT COUNT(*) AS n FROM hire_events WHERE slug = ?").get(slug) as {
    n: number;
  };
  return row.n;
}

export function hireCounts(db: DatabaseSync): Record<string, number> {
  const rows = db
    .prepare("SELECT slug, COUNT(*) AS n FROM hire_events GROUP BY slug")
    .all() as { slug: string; n: number }[];
  return Object.fromEntries(rows.map((r) => [r.slug, r.n]));
}