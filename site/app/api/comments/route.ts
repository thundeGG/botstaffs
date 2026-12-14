import { loadCatalog } from "@/lib/catalog-server";
import { publish } from "@/lib/events";
import { currentSession } from "@/lib/auth-cookies";
import { isAdmin } from "@/lib/admin";
import {
  addComment,
  commentCount,
  countCommentWritesSince,
  deleteComment,
  listComments,
  openDb,
  type CommentRow,
} from "@/lib/db";

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_BODY_CHARS = 500;
const MAX_PER_MINUTE = 5;
const MAX_PER_DAY = 100;

function shape(c: CommentRow) {
  return {
    id: c.id,
    login: c.user_login,
    name: c.user_name || c.user_login,
    avatar: c.user_avatar,
    body: c.body,
    ts: c.created_at,
  };
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const slug = params.get("slug");
  const bot = loadCatalog().find((b) => b.slug === slug);
  if (!bot) return Response.json({ ok: false, error: "unknown bot" }, { status: 400 });
  const afterRaw = params.get("after");
  const after = afterRaw == null ? 0 : Number(afterRaw);
  if (!Number.isInteger(after) || after < 0) {
    return Response.json({ ok: false, error: "after 参数无效" }, { status: 400 });
  }
  const beforeRaw = params.get("before");
  const before = beforeRaw == null ? 0 : Number(beforeRaw);
  if (beforeRaw != null && (!Number.isInteger(before) || before < 1)) {
    return Response.json({ ok: false, error: "before 参数无效" }, { status: 400 });
  }
  if (afterRaw != null && beforeRaw != null) {
    return Response.json({ ok: false, error: "after 与 before 不能同时使用" }, { status: 400 });
  }
  const limitRaw = params.get("limit");
  const limit = limitRaw == null ? 50 : Number(limitRaw);
  if (!Number.isInteger(limit) || limit < 1) {
    return Response.json({ ok: false, error: "limit 参数无效" }, { status: 400 });
  }
  const session = currentSession(request);
  const db = openDb();
  try {
    const admin = isAdmin(session?.login, db);
    const comments = listComments(db, bot.slug, { afterId: after, beforeId: before, limit }).map(shape);
    return Response.json({
      ok: true,
      comments,
      count: commentCount(db, bot.slug),
      loggedIn: Boolean(session),
      me: session
        ? { login: session.login, name: session.login, avatar: session.avatar }
        : null,
      admin,
    });
  } finally {
    db.close();
  }
}

export async function POST(request: Request) {
  const session = currentSession(request);
  if (!session) return Response.json({ ok: false, error: "请先登录" }, { status: 401 });
  let input: { slug?: string; body?: unknown };
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
    }
    input = parsed as { slug?: string; body?: unknown };
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  const bot = loadCatalog().find((b) => b.slug === input.slug);
  if (!bot) return Response.json({ ok: false, error: "unknown bot" }, { status: 400 });
  if (typeof input.body !== "string") {
    return Response.json({ ok: false, error: "留言内容不能为空" }, { status: 400 });
  }
  const text = input.body.trim();
  if (text.length < 1) {
    return Response.json({ ok: false, error: "留言内容不能为空" }, { status: 400 });
  }
  // 按字符数（含 emoji 的代理对按 2 计，与前端 maxLength 一致）限制长度。
  if (text.length > MAX_BODY_CHARS) {
    return Response.json(
      { ok: false, error: `留言最多 ${MAX_BODY_CHARS} 个字符` },
      { status: 400 },
    );
  }
  const now = Date.now();
  const db = openDb();
  try {
    if (
      countCommentWritesSince(db, session.login, now - MINUTE_MS) >= MAX_PER_MINUTE ||
      countCommentWritesSince(db, session.login, now - DAY_MS) >= MAX_PER_DAY
    ) {
      return Response.json({ ok: false, error: "发言太快，休息一下" }, { status: 429 });
    }
    const row = addComment(db, {
      slug: bot.slug,
      login: session.login,
      name: session.login, // 会话里只有 login/id/avatar，没有昵称；先用 login。
      avatar: session.avatar,
      body: text,
      now,
    });
    publish(bot.slug, "comments");
    return Response.json({ ok: true, comment: shape(row) });
  } finally {
    db.close();
  }
}

export async function DELETE(request: Request) {
  const session = currentSession(request);
  if (!session) return Response.json({ ok: false, error: "请先登录" }, { status: 401 });
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id < 1) {
    return Response.json({ ok: false, error: "id 参数无效" }, { status: 400 });
  }
  const db = openDb();
  try {
    const row = db.prepare("SELECT slug FROM comments WHERE id = ?").get(id) as { slug?: string } | undefined;
    const result = deleteComment(db, id, {
      login: session.login,
      admin: isAdmin(session.login, db),
    });
    if (result === "deleted") {
      if (row?.slug) publish(row.slug, "comments");
      return Response.json({ ok: true });
    }
    if (result === "forbidden") {
      return Response.json({ ok: false, error: "只能删除自己的留言" }, { status: 403 });
    }
    return Response.json({ ok: false, error: "留言不存在" }, { status: 404 });
  } finally {
    db.close();
  }
}
