import { afterEach, describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../lib/admin-auth";
import { isAdmin } from "../lib/admin";
import { POST } from "../app/api/admin/login/route";

process.env.AUTH_SECRET = "pw-test-secret";
process.env.ADMIN_USER = "boss";
process.env.ADMIN_PASSWORD_HASH = hashPassword("s3cret");

afterEach(() => {
  delete process.env.ADMIN_USER;
  process.env.ADMIN_USER = "boss";
});

describe("password hashing", () => {
  it("round-trips and rejects wrong or malformed input", () => {
    const stored = hashPassword("s3cret");
    expect(stored.startsWith("scrypt.")).toBe(true);
    expect(verifyPassword("s3cret", stored)).toBe(true);
    expect(verifyPassword("wrong", stored)).toBe(false);
    expect(verifyPassword("s3cret", undefined)).toBe(false);
    expect(verifyPassword("s3cret", "garbage")).toBe(false);
    expect(hashPassword("s3cret")).not.toBe(stored); // random salt
  });
});

describe("isAdmin with password account", () => {
  it("accepts ADMIN_USER and the GitHub allowlist", () => {
    expect(isAdmin("boss")).toBe(true);
    expect(isAdmin("thundeGG")).toBe(true);
    expect(isAdmin("random")).toBe(false);
  });
});

describe("admin password login route", () => {
  const call = (body: unknown, ip: string) =>
    POST(
      new Request("http://x/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": ip },
        body: JSON.stringify(body),
      }),
    );

  it("rejects wrong credentials and issues a session on success", async () => {
    const bad = await call({ user: "boss", password: "nope" }, "10.0.0.1");
    expect(bad.status).toBe(401);
    const ok = await call({ user: "boss", password: "s3cret" }, "10.0.0.2");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("set-cookie")).toContain("botstaff_session=");
  });

  it("locks an ip after five failures", async () => {
    for (let i = 0; i < 5; i++) {
      const r = await call({ user: "boss", password: "nope" }, "10.0.0.9");
      expect(r.status).toBe(401);
    }
    const locked = await call({ user: "boss", password: "s3cret" }, "10.0.0.9");
    expect(locked.status).toBe(429);
  });
});