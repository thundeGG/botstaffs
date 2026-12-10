import { loadCatalog } from "@/lib/catalog-server";
import { currentSession } from "@/lib/auth-cookies";
import { openDb, ratingSummary, upsertRating, userRating } from "@/lib/db";

export async function GET(request: Request) {
  const slug = new URL(request.url).searchParams.get("slug");
  const bot = loadCatalog().find((b) => b.slug === slug);
  if (!bot) return Response.json({ ok: false, error: "unknown bot" }, { status: 400 });
  const session = currentSession(request);
  const db = openDb();
  try {
    const summary = ratingSummary(db, bot.slug);
    const mine = session ? userRating(db, bot.slug, session.login) : null;
    return Response.json({ ok: true, ...summary, mine, loggedIn: Boolean(session) });
  } finally {
    db.close();
  }
}

export async function POST(request: Request) {
  const session = currentSession(request);
  if (!session) return Response.json({ ok: false, error: "请先登录" }, { status: 401 });
  let body: { slug?: string; stars?: number };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  const bot = loadCatalog().find((b) => b.slug === body.slug);
  if (!bot) return Response.json({ ok: false, error: "unknown bot" }, { status: 400 });
  if (!Number.isInteger(body.stars) || body.stars! < 1 || body.stars! > 5) {
    return Response.json({ ok: false, error: "stars 需为 1-5 整数" }, { status: 400 });
  }
  const db = openDb();
  try {
    upsertRating(db, bot.slug, session.login, body.stars!);
    return Response.json({ ok: true, ...ratingSummary(db, bot.slug), mine: body.stars });
  } finally {
    db.close();
  }
}