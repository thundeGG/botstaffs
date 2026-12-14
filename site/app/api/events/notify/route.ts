import { timingSafeEqual } from "node:crypto";
import { loadCatalog } from "@/lib/catalog-server";
import { publish } from "@/lib/events";

function sameSecret(actual: string, expected: string): boolean {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const secret = process.env.EVENTS_NOTIFY_SECRET;
  if (!secret) return Response.json({ ok: false, error: "unavailable" }, { status: 503 });
  const provided = request.headers.get("x-events-secret") ?? "";
  if (!sameSecret(provided, secret)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  let input: unknown;
  try { input = await request.json(); } catch { return Response.json({ ok: false, error: "invalid json" }, { status: 400 }); }
  const slug = input && typeof input === "object" && !Array.isArray(input) ? (input as { slug?: unknown }).slug : null;
  if (typeof slug !== "string" || !loadCatalog().some((bot) => bot.slug === slug)) {
    return Response.json({ ok: false, error: "unknown bot" }, { status: 400 });
  }
  publish(slug, "proposals");
  return Response.json({ ok: true });
}
