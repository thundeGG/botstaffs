import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { planFiles, build } from "../scripts/build-bundle.mjs";

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "botstaffs-test-"));
  const src = path.join(root, "source");
  const bot = path.join(root, "bot");
  const put = (p, s = "x") => {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, s);
  };
  put(path.join(bot, "bot.json"), JSON.stringify({ slug: "t", version: "0.0.1" }));
  put(path.join(bot, "SKILL.md"), "# t");
  put(path.join(bot, "bundle.config.json"), JSON.stringify({
    source: src,
    copyDirs: ["skills", "routines"],
    excludeSkills: ["private-skill"],
    excludePatterns: [".DS_Store", ".bak-", "skills-lock.json"],
  }));
  put(path.join(src, "skills", "good", "SKILL.md"), "---\nname: \"Good Skill\"\ndescription: \"does good things\"\n---\n# body");
  put(path.join(src, "skills", "private-skill", "SKILL.md"));
  put(path.join(src, "skills", "good", ".DS_Store"));
  put(path.join(src, "skills", "good", "old.md.bak-123"));
  put(path.join(src, "skills-lock.json"));
  put(path.join(src, "routines", "r.json"), JSON.stringify({ id: "private-id", name: "r", active: false, schedule: { kind: "weekly", weekday: 1, time: "08:00" }, instruction: "do" }));
  put(path.join(src, "memory", "secret.md"));
  return { root, bot };
}

test("planFiles keeps public files and drops private ones", () => {
  const { root, bot } = fixture();
  const rels = planFiles(bot).files.map((f) => f.rel).sort();
  assert.deepEqual(rels, [
    "SKILL.md", "bot.json", "routines/r.json", "skills/good/SKILL.md",
  ]);
  fs.rmSync(root, { recursive: true, force: true });
});

test("rebuilds of unchanged content are byte-identical", () => {
  const { root, bot } = fixture();
  const out = path.join(root, "dist");
  const a = build(bot, out);
  const b = build(bot, out);
  assert.equal(a.sha256, b.sha256);
  fs.rmSync(root, { recursive: true, force: true });
});

test("build emits resume metadata without private ids", () => {
  const { root, bot } = fixture();
  build(bot, path.join(root, "dist"));
  const skills = JSON.parse(fs.readFileSync(path.join(bot, "skills.json"), "utf8"));
  assert.deepEqual(skills, [{ name: "Good Skill", description: "does good things" }]);
  const routines = JSON.parse(fs.readFileSync(path.join(bot, "routines.json"), "utf8"));
  assert.deepEqual(routines, [
    { name: "r", active: false, schedule: { kind: "weekly", weekday: 1, time: "08:00" }, instruction: "do" },
  ]);
  fs.rmSync(root, { recursive: true, force: true });
});

test("build produces zip whose listing matches the plan and sha256 in index", () => {
  const { root, bot } = fixture();
  const out = path.join(root, "dist");
  const r = build(bot, out);
  assert.equal(r.fileCount, 4);
  const listing = execFileSync("unzip", ["-Z1", r.zipPath], { encoding: "utf8" });
  assert.ok(listing.includes("skills/good/SKILL.md"));
  assert.ok(!listing.includes("private-skill"));
  assert.ok(!listing.includes("memory"));
  assert.ok(!listing.includes(".DS_Store"));
  const index = JSON.parse(fs.readFileSync(path.join(out, "index.json"), "utf8"));
  assert.equal(index.bots[0].sha256, r.sha256);
  fs.rmSync(root, { recursive: true, force: true });
});