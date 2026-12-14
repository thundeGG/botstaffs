"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import LoginLink from "./LoginLink";

type Comment = {
  id: number;
  login: string;
  name: string;
  avatar: string;
  body: string;
  ts: number;
};

// 轮询用最新页作为服务端真相：最新页非空时，丢掉其最早 id 之后的旧条目，
// 这样服务端已删除的留言不会残留；最新页为空时保留已加载内容。
export function mergeComments(older: Comment[], latest: Comment[]): Comment[] {
  if (latest.length === 0) return older;
  const cutoff = latest[0].id;
  const byId = new Map<number, Comment>();
  for (const c of older) {
    if (c.id < cutoff) byId.set(c.id, c);
  }
  for (const c of latest) byId.set(c.id, c);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

// 翻页前插必须是纯并集，不能应用轮询的删除收敛语义。
function unionComments(left: Comment[], right: Comment[]): Comment[] {
  const byId = new Map<number, Comment>();
  for (const c of left) byId.set(c.id, c);
  for (const c of right) byId.set(c.id, c);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

type Channel = {
  comments: Comment[];
  count: number;
  hasMore: boolean;
  loggedIn: boolean;
  me: { login: string; name: string; avatar: string } | null;
  admin: boolean;
};

// 加载状态和「是否登录」分开建模：加载中或失败时不能把登录入口露给已登录的人。
type Status = "loading" | "ready" | "error";

const MAX_LEN = 500;
const PAGE_SIZE = 50;
const POLL_MS = 10_000;
const NEAR_BOTTOM_PX = 80;
const FULL_REFRESH_EVERY = 6;

export function pollingMode(maxId: number | null, pollCount: number): "full" | "incremental" {
  return maxId == null || pollCount % FULL_REFRESH_EVERY === 0 ? "full" : "incremental";
}

export function nextPollCount(pollCount: number): number {
  return pollCount + 1;
}

function timeText(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return "刚刚";
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  const d = new Date(ts);
  const today = new Date();
  const sameDay =
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();
  const hhmm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return sameDay ? hhmm : `${d.getMonth() + 1}/${d.getDate()} ${hhmm}`;
}

function Avatar({ name, avatar }: { name: string; avatar: string }) {
  if (avatar) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={avatar} alt="" className="h-8 w-8 rounded-full" />;
  }
  return (
    <span
      aria-hidden
      className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-cyan-500/60 to-violet-600/60 text-sm font-bold text-white"
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

// 切换到另一个 Bot 的详情页时整体重置，避免短暂显示上一个 Bot 的留言。
export default function FanZone({ slug }: { slug: string }) {
  return <FanZoneChannel key={slug} slug={slug} />;
}

function FanZoneChannel({ slug }: { slug: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("loading");
  const [channel, setChannel] = useState<Channel | null>(null);
  const [draft, setDraft] = useState("");
  const [posting, setPosting] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // 用户是否停在列表底部附近：是才在更新后自动滚到底，往上翻看历史时不打扰。
  const stickRef = useRef(true);
  // 本地发送/删除时递增；请求期间发生过本地变更的轮询结果可能已过期，直接丢弃。
  const mutationSeq = useRef(0);
  const loadSeq = useRef(0);
  const channelRef = useRef<Channel | null>(null);
  const liveRef = useRef(false);
  useEffect(() => {
    channelRef.current = channel;
  }, [channel]);

  // 每次都取最新一页并与已加载的更早留言合并：别人删掉/新发的留言会同步进来，
  // 但已翻出来的历史页不会丢。是否还有更早留言以最新一页拉满与否为准。
  const pollCount = useRef(0);
  const load = useCallback((mode: "full" | "incremental" = "full") => {
    const seq = mutationSeq.current;
    const my = ++loadSeq.current;
    const maxId = channelRef.current?.comments.at(-1)?.id;
    const query = mode === "incremental" && maxId != null ? `&after=${maxId}` : "";
    return fetch(`/api/comments?slug=${encodeURIComponent(slug)}${query}`)
      .then((r) => r.json())
      .then((d) => {
        if (!d.ok) throw new Error("bad response");
        if (my !== loadSeq.current || seq !== mutationSeq.current) return;
        const latest = d.comments as Comment[];
        setChannel((prev) => ({
          comments:
            mode === "incremental" && prev
              ? unionComments(prev.comments, latest)
              : prev
                ? mergeComments(prev.comments, latest)
                : latest,
          count: d.count,
          hasMore:
            mode === "incremental" && prev ? prev.hasMore : latest.length >= PAGE_SIZE,
          loggedIn: d.loggedIn,
          me: d.me,
          admin: d.admin,
        }));
        setStatus("ready");
      })
      .catch(() => {
        // 已经加载成功过的话，后台轮询偶尔失败就保持现状，下一轮再试。
        setStatus((prev) => (prev === "ready" ? prev : "error"));
      });
  }, [slug]);

  useEffect(() => {
    let timer: number | null = null;
    const pause = () => {
      if (timer != null) { window.clearInterval(timer); timer = null; }
    };
    const run = () => {
      if (document.visibilityState === "hidden" || liveRef.current) return;
      pollCount.current = nextPollCount(pollCount.current);
      void load(pollingMode(channelRef.current?.comments.at(-1)?.id ?? null, pollCount.current));
    };
    const onLive = (event: Event) => {
      const detail = (event as CustomEvent<{ kind: string; connected?: boolean; type?: string }>).detail;
      if (detail.kind === "status") {
        liveRef.current = Boolean(detail.connected);
        if (liveRef.current) {
          pause();
          void load("full");
        } else {
          start();
        }
      } else if (detail.kind === "update" && detail.type === "comments") void load("full");
    };
    const start = () => {
      if (timer == null && document.visibilityState === "visible" && !liveRef.current) timer = window.setInterval(run, POLL_MS);
    };
    const resume = () => {
      if (document.visibilityState === "visible") { void load("full"); start(); }
    };
    start();
    void load("full");
    window.addEventListener("focus", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("botstaff:live", onLive);
    return () => {
      pause();
      window.removeEventListener("focus", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("botstaff:live", onLive);
    };
  }, [load]);

  const comments = channel?.comments;
  useEffect(() => {
    const el = listRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [comments]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
  };

  const retry = () => {
    setStatus("loading");
    void load();
  };

  // 往更早翻一页：以当前最早一条的 id 为锚点前插，忙锁挡住连点。
  const loadOlder = async () => {
    const oldest = channel?.comments[0]?.id;
    if (loadingOlder || oldest == null) return;
    setLoadingOlder(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/comments?slug=${encodeURIComponent(slug)}&before=${oldest}&limit=${PAGE_SIZE}`,
      );
      const d = await res.json();
      if (!d.ok) throw new Error("bad response");
      const older = d.comments as Comment[];
      mutationSeq.current++;
      setChannel((prev) =>
        prev && {
          ...prev,
          comments: unionComments(older, prev.comments),
          hasMore: older.length >= PAGE_SIZE,
        },
      );
    } catch {
      setError("加载更早留言失败，稍后再试");
    } finally {
      setLoadingOlder(false);
    }
  };

  const send = async () => {
    const submitted = draft;
    const text = submitted.trim();
    if (!text || posting) return;
    setPosting(true);
    setError(null);
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, body: text }),
      });
      const d = await res.json();
      if (d.ok) {
        const c = d.comment as Comment;
        mutationSeq.current++;
        stickRef.current = true; // 自己发的消息一定要看到
        setChannel((prev) =>
          !prev || prev.comments.some((x) => x.id === c.id)
            ? prev
            : { ...prev, comments: [...prev.comments, c], count: prev.count + 1 },
        );
        // 等待期间用户又敲了字就保留，只清掉刚发出去的那一版。
        setDraft((prev) => (prev === submitted ? "" : prev));
        // 头部「N 位粉丝 · N 条留言」是服务端快照，让服务端重渲染跟上。
        router.refresh();
      } else {
        setError(d.error ?? "发送失败，稍后再试");
      }
    } catch {
      setError("网络错误，稍后再试");
    } finally {
      setPosting(false);
      inputRef.current?.focus();
    }
  };

  const remove = async (id: number) => {
    if (deletingId !== null) return;
    if (!window.confirm("确定删除这条留言吗？")) return;
    setDeletingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/comments?id=${id}`, { method: "DELETE" });
      const d = await res.json().catch(() => null);
      // 404 说明别人已经删掉了：本地同样移除即可。
      if (d?.ok || res.status === 404) {
        mutationSeq.current++;
        setChannel(
          (prev) =>
            prev && {
              ...prev,
              comments: prev.comments.filter((c) => c.id !== id),
              count: Math.max(0, prev.count - 1),
            },
        );
        void load(); // 再和服务端对一次账，数量以服务端为准
        // 头部留言数同样是服务端快照，删除后同步重渲染。
        router.refresh();
        listRef.current?.focus();
      } else {
        setError(d?.error ?? "删除失败");
      }
    } catch {
      setError("网络错误，稍后再试");
    } finally {
      setDeletingId(null);
    }
  };

  const canDelete = (c: Comment) =>
    Boolean(channel && (channel.admin || channel.me?.login === c.login));

  return (
    <section className="rounded-2xl border border-cyan-500/15 bg-zinc-900/70 p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-mono text-sm text-cyan-300">
          爱豆粉丝团
          {status === "ready" && channel && channel.count > 0 && (
            <span className="ml-2 text-xs text-zinc-400">{channel.count} 条留言</span>
          )}
        </h2>
        <p className="text-xs text-zinc-400">每个 Bot 的专属频道 · 登录后加入</p>
      </div>

      {status === "loading" && (
        <p className="py-8 text-center text-sm text-zinc-400">频道加载中…</p>
      )}

      {status === "error" && (
        <div role="alert" className="py-6 text-center">
          <button
            type="button"
            onClick={retry}
            className="rounded-lg border border-rose-500/40 px-4 py-1.5 text-sm text-rose-300 hover:bg-rose-500/10"
          >
            加载失败，重试
          </button>
        </div>
      )}

      {status === "ready" && channel && (
        <>
          <div
            ref={listRef}
            onScroll={onScroll}
            tabIndex={0}
            role="region"
            aria-label="留言列表"
            className="mt-4 max-h-[420px] overflow-y-auto pr-1 focus-visible:outline focus-visible:outline-1 focus-visible:outline-cyan-500/50"
          >
            <div role="log" aria-live="polite" className="space-y-3">
              {channel.hasMore && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={loadOlder}
                    disabled={loadingOlder}
                    aria-label="加载更早的留言"
                    className="rounded-lg border border-zinc-700 px-3 py-1 text-xs text-zinc-300 hover:border-cyan-500/40 hover:text-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {loadingOlder ? "加载中…" : "加载更早的留言"}
                  </button>
                </div>
              )}
              {channel.comments.length === 0 && (
                <p className="py-8 text-center text-sm text-zinc-400">还没有人留言，来抢第一条。</p>
              )}
              {channel.comments.map((c) => (
                <div key={c.id} className="flex gap-3">
                  <Avatar name={c.name || c.login} avatar={c.avatar} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-200">{c.name || c.login}</span>
                      {channel.me?.login === c.login && (
                        <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-xs text-cyan-300">
                          我
                        </span>
                      )}
                      <span className="text-xs text-zinc-400">{timeText(c.ts)}</span>
                      {canDelete(c) && (
                        <button
                          type="button"
                          aria-label={`删除 ${c.login} 的留言`}
                          onClick={() => remove(c.id)}
                          disabled={deletingId !== null}
                          className="text-xs text-zinc-400 hover:text-rose-400 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {deletingId === c.id ? "删除中…" : "删除"}
                        </button>
                      )}
                    </div>
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-zinc-300">
                      {c.body}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {error && (
            <p role="alert" className="mt-3 text-xs text-rose-400">
              {error}
            </p>
          )}

          {channel.loggedIn ? (
            <div className="mt-4 border-t border-zinc-800 pt-4">
              <textarea
                ref={inputRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value.slice(0, MAX_LEN))}
                rows={2}
                maxLength={MAX_LEN}
                aria-label="留言内容"
                placeholder="给爱豆留个言…"
                className="w-full resize-none rounded-lg border border-zinc-700 bg-zinc-950/80 p-3 text-sm text-zinc-200 outline-none placeholder:text-zinc-500 focus:border-cyan-500/50"
              />
              <div className="mt-2 flex items-center justify-between">
                <span className="text-xs text-zinc-400">
                  {draft.length}/{MAX_LEN}
                </span>
                <button
                  type="button"
                  onClick={send}
                  disabled={posting || !draft.trim()}
                  className="rounded-lg bg-cyan-500/90 px-4 py-1.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-cyan-400 disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-500"
                >
                  {posting ? "发送中…" : "发送"}
                </button>
              </div>
            </div>
          ) : (
            <p className="mt-4 border-t border-zinc-800 pt-4 text-sm text-zinc-400">
              <LoginLink className="text-cyan-400 hover:underline">
                登录后加入粉丝团 →
              </LoginLink>
            </p>
          )}
        </>
      )}
    </section>
  );
}
