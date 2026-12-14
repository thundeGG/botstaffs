import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { zipSync, strToU8 } from "fflate";
import { signSession, type Session } from "../lib/session";
import { SESSION_COOKIE } from "../lib/auth-cookies";

// 路由用 process.cwd() 找 ../bots 和 data/uploads，所以造 <tmp>/site 当工作目录，
// <tmp>/bots 当市场目录，chdir 过去后再调用 POST。bundle-normalize 还会从
// ../scripts/description-zh.json 读 zh 词典，同样把仓库里那份复制进 <tmp>/scripts/。
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "upload-route-"));
const siteDir = path.join(tmpRoot, "site");
const botsDir = path.join(tmpRoot, "bots");
const scriptsDir = path.join(tmpRoot, "scripts");
const dbFile = path.join(tmpRoot, "botstaffs.db");
const secret = "upload-route-secret";
let cwd0: string;

beforeAll(() => {
  fs.mkdirSync(siteDir, { recursive: true });
  fs.mkdirSync(botsDir, { recursive: true });
  fs.mkdirSync(scriptsDir, { recursive: true });
  fs.copyFileSync(
    path.join(process.cwd(), "..", "scripts", "description-zh.json"),
    path.join(scriptsDir, "description-zh.json"),
  );
  cwd0 = process.cwd();
  process.chdir(siteDir);
  process.env.BOTSTAFFS_DB = dbFile;
  process.env.AUTH_SECRET = secret;
});

afterAll(() => {
  process.chdir(cwd0);
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

function sessionCookie(): string {
  const session: Session = {
    login: "fan123",
    id: 42,
    avatar: "https://a/x.png",
    exp: Date.now() + 60_000,
  };
  return `${SESSION_COOKIE}=${signSession(session, secret)}`;
}

function bundleZip(slug: string): Uint8Array {
  const manifest = {
    slug,
    name: "Pony",
    version: "1.0.0",
    description: { zh: "测试", en: "test" },
    category: "fun",
    tags: ["x"],
    hosts: ["orca"],
  };
  return zipSync({
    "bot.json": strToU8(`${JSON.stringify(manifest, null, 2)}\n`),
    "SKILL.md": strToU8("# Pony\n\n一个测试人设。\n"),
    "skills/foo/SKILL.md": strToU8("---\nname: foo\ndescription: a foo skill\n---\n"),
  });
}

function uploadRequest(bytes: Uint8Array): Request {
  const form = new FormData();
  const part = new Blob([bytes.buffer as ArrayBuffer], { type: "application/zip" });
  form.set("bundle", new File([part], "bundle.zip", { type: "application/zip" }));
  return new Request("https://bot.example/api/bots/upload", {
    method: "POST",
    headers: { cookie: sessionCookie() },
    body: form,
  });
}

describe("POST /api/bots/upload", () => {
  it("stores a pending submission without touching bots/<slug>/", async () => {
    const { POST } = await import("../app/api/bots/upload/route");
    const slug = `pony-${randomUUID().slice(0, 8)}`;
    const res = await POST(uploadRequest(bundleZip(slug)));
    const body = await res.json();

    expect(body.ok).toBe(true);
    expect(body.status).toBe("pending");
    expect(body.slug).toBe(slug);

    // 核心断言：审核前 bots/<slug>/ 一个字节都没写。
    expect(fs.existsSync(path.join(botsDir, slug))).toBe(false);
    // 上传物只落在 site/data/uploads/<slug>-<version>.zip。
    expect(fs.existsSync(path.join(siteDir, "data", "uploads", `${slug}-1.0.0.zip`))).toBe(true);

    const { openDb } = await import("../lib/db");
    const db = openDb();
    try {
      const row = db
        .prepare("SELECT status, author_login FROM submissions WHERE slug = ? AND version = ?")
        .get(slug, "1.0.0") as { status: string; author_login: string } | undefined;
      expect(row?.status).toBe("pending");
      expect(row?.author_login).toBe("fan123");
    } finally {
      db.close();
    }
  });

  it("rejects an unauthenticated upload", async () => {
    const { POST } = await import("../app/api/bots/upload/route");
    const req = new Request("https://bot.example/api/bots/upload", {
      method: "POST",
      body: new FormData(),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });
});
