import { describe, expect, it } from "vitest";
import { loadPersona } from "../lib/bot-detail";

describe("loadPersona", () => {
  it("loads the seed persona without frontmatter", () => {
    const text = loadPersona("dr-eggbot");
    expect(text).toContain("Dr. Eggbot");
    expect(text?.startsWith("---")).toBe(false);
  });
  it("rejects traversal and unknown slugs", () => {
    expect(loadPersona("../etc")).toBeNull();
    expect(loadPersona("no-such-bot")).toBeNull();
  });
});