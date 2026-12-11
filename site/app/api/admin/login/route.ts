import { sessionCookie } from "@/lib/auth-cookies";
import { verifyPassword } from "@/lib/admin-auth";
import { verifyAccount } from "@/lib/admin-accounts";
import { openDb } from "@/lib/db";
import { signSession } from "@/lib/session";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 5;
const attempts = new Map<string, { n: number; until: number }>();

export async function POST(request: Request) {
  const ip = (request.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const rec = attempts.get(ip);
  if (rec && rec.until > Date.now()) {
    return Response.json({ ok: false, error: "尝试过多，请 15 分钟后再试" }, { status: 429 });
  }
  let body: { user?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  const adminUser = process.env.ADMIN_USER;
  const okUser = Boolean(adminUser) && body.user === adminUser;
  const okPw = verifyPassword(body.password ?? "", process.env.ADMIN_PASSWORD_HASH);
  let login: string | null = okUser && okPw ? adminUser! : null;
  if (!login) {
    const db = openDb();
    try {
      if (verifyAccount(db, body.user ?? "", body.password ?? "")) {
        login = (body.user ?? "").trim().toLowerCase();
      }
    } finally {
      db.close();
    }
  }
  if (!login) {
    const cur = attempts.get(ip) ?? { n: 0, until: 0 };
    cur.n += 1;
    if (cur.n >= MAX_FAILS) cur.until = Date.now() + WINDOW_MS;
    attempts.set(ip, cur);
    return Response.json({ ok: false, error: "账号或密码错误" }, { status: 401 });
  }
  attempts.delete(ip);
  const secret = process.env.AUTH_SECRET;
  if (!secret) return Response.json({ ok: false, error: "AUTH_SECRET 未配置" }, { status: 503 });
  const HALF_DAY = 12 * 60 * 60;
  const token = signSession(
    { login, id: 0, avatar: "", exp: Date.now() + HALF_DAY * 1000 },
    secret,
  );
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "content-type": "application/json", "set-cookie": sessionCookie(token, HALF_DAY) },
  });
}