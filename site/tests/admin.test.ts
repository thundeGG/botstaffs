import { afterEach, describe, expect, it } from "vitest";
import { isAdmin } from "../lib/admin";
import { signSession } from "../lib/session";
import { GET, POST } from "../app/api/admin/submissions/route";

const SECRET = "admin-test-secret";
process.env.AUTH_SECRET = SECRET;

function cookieFor(login: string): string {
  const token = signSession({ login, id: 1, avatar: "a", exp: Date.now() + 3600_000 }, SECRET);
  return `botstaff_session=${token}`;
}

afterEach(() => {
  delete process.env.ADMIN_LOGINS;
});

describe("isAdmin", () => {
  it("defaults to the owner and honors ADMIN_LOGINS", () => {
    expect(isAdmin("thundeGG")).toBe(true);
    expect(isAdmin("someone")).toBe(false);
    expect(isAdmin(undefined)).toBe(false);
    process.env.ADMIN_LOGINS = "alice, bob";
    expect(isAdmin("bob")).toBe(true);
    expect(isAdmin("thundeGG")).toBe(false);
  });

  it("always admits the super admin", () => {
    process.env.ADMIN_LOGINS = "alice";
    expect(isAdmin("zhangleidev")).toBe(true);
    expect(isAdmin("someone")).toBe(false);
  });
});

describe("admin submissions API gates", () => {
  it("rejects anonymous and non-admin callers", async () => {
    const anon = await GET(new Request("http://x/api/admin/submissions"));
    expect(anon.status).toBe(401);
    const nonAdmin = await GET(
      new Request("http://x/api/admin/submissions", { headers: { cookie: cookieFor("random") } }),
    );
    expect(nonAdmin.status).toBe(403);
  });
  it("lists for the admin and validates the action id", async () => {
    const res = await GET(
      new Request("http://x/api/admin/submissions", { headers: { cookie: cookieFor("thundeGG") } }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.submissions)).toBe(true);
    const bad = await POST(
      new Request("http://x/api/admin/submissions", {
        method: "POST",
        headers: { cookie: cookieFor("thundeGG"), "content-type": "application/json" },
        body: JSON.stringify({ action: "reject" }),
      }),
    );
    expect(bad.status).toBe(400);
  });
});