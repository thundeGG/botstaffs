import { currentSession } from "@/lib/auth-cookies";
import { isAdmin } from "@/lib/admin";
import { openDb } from "@/lib/db";
import { addAccount, listAccounts, removeAccount } from "@/lib/admin-accounts";

function gate(request: Request) {
  const session = currentSession(request);
  if (!session) return { error: Response.json({ ok: false, error: "请先登录" }, { status: 401 }) };
  if (!isAdmin(session.login)) return { error: Response.json({ ok: false, error: "无审核权限" }, { status: 403 }) };
  return { session };
}

export async function GET(request: Request) {
  const g = gate(request);
  if (g.error) return g.error;
  const db = openDb();
  try {
    return Response.json({ ok: true, accounts: listAccounts(db) });
  } finally {
    db.close();
  }
}

export async function POST(request: Request) {
  const g = gate(request);
  if (g.error) return g.error;
  let body: { login?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  const login = (body.login ?? "").trim();
  const password = body.password ?? "";
  if (!/^[a-zA-Z0-9_-]{3,32}$/.test(login)) {
    return Response.json({ ok: false, error: "账号需为 3-32 位字母/数字/_/-" }, { status: 400 });
  }
  if (password.length < 8) {
    return Response.json({ ok: false, error: "密码至少 8 位" }, { status: 400 });
  }
  if (login === process.env.ADMIN_USER) {
    return Response.json({ ok: false, error: "该账号已由环境变量配置" }, { status: 409 });
  }
  const db = openDb();
  try {
    if (listAccounts(db).some((a) => a.login === login)) {
      return Response.json({ ok: false, error: "账号已存在" }, { status: 409 });
    }
    addAccount(db, login, password, g.session!.login);
    return Response.json({ ok: true, login });
  } finally {
    db.close();
  }
}

export async function DELETE(request: Request) {
  const g = gate(request);
  if (g.error) return g.error;
  let body: { login?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  const login = (body.login ?? "").trim();
  if (!login || login === process.env.ADMIN_USER || login === g.session!.login) {
    return Response.json({ ok: false, error: "不能删除环境变量账号或当前登录账号" }, { status: 400 });
  }
  const db = openDb();
  try {
    const removed = removeAccount(db, login);
    return Response.json({ ok: removed, error: removed ? undefined : "账号不存在" });
  } finally {
    db.close();
  }
}