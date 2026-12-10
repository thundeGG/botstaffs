import { createHash } from "node:crypto";
import { loadCatalog } from "@/lib/catalog-server";
import { openDb, recordInstall } from "@/lib/db";

export async function POST(request: Request) {
  let body: { slug?: string; version?: string; host?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  const bot = loadCatalog().find((b) => b.slug === body.slug);
  if (!bot || !body.version || !body.host || !bot.hosts.includes(body.host)) {
    return Response.json({ ok: false, error: "unknown bot/version/host" }, { status: 400 });
  }
  const ip = (request.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const ua = request.headers.get("user-agent") ?? "";
  const fingerprint = createHash("sha256").update(`${ip}|${ua}`).digest("hex");
  const db = openDb();
  try {
    const { counted } = recordInstall(db, {
      slug: bot.slug,
      version: body.version,
      host: body.host,
      fingerprint,
    });
    return Response.json({ ok: true, counted });
  } finally {
    db.close();
  }
}