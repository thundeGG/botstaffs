import { verifySession, type Session } from "./session";

export const SESSION_COOKIE = "botstaff_session";
export const STATE_COOKIE = "botstaff_oauth_state";

export function getCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return undefined;
}

export function currentSession(request: Request): Session | null {
  const secret = process.env.AUTH_SECRET;
  if (!secret) return null;
  return verifySession(getCookie(request, SESSION_COOKIE), secret);
}

export function sessionCookie(token: string, maxAgeSec: number): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`;
}