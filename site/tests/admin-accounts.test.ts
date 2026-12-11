import { describe, expect, it } from "vitest";
import { openDb } from "../lib/db";
import { addAccount, listAccounts, removeAccount, verifyAccount } from "../lib/admin-accounts";
import { isAdmin } from "../lib/admin";
import { POST as login } from "../app/api/admin/login/route";

process.env.AUTH_SECRET = "accounts-test-secret";

describe("password admin accounts", () => {
  it("adds, verifies, recognizes and removes an account", () => {
    const db = openDb();
    addAccount(db, "OpsBot", "pw-12345678", "boss");
    expect(listAccounts(db).map((a) => a.login)).toContain("opsbot");
    expect(verifyAccount(db, "opsbot", "pw-12345678")).toBe(true);
    expect(verifyAccount(db, "opsbot", "wrong")).toBe(false);
    expect(isAdmin("opsbot")).toBe(true);
    expect(removeAccount(db, "opsbot")).toBe(true);
    expect(isAdmin("opsbot")).toBe(false);
    expect(verifyAccount(db, "opsbot", "pw-12345678")).toBe(false);
    db.close();
  });

  it("logs in with a DB account and rejects bad password", async () => {
    const db = openDb();
    addAccount(db, "logintest", "pw-12345678", "boss");
    db.close();
    const req = (password: string, ip: string) =>
      login(
        new Request("http://x/api/admin/login", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": ip },
          body: JSON.stringify({ user: "logintest", password }),
        }),
      );
    const ok = await req("pw-12345678", "10.1.0.1");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("set-cookie")).toContain("botstaff_session=");
    const bad = await req("nope", "10.1.0.2");
    expect(bad.status).toBe(401);
    const db2 = openDb();
    removeAccount(db2, "logintest");
    db2.close();
  });
});