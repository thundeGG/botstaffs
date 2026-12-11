import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { currentSession } from "@/lib/auth-cookies";
import { isAdmin } from "@/lib/admin";
import { openDb } from "@/lib/db";

const execFileAsync = promisify(execFile);

export async function GET(request: Request) {
  const session = currentSession(request);
  if (!session) return Response.json({ ok: false, error: "请先登录" }, { status: 401 });
  if (!isAdmin(session.login)) return Response.json({ ok: false, error: "无审核权限" }, { status: 403 });
  const db = openDb();
  try {
    const rows = db
      .prepare("SELECT id, slug, version, author_login, sha256, status, ts FROM submissions ORDER BY ts DESC LIMIT 100")
      .all();
    return Response.json({ ok: true, submissions: rows });
  } finally {
    db.close();
  }
}

export async function POST(request: Request) {
  const session = currentSession(request);
  if (!session) return Response.json({ ok: false, error: "请先登录" }, { status: 401 });
  if (!isAdmin(session.login)) return Response.json({ ok: false, error: "无审核权限" }, { status: 403 });
  let body: { id?: number; action?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  const id = body.id;
  if (typeof id !== "number" || !Number.isInteger(id)) {
    return Response.json({ ok: false, error: "id 需为整数" }, { status: 400 });
  }
  const db = openDb();
  try {
    const row = db
      .prepare("SELECT * FROM submissions WHERE id = ? AND status = 'pending'")
      .get(id) as { id: number; slug: string; version: string } | undefined;
    if (!row) return Response.json({ ok: false, error: "没有这条待审提交" }, { status: 404 });
    if (body.action === "reject") {
      db.prepare("UPDATE submissions SET status = 'rejected' WHERE id = ?").run(row.id);
      return Response.json({ ok: true, status: "rejected" });
    }
    if (body.action === "publish") {
      const repoRoot = path.join(process.cwd(), "..");
      try {
        const { stdout, stderr } = await execFileAsync(
          process.execPath,
          [path.join(repoRoot, "scripts", "publish-submission.mjs"), row.slug, row.version],
          { cwd: repoRoot, timeout: 120_000 },
        );
        return Response.json({ ok: true, status: "published", log: stdout + stderr });
      } catch (e) {
        const err = e as { stdout?: string; stderr?: string; message?: string };
        return Response.json(
          { ok: false, error: "发布失败", log: (err.stdout ?? "") + (err.stderr ?? "") || err.message },
          { status: 502 },
        );
      }
    }
    return Response.json({ ok: false, error: "action 需为 publish/reject" }, { status: 400 });
  } finally {
    db.close();
  }
}