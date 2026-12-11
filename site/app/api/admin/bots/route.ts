import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { currentSession } from "@/lib/auth-cookies";
import { isAdmin } from "@/lib/admin";

const execFileAsync = promisify(execFile);

function gate(request: Request) {
  const session = currentSession(request);
  if (!session) return { error: Response.json({ ok: false, error: "请先登录" }, { status: 401 }) };
  if (!isAdmin(session.login)) return { error: Response.json({ ok: false, error: "无审核权限" }, { status: 403 }) };
  return { session };
}

export async function GET(request: Request) {
  const g = gate(request);
  if (g.error) return g.error;
  const file = path.join(process.cwd(), "..", "bots", "index.json");
  const { bots } = JSON.parse(fs.readFileSync(file, "utf8"));
  return Response.json({
    ok: true,
    bots: bots.map((b: { slug: string; name: string; version: string }) => ({
      slug: b.slug,
      name: b.name,
      version: b.version,
    })),
  });
}

export async function POST(request: Request) {
  const g = gate(request);
  if (g.error) return g.error;
  let body: { slug?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  if (!body.slug || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(body.slug)) {
    return Response.json({ ok: false, error: "slug 不合法" }, { status: 400 });
  }
  const repoRoot = path.join(process.cwd(), "..");
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [path.join(repoRoot, "scripts", "delist-bot.mjs"), body.slug],
      { cwd: repoRoot, timeout: 120_000 },
    );
    return Response.json({ ok: true, log: stdout + stderr });
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message?: string };
    return Response.json(
      { ok: false, error: "下架失败", log: (err.stdout ?? "") + (err.stderr ?? "") || err.message },
      { status: 502 },
    );
  }
}