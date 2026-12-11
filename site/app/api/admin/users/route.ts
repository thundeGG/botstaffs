import { currentSession } from "@/lib/auth-cookies";
import { envAdminLogins, isSuperAdmin, normalizeLogin, superAdminLogins } from "@/lib/admin";
import { addAdminRow, listAdminRows, openDb, removeAdminRow } from "@/lib/db";

// GitHub usernames: 1-39 chars, alphanumeric or hyphens, no leading/trailing hyphen.
const LOGIN_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const NOTE_MAX = 80;

function unauthorized() {
  return Response.json({ ok: false, error: "请先登录" }, { status: 401 });
}

function forbidden() {
  return Response.json({ ok: false, error: "无权访问" }, { status: 403 });
}

function invalidLogin() {
  return Response.json({ ok: false, error: "GitHub 用户名格式不正确" }, { status: 400 });
}

export async function GET(request: Request) {
  const session = currentSession(request);
  if (!session) return unauthorized();

  const db = openDb();
  try {
    if (!isSuperAdmin(session.login)) return forbidden();
    const env = envAdminLogins();
    const supers = superAdminLogins().filter((login) => !env.includes(login));
    const rows = listAdminRows(db);
    const admins = [
      ...supers.map((login) => ({
        login,
        note: "",
        added_by: "",
        ts: 0,
        source: "super" as const,
      })),
      ...env.map((login) => ({ login, note: "", added_by: "", ts: 0, source: "env" as const })),
      ...rows
        .filter((row) => !env.includes(normalizeLogin(row.login)) && !supers.includes(normalizeLogin(row.login)))
        .map((row) => ({ ...row, source: "db" as const })),
    ];
    return Response.json({ ok: true, admins });
  } finally {
    db.close();
  }
}

export async function POST(request: Request) {
  const session = currentSession(request);
  if (!session) return unauthorized();

  let body: { login?: unknown; note?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  const login = typeof body.login === "string" ? normalizeLogin(body.login) : "";
  if (!LOGIN_RE.test(login)) return invalidLogin();
  const note = typeof body.note === "string" ? body.note.trim().slice(0, NOTE_MAX) : "";

  const db = openDb();
  try {
    if (!isSuperAdmin(session.login)) return forbidden();
    if (superAdminLogins().includes(login)) {
      return Response.json({ ok: true, created: false, updated: false, existing: "super" });
    }
    if (envAdminLogins().includes(login)) {
      return Response.json({ ok: true, created: false, updated: false, existing: "env" });
    }
    const result = addAdminRow(db, { login, note, addedBy: session.login });
    return Response.json({ ok: true, ...result }, { status: result.created ? 201 : 200 });
  } finally {
    db.close();
  }
}

export async function DELETE(request: Request) {
  const session = currentSession(request);
  if (!session) return unauthorized();

  const login = normalizeLogin(new URL(request.url).searchParams.get("login") ?? "");
  if (!LOGIN_RE.test(login)) return invalidLogin();

  const db = openDb();
  try {
    if (!isSuperAdmin(session.login)) return forbidden();
    if (envAdminLogins().includes(login) || superAdminLogins().includes(login)) {
      return Response.json({ ok: false, error: "内置管理员不能移除" }, { status: 400 });
    }
    const rows = listAdminRows(db);
    const target = rows.find((row) => normalizeLogin(row.login) === login);
    if (!target) {
      return Response.json({ ok: false, error: "该用户不在管理员列表中" }, { status: 404 });
    }
    removeAdminRow(db, login);
    return Response.json({ ok: true });
  } finally {
    db.close();
  }
}