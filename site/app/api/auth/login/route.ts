import { randomUUID } from "node:crypto";
import { authorizeUrl } from "@/lib/github-oauth";
import { STATE_COOKIE } from "@/lib/auth-cookies";

export async function GET(request: Request) {
  const clientId = process.env.GITHUB_CLIENT_ID;
  if (!clientId) {
    return Response.json({ ok: false, error: "GitHub OAuth not configured" }, { status: 503 });
  }
  const state = randomUUID();
  const origin = new URL(request.url).origin;
  const url = authorizeUrl({ clientId, redirectUri: `${origin}/api/auth/callback`, state });
  return new Response(null, {
    status: 302,
    headers: {
      location: url,
      "set-cookie": `${STATE_COOKIE}=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`,
    },
  });
}