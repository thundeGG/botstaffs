import { describe, expect, it } from "vitest";
import { fillBoard } from "../lib/leaderboard-fill";

describe("fillBoard", () => {
  it("pads a quiet board with published bots at zero installs", () => {
    const rows = fillBoard([{ slug: "dr-eggbot", installs: 3 }], ["dr-eggbot", "a", "b", "c"], 20);
    expect(rows).toEqual([
      { slug: "dr-eggbot", installs: 3 },
      { slug: "a", installs: 0 },
      { slug: "b", installs: 0 },
      { slug: "c", installs: 0 },
    ]);
  });

  it("keeps the leaderboard order and never duplicates a slug", () => {
    const rows = fillBoard(
      [
        { slug: "b", installs: 5 },
        { slug: "a", installs: 2 },
      ],
      ["a", "b", "c"],
      20,
    );
    expect(rows.map((r) => r.slug)).toEqual(["b", "a", "c"]);
  });

  it("stops at the limit", () => {
    const rows = fillBoard([{ slug: "x", installs: 9 }], ["a", "b", "c"], 2);
    expect(rows).toEqual([
      { slug: "x", installs: 9 },
      { slug: "a", installs: 0 },
    ]);
  });

  it("truncates a board already longer than the limit", () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ slug: `s${i}`, installs: 25 - i }));
    expect(fillBoard(many, [], 20)).toHaveLength(20);
  });

  it("leaves unlisted slugs from the events table in place", () => {
    const rows = fillBoard([{ slug: "deleted-bot", installs: 1 }], ["a"], 20);
    expect(rows.map((r) => r.slug)).toEqual(["deleted-bot", "a"]);
  });

  it("returns an empty board when there is nothing published", () => {
    expect(fillBoard([], [], 20)).toEqual([]);
  });
});
