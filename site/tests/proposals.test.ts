import { afterEach, describe, expect, it } from "vitest";
import {
  acceptanceCount,
  insertProposal,
  listProposals,
  openDb,
  proposalById,
  setProposalStatus,
  shanghaiDay,
  toggleProposalVote,
} from "../lib/db";
import { loadCatalog } from "../lib/catalog-server";
import { signSession } from "../lib/session";
import { GET, PATCH, POST } from "../app/api/proposals/route";

const SECRET = "test-secret-proposals";
process.env.AUTH_SECRET = SECRET;

const t0 = Date.parse("2026-12-13T12:00:00+08:00");
const DAY = 24 * 60 * 60 * 1000;
const SLUG = "dr-eggbot";
const AUTHOR = loadCatalog().find((b) => b.slug === SLUG)!.author.github;

afterEach(() => {
  delete process.env.ADMIN_LOGINS;
});

function cookieFor(login: string): string {
  const token = signSession({ login, id: 1, avatar: "a", exp: Date.now() + 3600_000 }, SECRET);
  return `botstaff_session=${token}`;
}

function req(method: string, body: unknown, login?: string): Request {
  return new Request("http://x/api/proposals", {
    method,
    headers: { "content-type": "application/json", ...(login ? { cookie: cookieFor(login) } : {}) },
    body: JSON.stringify(body),
  });
}

// 路由用的是共享的临时库（BOTSTAFFS_DB），这里直接往里塞一条提案并返回 id。
function seedProposal(title: string, slug = SLUG): number {
  const db = openDb();
  try {
    insertProposal(db, { slug, day: shanghaiDay(Date.now()), title, rationale: "r", evidence: [1, 2], category: "ux" });
    const row = db.prepare("SELECT id FROM proposals WHERE slug = ? AND title = ?").get(slug, title) as { id: number };
    return row.id;
  } finally {
    db.close();
  }
}

describe("proposal helpers", () => {
  it("ignores a duplicate (slug, day, title) and reports whether it inserted", () => {
    const db = openDb(":memory:");
    const base = { slug: SLUG, day: "2026-12-13", title: "加早报", now: t0 };
    expect(insertProposal(db, base)).toBe(true);
    expect(insertProposal(db, { ...base, rationale: "不同理由" })).toBe(false);
    expect(insertProposal(db, { ...base, day: "2026-12-12" })).toBe(true);
    expect(insertProposal(db, { ...base, slug: "pony" })).toBe(true);
    const row = proposalById(db, 1)!;
    expect(row.status).toBe("proposed");
    expect(row.evidence).toBe("[]");
    db.close();
  });

  it("lists by day desc then votes desc, with votes/voted for the given login", () => {
    const db = openDb(":memory:");
    const today = shanghaiDay(t0);
    const yesterday = shanghaiDay(t0 - DAY);
    insertProposal(db, { slug: SLUG, day: yesterday, title: "昨天的热门", now: t0 });
    insertProposal(db, { slug: SLUG, day: today, title: "今天 A", now: t0 });
    insertProposal(db, { slug: SLUG, day: today, title: "今天 B", now: t0 });
    insertProposal(db, { slug: "pony", day: today, title: "别的 bot", now: t0 });
    const byTitle = (t: string) =>
      (db.prepare("SELECT id FROM proposals WHERE title = ?").get(t) as { id: number }).id;
    toggleProposalVote(db, byTitle("昨天的热门"), "u1", t0);
    toggleProposalVote(db, byTitle("昨天的热门"), "u2", t0);
    toggleProposalVote(db, byTitle("今天 B"), "u1", t0);

    const list = listProposals(db, SLUG, { login: "u1", now: t0 });
    expect(list.map((p) => p.title)).toEqual(["今天 B", "今天 A", "昨天的热门"]);
    expect(list.map((p) => p.votes)).toEqual([1, 0, 2]);
    expect(list.map((p) => p.voted)).toEqual([true, false, true]);
    // 未登录：voted 全部为 false，且看不到别人是谁。
    expect(listProposals(db, SLUG, { now: t0 }).every((p) => p.voted === false)).toBe(true);
    expect(listProposals(db, SLUG, { now: t0, limit: 2 })).toHaveLength(2);
    db.close();
  });

  it("applies the day window: older than `days` is excluded", () => {
    const db = openDb(":memory:");
    insertProposal(db, { slug: SLUG, day: shanghaiDay(t0 - 6 * DAY), title: "6 天前", now: t0 });
    insertProposal(db, { slug: SLUG, day: shanghaiDay(t0 - 8 * DAY), title: "8 天前", now: t0 });
    expect(listProposals(db, SLUG, { now: t0 }).map((p) => p.title)).toEqual(["6 天前"]);
    expect(listProposals(db, SLUG, { now: t0, days: 10 })).toHaveLength(2);
    db.close();
  });

  it("toggles a vote on and off, one per user", () => {
    const db = openDb(":memory:");
    insertProposal(db, { slug: SLUG, day: "2026-12-13", title: "x", now: t0 });
    expect(toggleProposalVote(db, 1, "alice")).toEqual({ voted: true, votes: 1 });
    expect(toggleProposalVote(db, 1, "bob")).toEqual({ voted: true, votes: 2 });
    expect(toggleProposalVote(db, 1, "alice")).toEqual({ voted: false, votes: 1 });
    expect(toggleProposalVote(db, 1, "alice")).toEqual({ voted: true, votes: 2 });
    db.close();
  });

  it("counts only accepted proposals, per slug", () => {
    const db = openDb(":memory:");
    for (const title of ["已采纳 A", "已采纳 B", "还没采纳"]) {
      insertProposal(db, { slug: SLUG, day: "2026-12-13", title, now: t0 });
    }
    insertProposal(db, { slug: "pony", day: "2026-12-13", title: "别家的", now: t0 });
    const idOf = (title: string) =>
      (db.prepare("SELECT id FROM proposals WHERE title = ?").get(title) as { id: number }).id;
    setProposalStatus(db, idOf("已采纳 A"), "accepted");
    setProposalStatus(db, idOf("已采纳 B"), "accepted");
    setProposalStatus(db, idOf("别家的"), "accepted");
    expect(acceptanceCount(db, SLUG)).toBe(2);
    expect(acceptanceCount(db, "grok-chief-of-staff")).toBe(0);
    db.close();
  });

  it("updates status, reports missing, and counts acceptances", () => {
    const db = openDb(":memory:");
    insertProposal(db, { slug: SLUG, day: "2026-12-13", title: "a", now: t0 });
    insertProposal(db, { slug: SLUG, day: "2026-12-13", title: "b", now: t0 });
    expect(acceptanceCount(db, SLUG)).toBe(0);
    expect(setProposalStatus(db, 1, "accepted")).toBe("ok");
    expect(setProposalStatus(db, 2, "shelved")).toBe("ok");
    expect(setProposalStatus(db, 99, "accepted")).toBe("missing");
    expect(proposalById(db, 1)!.status).toBe("accepted");
    expect(acceptanceCount(db, SLUG)).toBe(1);
    expect(setProposalStatus(db, 1, "proposed")).toBe("ok");
    expect(acceptanceCount(db, SLUG)).toBe(0);
    db.close();
  });
});

