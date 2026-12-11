import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { signSession } from "../lib/session";
import { openDb } from "../lib/db";
import { GET as meGET } from "../app/api/auth/me/route";
import { DELETE, GET, POST } from "../app/api/admin/users/route";

const SECRET = "{{SECRET_bqv7k4mf}}";
const SUPER = "zhangleidev";
process.env.AUTH_SECRET = SECRET;
process.env.ADMIN_LOGINS = "envadmin";
delete process.env.ADMIN_USER;
delete process.env.SUPER_ADMIN_LOGINS;

function cookieFor(login: string): string {
  const token = signSession({ login, id: 1, avatar: "a", exp: Date.now() + 3600_000 }, SECRET);
  return `botstaff_session=${token}`;
}

function request(
  method: "GET" | "POST" | "DELETE",
  opts: { login?: string; body?: unknown; query?: string } = {},
): Request {
  const headers: Record<string, string> = {};
  if (opts.login) headers.cookie = cookieFor(opts.login);
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  return new Request(`http://x/api/admin/users${opts.query ?? ""}`, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

beforeEach(() => {
  process.env.ADMIN_LOGINS = "envadmin";
  delete process.env.ADMIN_USER;
  delete process.env.SUPER_ADMIN_LOGINS;
  const db = openDb();
  db.prepare("DELETE FROM admins").run();
  db.close();
});

afterAll(() => {
  process.env.ADMIN_LOGINS = "envadmin";
  delete process.env.ADMIN_USER;
  delete process.env.SUPER_ADMIN_LOGINS;
});

describe("admin users API", () => {
  it("requires login and super admin rights", async () => {
    expect((await GET(request("GET"))).status).toBe(401);
    expect((await GET(request("GET", { login: "random" }))).status).toBe(403);
    // A regular admin may use the review console but cannot manage admins.
    expect((await GET(request("GET", { login: "envadmin" }))).status).toBe(403);
  });

  it("reports superAdmin on /api/auth/me", async () => {
    const asSuper = await meGET(
      new Request("http://x/api/auth/me", { headers: { cookie: cookieFor(SUPER) } }),
    );
    expect(await asSuper.json()).toMatchObject({ admin: true, superAdmin: true });

    const asAdmin = await meGET(
      new Request("http://x/api/auth/me", { headers: { cookie: cookieFor("envadmin") } }),
    );
    expect(await asAdmin.json()).toMatchObject({ admin: true, superAdmin: false });
  });

  it("lists super and env admins as read-only entries", async () => {
    const res = await GET(request("GET", { login: SUPER }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.admins).toContainEqual({
      login: SUPER,
      note: "",
      added_by: "",
      ts: 0,
      source: "super",
    });
    expect(data.admins).toContainEqual({
      login: "envadmin",
      note: "",
      added_by: "",
      ts: 0,
      source: "env",
    });
  });

  it("validates the login format", async () => {
    const res = await POST(request("POST", { login: SUPER, body: { login: "bad login" } }));
    expect(res.status).toBe(400);
  });

  it("adds, updates the note, and removes a db admin", async () => {
    const created = await POST(
      request("POST", { login: SUPER, body: { login: "Alice", note: "运营" } }),
    );
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ ok: true, created: true, updated: false });

    const listed = await (await GET(request("GET", { login: SUPER }))).json();
    expect(listed.admins).toContainEqual({
      login: "alice",
      note: "运营",
      added_by: SUPER,
      ts: expect.any(Number),
      source: "db",
    });

    const updated = await POST(
      request("POST", { login: SUPER, body: { login: "alice", note: "新备注" } }),
    );
    expect(updated.status).toBe(200);
    expect(await updated.json()).toEqual({ ok: true, created: false, updated: true });

    const removed = await DELETE(request("DELETE", { login: SUPER, query: "?login=alice" }));
    expect(removed.status).toBe(200);
    const after = await (await GET(request("GET", { login: SUPER }))).json();
    expect(after.admins.some((a: { login: string }) => a.login === "alice")).toBe(false);
  });

  it("does not store built-in admins", async () => {
    const superAdmin = await POST(
      request("POST", { login: SUPER, body: { login: SUPER } }),
    );
    expect(superAdmin.status).toBe(200);
    expect(await superAdmin.json()).toMatchObject({ ok: true, created: false, existing: "super" });

    const envAdmin = await POST(
      request("POST", { login: SUPER, body: { login: "envadmin" } }),
    );
    expect(await envAdmin.json()).toMatchObject({ ok: true, created: false, existing: "env" });
  });

  it("does not remove env or super admins", async () => {
    const env = await DELETE(request("DELETE", { login: SUPER, query: "?login=envadmin" }));
    expect(env.status).toBe(400);
    const superAdmin = await DELETE(request("DELETE", { login: SUPER, query: "?login=zhangleidev" }));
    expect(superAdmin.status).toBe(400);
  });

  it("returns 404 for unknown admins", async () => {
    const res = await DELETE(request("DELETE", { login: SUPER, query: "?login=nobody" }));
    expect(res.status).toBe(404);
  });
});