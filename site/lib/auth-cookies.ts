import { verifySession, type Session } from "./session";

export const SESSION_COOKIE = "botstaff_session";
export const STATE_COOKIE = "botstaff_oauth_state";
export const NEXT_COOKIE = "botstaff_oauth_next";

// After login we only ever send the user back to a same-origin path.
// Rejected: absolute URLs, protocol-relative ("//evil"), any backslash
// (browsers treat "/\evil" as "//evil"), and anything that is not printable
// ASCII. WHATWG URL parsing strips TAB/CR/LF, so "/\t/evil" would turn into
// "//evil" in the browser, and Header values reject CR/LF and non-ASCII
// outright (which used to surface as a 502 after a successful OAuth round).
export function safeNextPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/")) return "/";
  if (value.startsWith("//") || value.includes("\\")) return "/";
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) return "/";
  }
  return value;
}

export function nextCookie(path: string, maxAgeSec: number): string {
  return `${NEXT_COOKIE}=${encodeURIComponent(path)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

export function clearedNextCookie(): string {
  return `${NEXT_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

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