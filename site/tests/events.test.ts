import { afterEach, describe, expect, it } from "vitest";
import { publish, subscribe } from "../lib/events";
import { POST as notify } from "../app/api/events/notify/route";
import { GET as events } from "../app/api/events/route";
import { nextPollCount, pollingMode } from "../components/FanZone";

afterEach(() => { delete process.env.EVENTS_NOTIFY_SECRET; });

describe("event bus", () => {
  it("isolates slugs and removes subscriptions", () => {
    const seen: string[] = [];
    const offA = subscribe("pony", (kind) => seen.push(`a:${kind}`));
    subscribe("other", () => seen.push("other"));
    publish("pony", "comments");
    expect(seen).toEqual(["a:comments"]);
    offA();
    publish("pony", "proposals");
    expect(seen).toEqual(["a:comments"]);
  });

  it("isolates subscriber errors", () => {
    const seen: string[] = [];
    subscribe("pony", () => { throw new Error("broken"); });
    subscribe("pony", () => seen.push("ok"));
    publish("pony", "comments");
    expect(seen).toEqual(["ok"]);
  });
});

describe("event routes", () => {
  it("validates event slug", async () => {
    expect((await events(new Request("http://x/api/events"))).status).toBe(400);
    expect((await events(new Request("http://x/api/events?slug=missing"))).status).toBe(400);
  });

  it("notifies subscribed clients with the proposals kind", async () => {
    process.env.EVENTS_NOTIFY_SECRET = "secret";
    const seen: string[] = [];
    const off = subscribe("pony", (kind) => seen.push(kind));
    const response = await notify(new Request("http://x/api/events/notify", {
      method: "POST", headers: { "content-type": "application/json", "x-events-secret": "secret" },
      body: JSON.stringify({ slug: "pony" }),
    }));
    off();
    expect(response.status).toBe(200);
    expect(seen).toEqual(["proposals"]);
  });

  it("rejects missing and incorrect secrets and unknown slugs", async () => {
    const body = JSON.stringify({ slug: "pony" });
    expect((await notify(new Request("http://x", { method: "POST", body }))).status).toBe(503);
    process.env.EVENTS_NOTIFY_SECRET = "secret";
    expect((await notify(new Request("http://x", { method: "POST", headers: { "x-events-secret": "wrong" }, body }))).status).toBe(401);
    expect((await notify(new Request("http://x", { method: "POST", headers: { "x-events-secret": "secret" }, body: JSON.stringify({ slug: "missing" }) }))).status).toBe(400);
  });
});

describe("FanZone polling decisions", () => {
  it("uses full for no cursor and every sixth poll", () => {
    expect(pollingMode(null, 1)).toBe("full");
    expect(pollingMode(10, 6)).toBe("full");
    expect(pollingMode(10, 5)).toBe("incremental");
  });
  it("increments poll count", () => expect(nextPollCount(5)).toBe(6));
});