describe("proposals API", () => {
  it("GET rejects an unknown slug with 400", async () => {
    const res = await GET(new Request("http://x/api/proposals?slug=nope"));
    expect(res.status).toBe(400);
  });

  it("GET honors days and limit within their allowed sets", async () => {
    const slug = "grok-linkedin-campaign-manager";
    const db = openDb();
    // 30 天前和 40 天前各一条：days=7 都看不到，days=30 看到一条，days=90 看到两条。
    insertProposal(db, { slug, day: shanghaiDay(Date.now() - 30 * DAY), title: "三十天前的提案" });
    insertProposal(db, { slug, day: shanghaiDay(Date.now() - 40 * DAY), title: "四十天前的提案" });
    db.close();
    const get = (q: string) =>
      GET(new Request(`http://x/api/proposals?slug=${slug}&${q}`)).then((r) => r.json());
    expect((await get("")).proposals.some((p: { title: string }) => p.title === "三十天前的提案")).toBe(false);
    const d30 = await get("days=30");
    expect(d30.proposals.some((p: { title: string }) => p.title === "三十天前的提案")).toBe(true);
    expect(d30.proposals.some((p: { title: string }) => p.title === "四十天前的提案")).toBe(false);
    const d90 = await get("days=90&limit=50");
    expect(d90.proposals.some((p: { title: string }) => p.title === "四十天前的提案")).toBe(true);
    // limit=1 只回一条。
    expect((await get("days=90&limit=1")).proposals).toHaveLength(1);
  });

  it("GET rejects invalid days and limit with 400", async () => {
    const bad = ["days=0", "days=8", "days=91", "days=abc", "limit=0", "limit=51", "limit=2.5", "limit=xyz"];
    for (const q of bad) {
      const res = await GET(new Request(`http://x/api/proposals?slug=dr-eggbot&${q}`));
      expect(res.status, q).toBe(400);
    }
    for (const q of ["days=7", "days=30", "days=90", "limit=1", "limit=50"]) {
      const res = await GET(new Request(`http://x/api/proposals?slug=dr-eggbot&${q}`));
      expect(res.status, q).toBe(200);
    }
  });

  it("GET is public: returns shaped proposals, loggedIn false, canDecide false", async () => {
    const id = seedProposal("公开可见的提案");
    const res = await GET(new Request(`http://x/api/proposals?slug=${SLUG}`));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.loggedIn).toBe(false);
    expect(data.me).toBeNull();
    expect(data.canDecide).toBe(false);
    const p = data.proposals.find((x: { id: number }) => x.id === id);
    expect(p).toMatchObject({
      title: "公开可见的提案",
      evidence: [1, 2],
      category: "ux",
      status: "proposed",
      votes: 0,
      voted: false,
    });
    expect(Object.keys(p).sort()).toEqual(
      ["category", "day", "evidence", "id", "rationale", "status", "title", "voted", "votes"].sort(),
    );
  });

  it("GET sets canDecide for the author and admins but not for other users", async () => {
    const get = (login: string) =>
      GET(new Request(`http://x/api/proposals?slug=${SLUG}`, { headers: { cookie: cookieFor(login) } })).then((r) =>
        r.json(),
      );
    process.env.ADMIN_LOGINS = "some-admin";
    expect((await get(AUTHOR)).canDecide).toBe(true);
    expect((await get("some-admin")).canDecide).toBe(true);
    expect((await get("random-fan")).canDecide).toBe(false);
    expect((await get("random-fan")).loggedIn).toBe(true);
  });

  it("POST needs login (401), a valid id (400) and an existing proposal (404)", async () => {
    expect((await POST(req("POST", { id: 1 }))).status).toBe(401);
    expect((await POST(req("POST", { id: "abc" }, "fan1"))).status).toBe(400);
    expect((await POST(req("POST", { id: 0 }, "fan1"))).status).toBe(400);
    expect((await POST(req("POST", { id: 999999 }, "fan1"))).status).toBe(404);
  });

  it("POST toggles the vote for the caller only", async () => {
    const id = seedProposal("要投票的提案");
    const on = await (await POST(req("POST", { id }, "voter1"))).json();
    expect(on).toEqual({ ok: true, voted: true, votes: 1 });
    const other = await (await POST(req("POST", { id }, "voter2"))).json();
    expect(other).toEqual({ ok: true, voted: true, votes: 2 });
    const off = await (await POST(req("POST", { id }, "voter1"))).json();
    expect(off).toEqual({ ok: true, voted: false, votes: 1 });

    const seen = await (
      await GET(new Request(`http://x/api/proposals?slug=${SLUG}`, { headers: { cookie: cookieFor("voter2") } }))
    ).json();
    const p = seen.proposals.find((x: { id: number }) => x.id === id);
    expect(p).toMatchObject({ votes: 1, voted: true });
  });

  it("PATCH validates input and requires login", async () => {
    const id = seedProposal("待处理的提案");
    expect((await PATCH(req("PATCH", { id, status: "accepted" }))).status).toBe(401);
    expect((await PATCH(req("PATCH", { id, status: "bogus" }, "zhangleidev"))).status).toBe(400);
    expect((await PATCH(req("PATCH", { id: "x", status: "accepted" }, "zhangleidev"))).status).toBe(400);
    expect((await PATCH(req("PATCH", { id: 999999, status: "accepted" }, "zhangleidev"))).status).toBe(404);
  });

  it("PATCH returns 403 for a non-author non-admin", async () => {
    process.env.ADMIN_LOGINS = "some-admin";
    const id = seedProposal("别人不能动的提案");
    const res = await PATCH(req("PATCH", { id, status: "accepted" }, "random-fan"));
    expect(res.status).toBe(403);
    const db = openDb();
    expect(proposalById(db, id)!.status).toBe("proposed");
    db.close();
  });

  it("PATCH lets an admin decide and persists the status", async () => {
    const id = seedProposal("管理员处理的提案");
    const res = await PATCH(req("PATCH", { id, status: "accepted" }, "zhangleidev"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, status: "accepted" });
    const db = openDb();
    expect(proposalById(db, id)!.status).toBe("accepted");
    db.close();
    expect((await PATCH(req("PATCH", { id, status: "proposed" }, "zhangleidev"))).status).toBe(200);
  });

  it("PATCH lets the bot author decide even when not an admin", async () => {
    process.env.ADMIN_LOGINS = "some-admin"; // 作者不在管理员名单里
    const id = seedProposal("作者处理的提案");
    const res = await PATCH(req("PATCH", { id, status: "shelved" }, AUTHOR));
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("shelved");
  });
});
