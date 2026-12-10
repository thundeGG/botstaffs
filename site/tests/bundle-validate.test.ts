import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkEntryNames, validateBundle } from "../lib/bundle-validate";

const manifest = {
  slug: "test-bot",
  name: "Test Bot",
  version: "0.1.0",
  description: { zh: "测试", en: "test" },
  category: "coding",
  tags: [],
  author: { github: "someone" },
  hosts: ["openbot", "dsh"],
};

function fixture(files: Record<string, string> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "botstaff-validate-"));
  const put = (rel: string, content: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  };
  put("bot.json", JSON.stringify(manifest));
  put("SKILL.md", "# persona");
  for (const [rel, content] of Object.entries(files)) put(rel, content);
  return dir;
}

describe("checkEntryNames", () => {
  it("rejects zip-slip and absolute entries", () => {
    expect(checkEntryNames(["a/b.txt"])).toBeNull();
    expect(checkEntryNames(["../evil"])).toMatch(/unsafe/);
    expect(checkEntryNames(["/etc/passwd"])).toMatch(/unsafe/);
  });
});

describe("validateBundle", () => {
  it("accepts a clean bundle", () => {
    const dir = fixture({ "skills/s/SKILL.md": "# skill" });
    const r = validateBundle(dir);
    expect(r.ok).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  it("requires bot.json and SKILL.md at root", () => {
    const dir = fixture();
    fs.rmSync(path.join(dir, "SKILL.md"));
    expect(validateBundle(dir)).toEqual({ ok: false, error: expect.stringContaining("SKILL.md") });
    fs.rmSync(dir, { recursive: true, force: true });
  });
  it("rejects bad slug, version and hosts", () => {
    for (const patch of [
      { slug: "Bad_Slug" },
      { version: "1.0" },
      { hosts: ["nope"] },
    ]) {
      const dir = fixture();
      fs.writeFileSync(path.join(dir, "bot.json"), JSON.stringify({ ...manifest, ...patch }));
      expect(validateBundle(dir).ok).toBe(false);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("rejects private paths and credential-like content", () => {
    const a = fixture({ "memory/secret.md": "x" });
    expect(validateBundle(a)).toEqual({ ok: false, error: expect.stringContaining("私有内容") });
    fs.rmSync(a, { recursive: true, force: true });
    const b = fixture({ "skills/s/SKILL.md": "key gho_abcdefghij1234567890abcd" });
    expect(validateBundle(b)).toEqual({ ok: false, error: expect.stringContaining("凭据") });
    fs.rmSync(b, { recursive: true, force: true });
    const c = fixture({ "skills/s/SKILL.md": "path /Users/zhanglei/secret" });
    expect(validateBundle(c).ok).toBe(false);
    fs.rmSync(c, { recursive: true, force: true });
  });
  it("allows documentation placeholder home paths", () => {
    const dir = fixture({ "skills/s/SKILL.md": "so `/Users/you/proj` becomes `Users-you-proj`" });
    expect(validateBundle(dir).ok).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});