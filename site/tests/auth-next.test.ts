import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as login } from "../app/api/auth/login/route";
import { GET as callback } from "../app/api/auth/callback/route";
import { NEXT_COOKIE, safeNextPath } from "../lib/auth-cookies";

const saved = {
  clientId: process.env.GITHUB_CLIENT_ID,
  clientSecret: process.env.GITHUB_CLIENT_SECRET,
  authSecret: process.env.AUTH_SECRET,
};

afterEach(() => {
  process.env.GITHUB_CLIENT_ID = saved.clientId;
  process.env.GITHUB_CLIENT_SECRET = saved.clientSecret;
  process.env.AUTH_SECRET = saved.authSecret;
  vi.unstubAllGlobals();
});

function loginRequest(query: string) {
  return login(new Request(`https://bot.example/api/auth/login${query}`));
}

function nextCookieValue(res: Response): string | undefined {
  const cookie = res.headers
    .getSetCookie()
    .find((c) => c.startsWith(`${NEXT_COOKIE}=`));
  return cookie?.split(";")[0].slice(NEXT_COOKIE.length + 1);
}

describe("safeNextPath", () => {
  it("keeps same-origin paths and rejects everything else", () => {
    expect(safeNextPath("/bots/pony#proposals")).toBe("/bots/pony#proposals");
    expect(safeNextPath("/")).toBe("/");
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath("//evil.example")).toBe("/");
    expect(safeNextPath("/\\evil.example")).toBe("/");
    expect(safeNextPath("bots/pony")).toBe("/");
    expect(safeNextPath("")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath(undefined)).toBe("/");
  });
});

describe("login route next= handling", () => {
  it("stores a same-origin path and still sets the state cookie", async () => {
    process.env.GITHUB_CLIENT_ID = "cid";
    const res = await loginRequest("?next=%2Fbots%2Fpony%23proposals");
    expect(res.status).toBe(302);
    expect(nextCookieValue(res)).toBe(encodeURIComponent("/bots/pony#proposals"));
    const cookies = res.headers.getSetCookie();
    expect(cookies.some((c) => c.startsWith("botstaff_oauth_state=") && c.includes("HttpOnly"))).toBe(true);
    expect(cookies.find((c) => c.startsWith(`${NEXT_COOKIE}=`))).toContain("Max-Age=600");
  });

  it("falls back to / for absolute and protocol-relative targets", async () => {
    process.env.GITHUB_CLIENT_ID = "cid";
    for (const query of ["?next=https://evil.example", "?next=//evil.example"]) {
      const res = await loginRequest(query);
      expect(nextCookieValue(res)).toBe(encodeURIComponent("/"));
    }
  });
});

describe("callback redirect", () => {
  it("returns to the stored path and clears the cookie", async () => {
    process.env.GITHUB_CLIENT_ID = "cid";
    process.env.GITHUB_CLIENT_SECRET = "secret";
    process.env.AUTH_SECRET = "auth-secret";
    vi.stubGlobal("fetch", async (url: string) => {
      if (String(url).includes("access_token")) return Response.json({ access_token: "tok" });
      return Response.json({ login: "fano", id: 7, avatar_url: "a" });
    });
    const stateCookie = "botstaff_oauth_state=s1";
    const storedNextCookie = `${NEXT_COOKIE}=${encodeURIComponent("/bots/pony#proposals")}`;
    const res = await callback(
      new Request("https://bot.example/api/auth/callback?code=c&state=s1", {
        headers: { cookie: `${stateCookie}; ${storedNextCookie}` },
      }),
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/bots/pony#proposals");
    const cookies = res.headers.getSetCookie();
    expect(cookies.some((c) => c.startsWith("botstaff_session=") && c.includes("HttpOnly"))).toBe(true);
    expect(cookies.some((c) => c.startsWith(`${NEXT_COOKIE}=;`) && c.includes("Max-Age=0"))).toBe(true);
  });

  it("redirects to / when the stored target or cookie is unsafe", async () => {
    process.env.GITHUB_CLIENT_ID = "cid";
    process.env.GITHUB_CLIENT_SECRET = "secret";
    process.env.AUTH_SECRET = "auth-secret";
    vi.stubGlobal("fetch", async (url: string) => {
      if (String(url).includes("access_token")) return Response.json({ access_token: "tok" });
      return Response.json({ login: "fano", id: 7, avatar_url: "a" });
    });
    for (const stored of [encodeURIComponent("//evil.example"), "%E0%A4%A", "", encodeURIComponent("https://evil.example")]) {
      const res = await callback(
        new Request("https://bot.example/api/auth/callback?code=c&state=s1", {
          headers: { cookie: `botstaff_oauth_state=s1; ${NEXT_COOKIE}=${stored}` },
        }),
      );
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/");
    }
  });
});

describe("safeNextPath hardening", () => {
  it("rejects control characters, backslashes and non-ASCII", () => {
    for (const bad of [
      "/\t/evil.example",
      "/\n/evil",
      "/\r\n/evil",
      "/bots\\evil.example",
      "/机器人",
      "/\u0000",
    ]) {
      expect(safeNextPath(bad)).toBe("/");
    }
    expect(safeNextPath("/bots/pony#proposals")).toBe("/bots/pony#proposals");
    expect(safeNextPath("/leaderboard?period=all")).toBe("/leaderboard?period=all");
    expect(safeNextPath("/")).toBe("/");
  });
});

describe("login route rejects tab-smuggled next", () => {
  it("stores / for ?next=/%09/evil.example and sets safe cookie flags", async () => {
    process.env.GITHUB_CLIENT_ID = "cid";
    const res = await loginRequest("?next=%2F%09%2Fevil.example");
    expect(res.status).toBe(302);
    expect(nextCookieValue(res)).toBe("%2F");
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith(`${NEXT_COOKIE}=`)) ?? "";
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
  });
});

describe("callback never 502s on an unsafe next cookie", () => {
  it("redirects to / for CRLF and non-ASCII targets", async () => {
    process.env.GITHUB_CLIENT_ID = "cid";
    process.env.GITHUB_CLIENT_SECRET = "secret";
    process.env.AUTH_SECRET = "auth-secret";
    vi.stubGlobal("fetch", async (url: string) => {
      if (String(url).includes("access_token")) return Response.json({ access_token: "tok" });
      return Response.json({ login: "fano", id: 7, avatar_url: "a" });
    });
    for (const stored of [
      encodeURIComponent("/\r\n/evil"),
      encodeURIComponent("/机器人"),
      encodeURIComponent("/\t/evil.example"),
    ]) {
      const res = await callback(
        new Request("https://bot.example/api/auth/callback?code=c&state=s1", {
          headers: { cookie: `botstaff_oauth_state=s1; ${NEXT_COOKIE}=${stored}` },
        }),
      );
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/");
      expect(res.headers.getSetCookie().some((c) => c.startsWith("botstaff_session="))).toBe(true);
    }
  });
});
