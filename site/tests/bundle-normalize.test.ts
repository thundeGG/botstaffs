import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { normalizeBundle } from "../lib/bundle-normalize";
import { validateBundle } from "../lib/bundle-validate";

function snapshotFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "botstaff-normalize-"));
  const wrap = path.join(dir, "Pony");
  const put = (rel: string, content: string) => {
    fs.mkdirSync(path.dirname(path.join(wrap, rel)), { recursive: true });
    fs.writeFileSync(path.join(wrap, rel), content);
  };
  put("bot.json", JSON.stringify({
    schemaVersion: 1,
    name: "Pony",
    title: "Lazy senior dev",
    description: "You are Pony, a lazy senior developer.",
    canonicalBotId: "agent-x",
    harnessIds: { dsh: "session-x" },
    memoryPath: "/Volumes/Work/Bots/Pony",
    model: "auto/x",
  }));
  put("identity.md", "# Pony\n\nLazy senior dev persona.\n- OpenBot workspace: `/Users/zhanglei/OpenBot/Agents/agent-x`\n");
  put("MEMORY.md", "private memory");
  put("skills-lock.json", "{}");
  put(".DS_Store", "x");
  put("bot.json.bak-123", "{}");
  put("skills/ponytail/SKILL.md", "# ponytail");
  fs.mkdirSync(path.join(dir, "__MACOSX"), { recursive: true });
  fs.writeFileSync(path.join(dir, "__MACOSX", "._Pony"), "x");
  return dir;
}

describe("normalizeBundle", () => {
  it("unwraps, strips junk/private, adapts manifest and derives persona", () => {
    const dir = snapshotFixture();
    const report = normalizeBundle(dir);
    expect(report.wrapper).toBe("Pony");
    expect(report.stripped.some((s) => s.includes("__MACOSX"))).toBe(true);
    expect(report.stripped.some((s) => s.includes("MEMORY.md"))).toBe(true);
    expect(report.stripped.some((s) => s.includes("skills-lock.json"))).toBe(true);
    expect(report.generated).toEqual(["SKILL.md"]);
    expect(fs.existsSync(path.join(dir, "identity.md"))).toBe(false);
    const m = JSON.parse(fs.readFileSync(path.join(dir, "bot.json"), "utf8"));
    expect(m.slug).toBe("pony");
    expect(m.version).toBe("0.1.0");
    expect(m.description).toEqual({ zh: "You are Pony, a lazy senior developer.", en: "You are Pony, a lazy senior developer." });
    expect(m.hosts).toEqual(["openbot", "dsh", "orca", "generic"]);
    expect(m.harnessIds).toBeUndefined();
    expect(m.memoryPath).toBeUndefined();
    expect(fs.readFileSync(path.join(dir, "SKILL.md"), "utf8")).toContain("Lazy senior dev persona.");
    expect(fs.readFileSync(path.join(dir, "SKILL.md"), "utf8")).not.toContain("/Users/");
    expect(validateBundle(dir).ok).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("leaves an already-clean bundle untouched", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "botstaff-clean-"));
    fs.writeFileSync(path.join(dir, "bot.json"), JSON.stringify({
      slug: "clean-bot", name: "Clean", version: "1.0.0",
      description: { zh: "中", en: "en" }, category: "coding", tags: [], hosts: ["dsh"],
    }));
    fs.writeFileSync(path.join(dir, "SKILL.md"), "# clean");
    const report = normalizeBundle(dir);
    expect(report.wrapper).toBeNull();
    expect(report.stripped).toEqual([]);
    expect(report.generated).toEqual([]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});