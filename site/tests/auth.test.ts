import { describe, expect, it } from "vitest";
import { signSession, verifySession, type Session } from "../lib/session";
import { authorizeUrl, exchangeCode, fetchGithubUser } from "../lib/github-oauth";

const secret = "test-secret";
const session: Session = { login: "thundeGG", id: 1, avatar: "https://a/x.png", exp: 2_000_000_000_000 };

describe("session cookie", () => {
  it("round-trips a signed session", () => {
    const token = signSession(session, secret);
    expect(verifySession(token, secret, 1_000_000_000_000)).toEqual(session);
  });
  it("rejects tampering, wrong secret and expiry", () => {
    const token = signSession(session, secret);
    expect(verifySession(`${token}x`, secret)).toBeNull();
    expect(verifySession(token, "other")).toBeNull();
    expect(verifySession(token, secret, 2_000_000_000_001)).toBeNull();
    expect(verifySession(undefined, secret)).toBeNull();
    expect(verifySession("garbage", secret)).toBeNull();
  });
});

describe("github oauth", () => {
  it("builds the authorize URL with state and redirect", () => {
    const url = new URL(authorizeUrl({ clientId: "cid", redirectUri: "https://bot.revis.cn/cb", state: "s1" }));
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("cid");
    expect(url.searchParams.get("state")).toBe("s1");
    expect(url.searchParams.get("scope")).toBe("read:user");
  });
  it("exchanges a code and fetches the user via injected fetch", async () => {
    const calls: string[] = [];
    const stub: typeof fetch = async (url) => {
      calls.push(String(url));
      if (String(url).includes("access_token")) {
        return Response.json({ access_token: "tok" });
      }
      return Response.json({ login: "thundeGG", id: 1, avatar_url: "a" });
    };
    const token = await exchangeCode({ clientId: "c", clientSecret: "s", code: "x" }, stub);
    expect(token).toBe("tok");
    const user = await fetchGithubUser(token, stub);
    expect(user.login).toBe("thundeGG");
    expect(calls).toEqual([
      "https://github.com/login/oauth/access_token",
      "https://api.github.com/user",
    ]);
  });
  it("rejects a failed exchange", async () => {
    const stub: typeof fetch = async () => Response.json({ error: "bad_verification_code" });
    await expect(exchangeCode({ clientId: "c", clientSecret: "s", code: "x" }, stub)).rejects.toThrow(
      "bad_verification_code",
    );
  });
});