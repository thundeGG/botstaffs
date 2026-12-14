import { exchangeCode, fetchGithubUser } from "@/lib/github-oauth";
import { signSession } from "@/lib/session";
import {
  clearedNextCookie,
  getCookie,
  NEXT_COOKIE,
  safeNextPath,
  sessionCookie,
  STATE_COOKIE,
} from "@/lib/auth-cookies";

const WEEK_SEC = 7 * 24 * 60 * 60;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  const authSecret = process.env.AUTH_SECRET;
  if (!code || !state || !clientId || !clientSecret || !authSecret) {
    return Response.json({ ok: false, error: "bad callback" }, { status: 400 });
  }
  if (getCookie(request, STATE_COOKIE) !== state) {
    return Response.json({ ok: false, error: "state mismatch" }, { status: 403 });
  }
  try {
    const token = await exchangeCode({ clientId, clientSecret, code });
    const user = await fetchGithubUser(token);
    const session = signSession(
      { login: user.login, id: user.id, avatar: user.avatar_url, exp: Date.now() + WEEK_SEC * 1000 },
      authSecret,
    );
    const rawNext = getCookie(request, NEXT_COOKIE) ?? "";
    let decodedNext = "";
    try {
      decodedNext = decodeURIComponent(rawNext);
    } catch {
      // Malformed cookie: fall back to the home page.
    }
    const next = safeNextPath(decodedNext);
    const headers = new Headers({ location: next });
    headers.append("set-cookie", sessionCookie(session, WEEK_SEC));
    headers.append("set-cookie", clearedNextCookie());
    return new Response(null, { status: 302, headers });
  } catch {
    return Response.json({ ok: false, error: "oauth exchange failed" }, { status: 502 });
  }
}