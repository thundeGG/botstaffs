import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { extractSkills, extractRoutines, writeBundleMeta } from "../lib/bundle-meta";

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "botstaff-meta-"));
  const put = (rel: string, content: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  };
  put("skills/zebra/SKILL.md", '---\nname: "Zebra Skill"\ndescription: "stripes"\n---\n# z');
  put("skills/alpha/SKILL.md", "---\nname: Alpha\ndescription: first\n---\n# a");
  put("skills/nomd/README.md", "x");
  put("routines/r.json", JSON.stringify({ id: "priv", name: "r", active: true, schedule: { kind: "weekly" }, instruction: "do" }));
  put("routines/bad.json", "{oops");
  return dir;
}

describe("bundle metadata extraction", () => {
  it("extracts sorted skills with frontmatter names and skips dirs without SKILL.md", () => {
    const dir = fixture();
    expect(extractSkills(dir)).toEqual([
      { name: "Alpha", description: "first" },
      { name: "Zebra Skill", description: "stripes" },
    ]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  it("extracts routines stripping ids and skipping malformed json", () => {
    const dir = fixture();
    expect(extractRoutines(dir)).toEqual([
      { name: "r", active: true, schedule: { kind: "weekly" }, instruction: "do" },
    ]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  it("writeBundleMeta emits both files into the bot dir", () => {
    const dir = fixture();
    const botDir = path.join(dir, "out");
    expect(writeBundleMeta(dir, botDir)).toEqual({ skillCount: 2, routineCount: 1 });
    expect(JSON.parse(fs.readFileSync(path.join(botDir, "skills.json"), "utf8")).length).toBe(2);
    expect(JSON.parse(fs.readFileSync(path.join(botDir, "routines.json"), "utf8")).length).toBe(1);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});