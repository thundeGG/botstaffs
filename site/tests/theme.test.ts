import { describe, expect, it } from "vitest";
import { resolveTheme, toggleTheme } from "../lib/theme";

describe("theme", () => {
  it("defaults to dark and honors a stored light choice", () => {
    expect(resolveTheme(null)).toBe("dark");
    expect(resolveTheme("dark")).toBe("dark");
    expect(resolveTheme("light")).toBe("light");
    expect(resolveTheme("garbage")).toBe("dark");
  });
  it("toggles both ways", () => {
    expect(toggleTheme("dark")).toBe("light");
    expect(toggleTheme("light")).toBe("dark");
  });
});