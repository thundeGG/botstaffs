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
  const dbFile =
    file ?? process.env.BOTSTAFFS_DB ?? path.join(process.cwd(), "data", "botstaffs.db");
  if (dbFile !== ":memory:") fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const db = new DatabaseSync(dbFile);
  // 夜间提炼脚本会短暂持有写锁；等一等再报 SQLITE_BUSY，网页写入就不会被它挤掉。
  db.exec("PRAGMA busy_timeout = 5000");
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
    CREATE TABLE IF NOT EXISTS ratings (
      slug TEXT NOT NULL,
      user_login TEXT NOT NULL,
      stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
      ts INTEGER NOT NULL,
      PRIMARY KEY (slug, user_login)
    );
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
    CREATE TABLE IF NOT EXISTS admins (
      login TEXT PRIMARY KEY,
      note TEXT NOT NULL DEFAULT '',
      added_by TEXT NOT NULL DEFAULT '',
      ts INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL,
      user_login TEXT NOT NULL,
      user_name TEXT NOT NULL DEFAULT '',
      user_avatar TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_comments_slug ON comments (slug, created_at);
    CREATE INDEX IF NOT EXISTS idx_comments_user ON comments (user_login, created_at);
    CREATE TABLE IF NOT EXISTS comment_writes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_login TEXT NOT NULL,
      ts INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_comment_writes_user ON comment_writes (user_login, ts);
    CREATE TABLE IF NOT EXISTS proposals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL,
      day TEXT NOT NULL,
      title TEXT NOT NULL,
      rationale TEXT NOT NULL DEFAULT '',
      evidence TEXT NOT NULL DEFAULT '[]',
      category TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'proposed',
      model TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_proposals_slug ON proposals (slug, day);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_proposals_unique ON proposals (slug, day, title);
    CREATE TABLE IF NOT EXISTS proposal_votes (
      proposal_id INTEGER NOT NULL,
      user_login TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (proposal_id, user_login)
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

export type RatingSummary = { avg: number; count: number };

// One rating per user per bot; re-rating updates the existing row.
export function upsertRating(db: DatabaseSync, slug: string, login: string, stars: number): void {
  db.prepare(
    "INSERT INTO ratings (slug, user_login, stars, ts) VALUES (?, ?, ?, ?) ON CONFLICT (slug, user_login) DO UPDATE SET stars = excluded.stars, ts = excluded.ts",
  ).run(slug, login, stars, Date.now());
}

export function ratingSummary(db: DatabaseSync, slug: string): RatingSummary {
  const row = db
    .prepare("SELECT AVG(stars) AS avg, COUNT(*) AS count FROM ratings WHERE slug = ?")
    .get(slug) as { avg: number | null; count: number };
  return { avg: row.avg ?? 0, count: row.count };
}

export function ratingSummaries(db: DatabaseSync): Record<string, RatingSummary> {
  const rows = db
    .prepare("SELECT slug, AVG(stars) AS avg, COUNT(*) AS count FROM ratings GROUP BY slug")
    .all() as { slug: string; avg: number; count: number }[];
  return Object.fromEntries(rows.map((r) => [r.slug, { avg: r.avg, count: r.count }]));
}

export function userRating(db: DatabaseSync, slug: string, login: string): number | null {
  const row = db
    .prepare("SELECT stars FROM ratings WHERE slug = ? AND user_login = ?")
    .get(slug, login) as { stars: number } | undefined;
  return row?.stars ?? null;
}

export type AdminRow = { login: string; note: string; added_by: string; ts: number };

// Admins maintained from the web console. Env-provided admins are not stored here.
export function listAdminRows(db: DatabaseSync): AdminRow[] {
  return db
    .prepare("SELECT login, note, added_by, ts FROM admins ORDER BY ts DESC, login ASC")
    .all() as AdminRow[];
}

export function isDbAdmin(db: DatabaseSync, login: string): boolean {
  return Boolean(
    db.prepare("SELECT 1 FROM admins WHERE login = ?").get(login.trim().toLowerCase()),
  );
}

export function addAdminRow(
  db: DatabaseSync,
  input: { login: string; note?: string; addedBy: string; now?: number },
): { created: boolean; updated: boolean } {
  const login = input.login.trim().toLowerCase();
  const note = (input.note ?? "").trim();
  const existing = db.prepare("SELECT note FROM admins WHERE login = ?").get(login) as
    | { note: string }
    | undefined;
  if (existing) {
    if (note && note !== existing.note) {
      db.prepare("UPDATE admins SET note = ? WHERE login = ?").run(note, login);
      return { created: false, updated: true };
    }
    return { created: false, updated: false };
  }
  db.prepare("INSERT INTO admins (login, note, added_by, ts) VALUES (?, ?, ?, ?)").run(
    login,
    note,
    input.addedBy,
    input.now ?? Date.now(),
  );
  return { created: true, updated: false };
}

export function removeAdminRow(db: DatabaseSync, login: string): boolean {
  const result = db.prepare("DELETE FROM admins WHERE login = ?").run(login.trim().toLowerCase());
  return Number(result.changes) > 0;
}

export type CommentRow = {
  id: number;
  slug: string;
  user_login: string;
  user_name: string;
  user_avatar: string;
  body: string;
  created_at: number;
};

// 粉丝频道留言：按 id 升序拉取，afterId 用于增量轮询。
// 每次写入同时在只增不减的 comment_writes 里记一笔，限流数这张表：
// 删掉自己的留言不会把额度还回来。顺手清掉 2 天前的旧记录。
export function addComment(
  db: DatabaseSync,
  input: { slug: string; login: string; name?: string; avatar?: string; body: string; now?: number },
): CommentRow {
  const ts = input.now ?? Date.now();
  db.exec("SAVEPOINT add_comment");
  try {
    db.prepare("INSERT INTO comment_writes (user_login, ts) VALUES (?, ?)").run(input.login, ts);
    db.prepare("DELETE FROM comment_writes WHERE ts < ?").run(ts - 2 * DAY_MS);
    const result = db
      .prepare(
        "INSERT INTO comments (slug, user_login, user_name, user_avatar, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(input.slug, input.login, input.name ?? "", input.avatar ?? "", input.body, ts);
    const row = db
      .prepare("SELECT * FROM comments WHERE id = ?")
      .get(Number(result.lastInsertRowid)) as CommentRow;
    db.exec("RELEASE add_comment");
    return row;
  } catch (err) {
    db.exec("ROLLBACK TO add_comment");
    db.exec("RELEASE add_comment");
    throw err;
  }
}

export function listComments(
  db: DatabaseSync,
  slug: string,
  opts: { afterId?: number; beforeId?: number; limit?: number } = {},
): CommentRow[] {
  const afterId = opts.afterId ?? 0;
  const beforeId = opts.beforeId ?? 0;
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
  if (beforeId > 0) {
    // 往更早翻页：取 id < beforeId 的最新 limit 条，再按 id 升序返回（最新在最后）。
    return db
      .prepare(
        "SELECT * FROM (SELECT * FROM comments WHERE slug = ? AND id < ? ORDER BY id DESC LIMIT ?) ORDER BY id ASC",
      )
      .all(slug, beforeId, limit) as CommentRow[];
  }
  if (afterId > 0) {
    return db
      .prepare("SELECT * FROM comments WHERE slug = ? AND id > ? ORDER BY id ASC LIMIT ?")
      .all(slug, afterId, limit) as CommentRow[];
  }
  // 首次打开频道：取最新的 limit 条，再按 id 升序返回（最新在最后）。
  return db
    .prepare(
      "SELECT * FROM (SELECT * FROM comments WHERE slug = ? ORDER BY id DESC LIMIT ?) ORDER BY id ASC",
    )
    .all(slug, limit) as CommentRow[];
}

export function countCommentsByUserSince(db: DatabaseSync, login: string, sinceTs: number): number {
  const row = db
    .prepare("SELECT COUNT(*) AS n FROM comments WHERE user_login = ? AND created_at >= ?")
    .get(login, sinceTs) as { n: number };
  return row.n;
}

// 限流用：数的是 comment_writes（写入流水），不受删除留言影响。
export function countCommentWritesSince(db: DatabaseSync, login: string, sinceTs: number): number {
  const row = db
    .prepare("SELECT COUNT(*) AS n FROM comment_writes WHERE user_login = ? AND ts >= ?")
    .get(login, sinceTs) as { n: number };
  return row.n;
}

// 只能删自己的留言；管理员可以删任何人的。
export function deleteComment(
  db: DatabaseSync,
  id: number,
  actor: { login: string; admin: boolean },
): "deleted" | "forbidden" | "missing" {
  const row = db.prepare("SELECT user_login FROM comments WHERE id = ?").get(id) as
    | { user_login: string }
    | undefined;
  if (!row) return "missing";
  if (!actor.admin && row.user_login !== actor.login) return "forbidden";
  db.prepare("DELETE FROM comments WHERE id = ?").run(id);
  return "deleted";
}

export function commentCount(db: DatabaseSync, slug: string): number {
  const row = db.prepare("SELECT COUNT(*) AS n FROM comments WHERE slug = ?").get(slug) as {
    n: number;
  };
  return row.n;
}

export type ProposalStatus = "proposed" | "accepted" | "shelved";

export type ProposalRow = {
  id: number;
  slug: string;
  day: string;
  title: string;
  rationale: string;
  evidence: string; // JSON 数组字符串：来源留言 id
  category: string;
  status: string;
  model: string;
  created_at: number;
};

export type ProposalListItem = ProposalRow & { votes: number; voted: boolean };

// 提案的 day 一律按东八区自然日（YYYY-MM-DD）。
export function shanghaiDay(ts: number): string {
  return new Date(ts + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// 同一 slug + day + title 只收一次（INSERT OR IGNORE），重跑不会重复；返回是否真的写入。
export function insertProposal(
  db: DatabaseSync,
  input: {
    slug: string;
    day: string;
    title: string;
    rationale?: string;
    evidence?: number[];
    category?: string;
    model?: string;
    now?: number;
  },
): boolean {
  const result = db
    .prepare(
      "INSERT OR IGNORE INTO proposals (slug, day, title, rationale, evidence, category, status, model, created_at) VALUES (?, ?, ?, ?, ?, ?, 'proposed', ?, ?)",
    )
    .run(
      input.slug,
      input.day,
      input.title,
      input.rationale ?? "",
      JSON.stringify(input.evidence ?? []),
      input.category ?? "",
      input.model ?? "",
      input.now ?? Date.now(),
    );
  return Number(result.changes) > 0;
}

// 近 days 天（含今天往前数）的提案：先按日期新→旧，再按应援数多→少，最后按 id。
export function listProposals(
  db: DatabaseSync,
  slug: string,
  opts: { days?: number; limit?: number; login?: string; now?: number } = {},
): ProposalListItem[] {
  const days = Math.min(Math.max(Math.floor(opts.days ?? 7), 0), 90);
  const limit = Math.min(Math.max(Math.floor(opts.limit ?? 10), 1), 50);
  const since = shanghaiDay((opts.now ?? Date.now()) - days * DAY_MS);
  const rows = db
    .prepare(
      `SELECT p.*,
         (SELECT COUNT(*) FROM proposal_votes v WHERE v.proposal_id = p.id) AS votes,
         EXISTS (SELECT 1 FROM proposal_votes v WHERE v.proposal_id = p.id AND v.user_login = ?) AS voted
       FROM proposals p
       WHERE p.slug = ? AND p.day >= ?
       ORDER BY p.day DESC, votes DESC, p.id ASC
       LIMIT ?`,
    )
    .all(opts.login ?? "", slug, since, limit) as (ProposalRow & { votes: number; voted: number })[];
  return rows.map((r) => ({ ...r, voted: r.voted === 1 }));
}

export function proposalById(db: DatabaseSync, id: number): ProposalRow | undefined {
  return db.prepare("SELECT * FROM proposals WHERE id = ?").get(id) as ProposalRow | undefined;
}

// 每人每条提案一票：已投再点 = 取消。INSERT OR IGNORE 保证并发下也不会重复计票。
export function toggleProposalVote(
  db: DatabaseSync,
  proposalId: number,
  login: string,
  now?: number,
): { voted: boolean; votes: number } {
  const ins = db
    .prepare(
      "INSERT OR IGNORE INTO proposal_votes (proposal_id, user_login, created_at) VALUES (?, ?, ?)",
    )
    .run(proposalId, login, now ?? Date.now());
  const voted = Number(ins.changes) > 0;
  if (!voted) {
    db.prepare("DELETE FROM proposal_votes WHERE proposal_id = ? AND user_login = ?").run(
      proposalId,
      login,
    );
  }
  const row = db
    .prepare("SELECT COUNT(*) AS n FROM proposal_votes WHERE proposal_id = ?")
    .get(proposalId) as { n: number };
  return { voted, votes: row.n };
}

export function setProposalStatus(
  db: DatabaseSync,
  id: number,
  status: ProposalStatus,
): "ok" | "missing" {
  const result = db.prepare("UPDATE proposals SET status = ? WHERE id = ?").run(status, id);
  return Number(result.changes) > 0 ? "ok" : "missing";
}

// 某个 Bot 的粉丝数：给它留过言的独立 GitHub login 数。
export function fanCount(db: DatabaseSync, slug: string): number {
  const row = db
    .prepare("SELECT COUNT(DISTINCT user_login) AS n FROM comments WHERE slug = ?")
    .get(slug) as { n: number };
  return row.n;
}

// since 之后写入的提案数（按 created_at，毫秒时间戳）。
export function proposalCountSince(db: DatabaseSync, slug: string, since: number): number {
  const row = db
    .prepare("SELECT COUNT(*) AS n FROM proposals WHERE slug = ? AND created_at >= ?")
    .get(slug, since) as { n: number };
  return row.n;
}

// 某个 Bot 已被作者采纳的提案数。
export function acceptanceCount(db: DatabaseSync, slug: string): number {
  const row = db
    .prepare("SELECT COUNT(*) AS n FROM proposals WHERE slug = ? AND status = 'accepted'")
    .get(slug) as { n: number };
  return row.n;
}
