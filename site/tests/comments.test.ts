import { describe, expect, it } from "vitest";
import {
  addComment,
  commentCount,
  countCommentWritesSince,
  countCommentsByUserSince,
  deleteComment,
  listComments,
  openDb,
} from "../lib/db";
import { mergeComments } from "../components/FanZone";
import { signSession } from "../lib/session";
import { DELETE, GET, POST } from "../app/api/comments/route";

const SECRET = "test-secret-for-comments";
process.env.AUTH_SECRET = SECRET;

const t0 = 1_700_000_000_000;

function cookieFor(login: string): string {
  const token = signSession({ login, id: 1, avatar: "a", exp: Date.now() + 3600_000 }, SECRET);
  return `botstaff_session=${token}`;
}

function post(slug: string, body: unknown, login?: string): Promise<Response> {
  return POST(
    new Request("http://x/api/comments", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(login ? { cookie: cookieFor(login) } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

describe("comment helpers", () => {
  it("adds and lists comments ascending by id, per slug", () => {
    const db = openDb(":memory:");
    const a = addComment(db, { slug: "dr-eggbot", login: "alice", body: "第一", now: t0 });
    const b = addComment(db, { slug: "dr-eggbot", login: "bob", body: "第二", now: t0 + 1 });
    addComment(db, { slug: "pony", login: "alice", body: "别的 bot", now: t0 + 2 });
    expect(a.id).toBeLessThan(b.id);
    expect(a.user_name).toBe("");
    const list = listComments(db, "dr-eggbot");
    expect(list.map((c) => c.body)).toEqual(["第一", "第二"]);
    expect(commentCount(db, "dr-eggbot")).toBe(2);
    expect(commentCount(db, "pony")).toBe(1);
    db.close();
  });

  it("supports afterId pagination and caps the limit at 100", () => {
    const db = openDb(":memory:");
    for (let i = 0; i < 120; i++) {
      addComment(db, { slug: "dr-eggbot", login: `u${i}`, body: `m${i}`, now: t0 + i });
    }
    const all = listComments(db, "dr-eggbot", { limit: 200 });
    expect(all).toHaveLength(100);
    // 无 afterId 时取最新 100 条：m20..m119，升序。
    expect(all[0].body).toBe("m20");
    expect(all[99].body).toBe("m119");
    const after = listComments(db, "dr-eggbot", { afterId: all[29].id, limit: 10 });
    expect(after.map((c) => c.body)).toEqual(["m50", "m51", "m52", "m53", "m54", "m55", "m56", "m57", "m58", "m59"]);
    db.close();
  });

  it("opens on the newest 50 in ascending order and returns nothing past the last id", () => {
    const db = openDb(":memory:");
    for (let i = 0; i < 60; i++) {
      addComment(db, { slug: "dr-eggbot", login: "u", body: `m${i}`, now: t0 + i });
    }
    const ids = listComments(db, "dr-eggbot").map((c) => c.id);
    expect(ids).toEqual(Array.from({ length: 50 }, (_, i) => i + 11));
    expect(listComments(db, "dr-eggbot", { afterId: 60, limit: 10 })).toEqual([]);
    db.close();
  });

  it("supports beforeId pagination: page before the anchor, ascending, newest last", () => {
    const db = openDb(":memory:");
    for (let i = 0; i < 60; i++) {
      addComment(db, { slug: "dr-eggbot", login: "u", body: `m${i}`, now: t0 + i });
    }
    addComment(db, { slug: "pony", login: "u", body: "别的 bot", now: t0 });
    // 打开最新一页后，最早一条是 m10（id 11）：往前翻应是 m0..m9，升序。
    const newest = listComments(db, "dr-eggbot");
    expect(newest[0].body).toBe("m10");
    const older = listComments(db, "dr-eggbot", { beforeId: newest[0].id });
    expect(older.map((c) => c.body)).toEqual(Array.from({ length: 10 }, (_, i) => `m${i}`));
    // 翻到最前面就没有了；其它 slug 的留言不会混进来。
    expect(listComments(db, "dr-eggbot", { beforeId: older[0].id })).toEqual([]);
    // 只取前 3 条更早：仍是离锚点最近的 m7..m9，升序。
    const three = listComments(db, "dr-eggbot", { beforeId: newest[0].id, limit: 3 });
    expect(three.map((c) => c.body)).toEqual(["m7", "m8", "m9"]);
    db.close();
  });

  it("merges loaded-older comments with the latest page by id, deduped and ascending", () => {
    const c = (id: number) => ({ id, login: "u", name: "u", avatar: "", body: `m${id}`, ts: id });
    // 已加载更早 1-5 和最新页 6-10，中间有重叠 5-6：去重、升序。
    const merged = mergeComments([c(1), c(2), c(3), c(4), c(5)], [c(5), c(6), c(7), c(8), c(9), c(10)]);
    expect(merged.map((x) => x.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // 最新页里有人删掉了 7：合并后 7 消失，更早的 1-5 保留。
    const afterDelete = mergeComments(merged, [c(5), c(6), c(8), c(9), c(10), c(11)]);
    expect(afterDelete.map((x) => x.id)).toEqual([1, 2, 3, 4, 5, 6, 8, 9, 10, 11]);
    // 空列表两侧都安全。
    expect(mergeComments([], [c(1)]).map((x) => x.id)).toEqual([1]);
    expect(mergeComments([c(1)], []).map((x) => x.id)).toEqual([1]);
  });

  it("counts comments by user since a timestamp", () => {
    const db = openDb(":memory:");
    addComment(db, { slug: "dr-eggbot", login: "alice", body: "old", now: t0 });
    addComment(db, { slug: "dr-eggbot", login: "alice", body: "new1", now: t0 + 100 });
    addComment(db, { slug: "pony", login: "alice", body: "new2", now: t0 + 200 });
    addComment(db, { slug: "dr-eggbot", login: "bob", body: "new3", now: t0 + 300 });
    expect(countCommentsByUserSince(db, "alice", t0 + 50)).toBe(2);
    expect(countCommentsByUserSince(db, "alice", 0)).toBe(3);
    expect(countCommentsByUserSince(db, "carol", 0)).toBe(0);
    db.close();
  });

  it("logs every write in comment_writes and keeps the log when a comment is deleted", () => {
    const db = openDb(":memory:");
    const a = addComment(db, { slug: "dr-eggbot", login: "alice", body: "1", now: t0 });
    addComment(db, { slug: "pony", login: "alice", body: "2", now: t0 + 10 });
    addComment(db, { slug: "dr-eggbot", login: "bob", body: "3", now: t0 + 20 });
    expect(countCommentWritesSince(db, "alice", t0)).toBe(2);
    expect(countCommentWritesSince(db, "alice", t0 + 5)).toBe(1);
    expect(countCommentWritesSince(db, "bob", 0)).toBe(1);
    // 删掉留言：留言行没了，写入流水还在。
    expect(deleteComment(db, a.id, { login: "alice", admin: false })).toBe("deleted");
    expect(countCommentsByUserSince(db, "alice", t0)).toBe(1);
    expect(countCommentWritesSince(db, "alice", t0)).toBe(2);
    db.close();
  });

  it("prunes write-log rows older than 2 days on the next write", () => {
    const db = openDb(":memory:");
    const DAY = 24 * 60 * 60 * 1000;
    addComment(db, { slug: "dr-eggbot", login: "alice", body: "old", now: t0 });
    addComment(db, { slug: "dr-eggbot", login: "alice", body: "recent", now: t0 + 1 * DAY });
    expect(countCommentWritesSince(db, "alice", 0)).toBe(2);
    addComment(db, { slug: "dr-eggbot", login: "alice", body: "new", now: t0 + 3 * DAY });
    // t0 的那条已超过 2 天被清掉；+1 天的那条还在。
    expect(countCommentWritesSince(db, "alice", 0)).toBe(2);
    expect(countCommentWritesSince(db, "alice", t0 + 1)).toBe(2);
    expect(countCommentWritesSince(db, "alice", t0 + 1 * DAY + 1)).toBe(1);
    db.close();
  });

  it("does not log a write when the comment insert fails", () => {
    const db = openDb(":memory:");
    expect(() =>
      addComment(db, { slug: "dr-eggbot", login: "alice", body: null as unknown as string, now: t0 }),
    ).toThrow();
    expect(countCommentWritesSince(db, "alice", 0)).toBe(0);
    addComment(db, { slug: "dr-eggbot", login: "alice", body: "ok", now: t0 });
    expect(countCommentWritesSince(db, "alice", 0)).toBe(1);
    db.close();
  });

  it("deletes own comment, forbids others', allows admin, reports missing", () => {
    const db = openDb(":memory:");
    const mine = addComment(db, { slug: "dr-eggbot", login: "alice", body: "hi", now: t0 });
    expect(deleteComment(db, mine.id, { login: "bob", admin: false })).toBe("forbidden");
    expect(deleteComment(db, mine.id, { login: "alice", admin: false })).toBe("deleted");
    expect(deleteComment(db, mine.id, { login: "alice", admin: false })).toBe("missing");
    const other = addComment(db, { slug: "dr-eggbot", login: "bob", body: "yo", now: t0 });
    expect(deleteComment(db, other.id, { login: "boss", admin: true })).toBe("deleted");
    expect(commentCount(db, "dr-eggbot")).toBe(0);
    db.close();
  });
});

describe("comments API", () => {
  it("GET rejects an unknown slug with 400", async () => {
    const res = await GET(new Request("http://x/api/comments?slug=nope-bot"));
    expect(res.status).toBe(400);
  });

  it("GET returns comments with loggedIn false and admin false without a cookie", async () => {
    await post("dr-eggbot", { slug: "dr-eggbot", body: "公开可见" }, "poster1");
    const res = await GET(new Request("http://x/api/comments?slug=dr-eggbot"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.loggedIn).toBe(false);
    expect(data.me).toBeNull();
    expect(data.admin).toBe(false);
    const bodies = data.comments.map((c: { body: string }) => c.body);
    expect(bodies).toContain("公开可见");
    expect(data.count).toBe(data.comments.length);
  });

  it("GET reports admin true for the super admin", async () => {
    const res = await GET(
      new Request("http://x/api/comments?slug=dr-eggbot", {
        headers: { cookie: cookieFor("zhangleidev") },
      }),
    );
    const data = await res.json();
    expect(data.admin).toBe(true);
    expect(data.me.login).toBe("zhangleidev");
  });

  it("POST without a session returns 401", async () => {
    const res = await post("dr-eggbot", { slug: "dr-eggbot", body: "hi" });
    expect(res.status).toBe(401);
  });

  it("GET pages backwards with before and caps the limit", async () => {
    const slug = "grok-executive-assistant";
    const db = openDb();
    const base = commentCount(db, slug);
    db.close();
    for (let i = 1; i <= 120; i++) {
      const res = await post(slug, { slug, body: `翻页 ${base + i}` }, `pager${i}`);
      expect(res.status).toBe(200);
    }
    const first = await (await GET(new Request(`http://x/api/comments?slug=${slug}`))).json();
    expect(first.comments).toHaveLength(50);
    expect(first.count).toBe(base + 120);
    const oldest = first.comments[0];
    const older = await (
      await GET(new Request(`http://x/api/comments?slug=${slug}&before=${oldest.id}&limit=5`))
    ).json();
    expect(older.comments).toHaveLength(5);
    expect(older.comments.map((c: { id: number }) => c.id)).toEqual([
      oldest.id - 5,
      oldest.id - 4,
      oldest.id - 3,
      oldest.id - 2,
      oldest.id - 1,
    ]);
    expect(older.count).toBe(base + 120);
    // 上限 100：limit=200 只回 100 条。
    const capped = await (
      await GET(new Request(`http://x/api/comments?slug=${slug}&limit=200`))
    ).json();
    expect(capped.comments).toHaveLength(100);
  });

  it("GET rejects invalid before and after+before together with 400", async () => {
    const bad = [
      "before=0",
      "before=-3",
      "before=abc",
      "before=1.5",
      "after=5&before=9",
      "after=0&before=9",
    ];
    for (const q of bad) {
      const res = await GET(new Request(`http://x/api/comments?slug=dr-eggbot&${q}`));
      expect(res.status, q).toBe(400);
    }
    // 合法的单独使用仍然 200。
    const ok = await GET(new Request("http://x/api/comments?slug=dr-eggbot&before=999999"));
    expect(ok.status).toBe(200);
  });

  it("POST rejects empty and overlong bodies with 400", async () => {
    expect((await post("dr-eggbot", { slug: "dr-eggbot", body: "   " }, "len-user")).status).toBe(400);
    expect(
      (await post("dr-eggbot", { slug: "dr-eggbot", body: "字".repeat(501) }, "len-user")).status,
    ).toBe(400);
    expect(
      (await post("dr-eggbot", { slug: "dr-eggbot", body: "字".repeat(500) }, "len-user")).status,
    ).toBe(200);
  });

  it("POST rejects a JSON body that is not a plain object with 400", async () => {
    // request.json() 会老实返回 null / [] / 数字，直接读 input.slug 会抛 TypeError 变成 500。
    expect((await post("dr-eggbot", null, "null-body")).status).toBe(400);
    expect((await post("dr-eggbot", [], "array-body")).status).toBe(400);
    expect((await post("dr-eggbot", "文本", "string-body")).status).toBe(400);
    expect((await post("dr-eggbot", 42, "number-body")).status).toBe(400);
    // 没登录时仍然是 401，登录检查优先于 body 校验。
    expect((await post("dr-eggbot", null)).status).toBe(401);
  });

  it("POST returns the inserted comment", async () => {
    const res = await post("dr-eggbot", { slug: "dr-eggbot", body: "  带空格  " }, "shaper");
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.comment.body).toBe("带空格");
    expect(data.comment.login).toBe("shaper");
    expect(data.comment.name).toBe("shaper");
    expect(data.comment.avatar).toBe("a");
    expect(data.comment.id).toBeGreaterThan(0);
  });

  it("POST rate limits after 5 comments in a minute with 429", async () => {
    const slug = "grok-chief-of-staff";
    for (let i = 0; i < 5; i++) {
      const res = await post(slug, { slug, body: `第 ${i + 1} 条` }, "spammer");
      expect(res.status).toBe(200);
    }
    const blocked = await post(slug, { slug, body: "第六条" }, "spammer");
    expect(blocked.status).toBe(429);
    const data = await blocked.json();
    expect(data.error).toContain("太快");
  });

  it("POST rate limit survives deleting your own comments (no bypass)", async () => {
    const slug = "grok-account-health";
    const ids: number[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await post(slug, { slug, body: `刷屏 ${i + 1}` }, "deleter");
      expect(res.status).toBe(200);
      ids.push((await res.json()).comment.id);
    }
    // 把刚发的 5 条全部删掉，限流额度不能因此恢复。
    for (const id of ids) {
      const del = await DELETE(
        new Request(`http://x/api/comments?id=${id}`, {
          method: "DELETE",
          headers: { cookie: cookieFor("deleter") },
        }),
      );
      expect(del.status).toBe(200);
    }
    const db = openDb();
    expect(commentCount(db, slug)).toBe(0);
    db.close();
    const sixth = await post(slug, { slug, body: "第六条" }, "deleter");
    expect(sixth.status).toBe(429);
  });

  it("DELETE gates: own 200, other's 403, admin 200, missing 404, anonymous 401", async () => {
    const slug = "grok-travel-coordinator";
    const made = await (await post(slug, { slug, body: "要删的" }, "owner1")).json();
    const id = made.comment.id;

    const anon = await DELETE(new Request(`http://x/api/comments?id=${id}`, { method: "DELETE" }));
    expect(anon.status).toBe(401);

    const other = await DELETE(
      new Request(`http://x/api/comments?id=${id}`, {
        method: "DELETE",
        headers: { cookie: cookieFor("someone-else") },
      }),
    );
    expect(other.status).toBe(403);

    const admin = await DELETE(
      new Request(`http://x/api/comments?id=${id}`, {
        method: "DELETE",
        headers: { cookie: cookieFor("zhangleidev") },
      }),
    );
    expect(admin.status).toBe(200);

    const gone = await DELETE(
      new Request(`http://x/api/comments?id=${id}`, {
        method: "DELETE",
        headers: { cookie: cookieFor("zhangleidev") },
      }),
    );
    expect(gone.status).toBe(404);

    const own = await (await post(slug, { slug, body: "自己的" }, "owner2")).json();
    const ownDel = await DELETE(
      new Request(`http://x/api/comments?id=${own.comment.id}`, {
        method: "DELETE",
        headers: { cookie: cookieFor("owner2") },
      }),
    );
    expect(ownDel.status).toBe(200);

    const badId = await DELETE(
      new Request("http://x/api/comments?id=abc", {
        method: "DELETE",
        headers: { cookie: cookieFor("owner2") },
      }),
    );
    expect(badId.status).toBe(400);
  });
});
