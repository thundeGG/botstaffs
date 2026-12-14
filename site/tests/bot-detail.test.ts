import { describe, expect, it } from "vitest";
import { loadMcp, loadPersona, loadRoutines, loadSkills, scheduleText } from "../lib/bot-detail";

describe("loadPersona", () => {
  it("loads the seed persona without frontmatter", () => {
    const text = loadPersona("dr-eggbot");
    expect(text).toContain("Dr. Eggbot");
    expect(text?.startsWith("---")).toBe(false);
  });
  it("drops only the leading H1s that repeat the bot name", () => {
    const text = loadPersona("pony", "Pony") ?? "";
    expect(text.startsWith("#")).toBe(false);
    expect(text).not.toMatch(/^Pony\s*$/m);
    // Everything after the headings is kept.
    expect(text).toContain("来源：OpenBot");

    // A different leading H1 (e.g. an uploaded pack's "# 快速开始") is content.
    const other = loadPersona("dr-eggbot", "Not The Bot Name") ?? "";
    expect(other.startsWith("# Dr. Eggbot")).toBe(true);
    // Without a name nothing is stripped (backwards-compatible default).
    expect(loadPersona("dr-eggbot")?.startsWith("# Dr. Eggbot")).toBe(true);
  });
  it("rejects traversal and unknown slugs", () => {
    expect(loadPersona("../etc")).toBeNull();
    expect(loadPersona("no-such-bot")).toBeNull();
  });
});

describe("resume lists", () => {
  it("loads seed skills and routines; hides absent MCP", () => {
    const skills = loadSkills("dr-eggbot");
    expect(skills?.length).toBe(69);
    expect(skills?.[0].name).toBeTruthy();
    const routines = loadRoutines("dr-eggbot");
    expect(routines?.length).toBe(2);
    expect(routines?.every((r) => r.active === false)).toBe(true);
    expect(loadMcp("dr-eggbot")).toBeNull();
  });
  it("returns null for unknown bots so sections stay hidden", () => {
    expect(loadSkills("no-such-bot")).toBeNull();
    expect(loadRoutines("no-such-bot")).toBeNull();
    expect(loadMcp("../etc")).toBeNull();
  });
  it("formats weekly schedules", () => {
    expect(scheduleText({ kind: "weekly", weekday: 1, time: "08:49" })).toBe("每周周一 08:49");
    expect(scheduleText(null)).toBe("");
  });
});