import { describe, expect, it } from "vitest";
import { generateMetadata } from "../app/bots/[slug]/page";

describe("bot page metadata", () => {
  it("uses the bot name and title in the page title", async () => {
    const m = await generateMetadata({ params: Promise.resolve({ slug: "pony" }) });
    expect(m.title).toBe("Pony · Lazy senior dev · Bot 爱豆");
    expect(m.description).toContain("懒惰资深开发");
  });

  it("falls back to the site metadata for an unknown slug", async () => {
    expect(await generateMetadata({ params: Promise.resolve({ slug: "no-such-bot" }) })).toEqual({});
  });
});
