import { createHash } from "node:crypto";
import { loadCatalog } from "@/lib/catalog-server";
import { openDb, recordHire } from "@/lib/db";

export async function POST(request: Request) {
  let body: { slug?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  const bot = loadCatalog().find((b) => b.slug === body.slug);
  if (!bot) return Response.json({ ok: false, error: "unknown bot" }, { status: 400 });
  const ip = (request.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const ua = request.headers.get("user-agent") ?? "";
  const fingerprint = createHash("sha256").update(`${ip}|${ua}`).digest("hex");
  const db = openDb();
  try {
    const count = recordHire(db, bot.slug, fingerprint);
    return Response.json({ ok: true, count });
  } finally {
    db.close();
  }
}