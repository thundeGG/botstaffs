import { describe, expect, it } from "vitest";
import { hireCount, hireCounts, leaderboard, openDb, ratingSummary, ratingSummaries, recordHire, recordInstall, totalInstalls, upsertRating, userRating } from "../lib/db";

const DAY = 24 * 60 * 60 * 1000;
const base = { slug: "dr-eggbot", version: "0.1.0", host: "dsh", fingerprint: "fp1" };

describe("install stats", () => {
  it("counts the first install and dedupes the same fingerprint within 24h", () => {
    const db = openDb(":memory:");
    const t0 = 1_000_000_000_000;
    expect(recordInstall(db, { ...base, now: t0 }).counted).toBe(true);
    expect(recordInstall(db, { ...base, now: t0 + 3600_000 }).counted).toBe(false);
    expect(totalInstalls(db, "dr-eggbot")).toBe(1);
    db.close();
  });

  it("counts again after 24h and for a different fingerprint", () => {
    const db = openDb(":memory:");
    const t0 = 1_000_000_000_000;
    recordInstall(db, { ...base, now: t0 });
    expect(recordInstall(db, { ...base, now: t0 + DAY + 1 }).counted).toBe(true);
    expect(recordInstall(db, { ...base, fingerprint: "fp2", now: t0 }).counted).toBe(true);
    expect(totalInstalls(db, "dr-eggbot")).toBe(3);
    db.close();
  });

  it("keeps raw duplicate events but excludes them from the leaderboard", () => {
    const db = openDb(":memory:");
    const t0 = 1_000_000_000_000;
    recordInstall(db, { ...base, now: t0 });
    recordInstall(db, { ...base, now: t0 + 1 });
    recordInstall(db, { ...base, slug: "other", fingerprint: "fp9", now: t0 });
    const raw = db.prepare("SELECT COUNT(*) AS n FROM install_events").get() as { n: number };
    expect(raw.n).toBe(3);
    expect(leaderboard(db)).toEqual([
      { slug: "dr-eggbot", installs: 1 },
      { slug: "other", installs: 1 },
    ]);
    db.close();
  });

  it("leaderboard respects the time window", () => {
    const db = openDb(":memory:");
    const t0 = 1_000_000_000_000;
    recordInstall(db, { ...base, now: t0 });
    recordInstall(db, { ...base, slug: "new", fingerprint: "fp2", now: t0 + 2 * DAY });
    expect(leaderboard(db, { since: t0 + DAY })).toEqual([{ slug: "new", installs: 1 }]);
    db.close();
  });

  it("caps each leaderboard at the requested limit", () => {
    const db = openDb(":memory:");
    const t0 = 1_000_000_000_000;
    for (let i = 0; i < 21; i++) {
      recordInstall(db, { ...base, slug: `bot-${i}`, fingerprint: `fp-${i}`, now: t0 });
    }
    expect(leaderboard(db, { limit: 20 })).toHaveLength(20);
    db.close();
  });
});

describe("hire clicks", () => {
  it("counts every click, even repeats from the same fingerprint", () => {
    const db = openDb(":memory:");
    expect(recordHire(db, "dr-eggbot", "fp1")).toBe(1);
    expect(recordHire(db, "dr-eggbot", "fp1")).toBe(2);
    expect(recordHire(db, "other", "fp1")).toBe(1);
    expect(hireCount(db, "dr-eggbot")).toBe(2);
    expect(hireCounts(db)).toEqual({ "dr-eggbot": 2, other: 1 });
    db.close();
  });
});

describe("ratings", () => {
  it("averages stars and lets a user re-rate without double counting", () => {
    const db = openDb(":memory:");
    upsertRating(db, "dr-eggbot", "alice", 5);
    upsertRating(db, "dr-eggbot", "bob", 3);
    expect(ratingSummary(db, "dr-eggbot")).toEqual({ avg: 4, count: 2 });
    upsertRating(db, "dr-eggbot", "alice", 1);
    expect(ratingSummary(db, "dr-eggbot")).toEqual({ avg: 2, count: 2 });
    expect(userRating(db, "dr-eggbot", "alice")).toBe(1);
    expect(userRating(db, "dr-eggbot", "nobody")).toBeNull();
    expect(ratingSummaries(db)).toEqual({ "dr-eggbot": { avg: 2, count: 2 } });
    db.close();
  });
  it("rejects out-of-range stars at the schema level", () => {
    const db = openDb(":memory:");
    expect(() => upsertRating(db, "x", "alice", 6)).toThrow();
    expect(() => upsertRating(db, "x", "alice", 0)).toThrow();
    db.close();
  });
});