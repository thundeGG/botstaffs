import { createHmac, timingSafeEqual } from "node:crypto";

export type Session = {
  login: string;
  id: number;
  avatar: string;
  exp: number;
};

const b64url = (s: string) => Buffer.from(s).toString("base64url");

export function signSession(session: Session, secret: string): string {
  const payload = b64url(JSON.stringify(session));
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySession(
  token: string | undefined,
  secret: string,
  now = Date.now(),
): Session | null {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot < 1) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Session;
    if (typeof session.login !== "string" || session.exp < now) return null;
    return session;
  } catch {
    return null;
  }
}