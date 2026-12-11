import { describe, expect, it } from "vitest";
import { signSession } from "../lib/session";
import { GET, POST } from "../app/api/admin/bots/route";

const SECRET = "delist-test-secret";
process.env.AUTH_SECRET = SECRET;

function cookieFor(login: string): string {
  const token = signSession({ login, id: 1, avatar: "a", exp: Date.now() + 3600_000 }, SECRET);
  return `botstaff_session=${token}`;
}

describe("admin bots (delist) gates", () => {
  it("rejects anonymous and non-admin", async () => {
    expect((await GET(new Request("http://x/api/admin/bots"))).status).toBe(401);
    const nonAdmin = await GET(
      new Request("http://x/api/admin/bots", { headers: { cookie: cookieFor("random") } }),
    );
    expect(nonAdmin.status).toBe(403);
  });
  it("lists the index for admins and validates slug on delist", async () => {
    const res = await GET(
      new Request("http://x/api/admin/bots", { headers: { cookie: cookieFor("thundeGG") } }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.bots)).toBe(true);
    const bad = await POST(
      new Request("http://x/api/admin/bots", {
        method: "POST",
        headers: { cookie: cookieFor("thundeGG"), "content-type": "application/json" },
        body: JSON.stringify({ slug: "../etc" }),
      }),
    );
    expect(bad.status).toBe(400);
  });
});