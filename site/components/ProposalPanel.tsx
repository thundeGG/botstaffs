"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import LoginLink from "./LoginLink";

type Status = "proposed" | "accepted" | "shelved";

type Proposal = {
  id: number;
  title: string;
  rationale: string;
  evidence: number[];
  category: string;
  status: Status;
  day: string;
  votes: number;
  voted: boolean;
};

type PanelState = {
  proposals: Proposal[];
  loggedIn: boolean;
  canDecide: boolean;
};

type LoadStatus = "loading" | "ready" | "error";

const CATEGORY_TEXT: Record<string, string> = {
  persona: "人设",
  skill: "技能",
  routine: "自动化",
  ux: "体验",
  other: "其他",
};

const STATUS_TEXT: Record<Status, string> = {
  proposed: "待采纳",
  accepted: "已采纳",
  shelved: "已搁置",
};

const STATUS_STYLE: Record<Status, string> = {
  proposed: "bg-zinc-800 text-zinc-400",
  accepted: "bg-emerald-500/15 text-emerald-400",
  shelved: "bg-zinc-800 text-zinc-400",
};

const REFRESH_MS = 30_000;
// 「加载更多」按 10→20→30→50 递增（单次上限 50）；「查看更早」把窗口 7→30→90 天。
const LIMIT_STEPS = [10, 20, 30, 50];
const DAY_STEPS = [7, 30, 90];

export default function ProposalPanel({ slug, author }: { slug: string; author: string }) {
  return <ProposalPanelInner key={slug} slug={slug} author={author} />;
}

function ProposalPanelInner({ slug, author }: { slug: string; author: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [state, setState] = useState<PanelState | null>(null);
  const [voting, setVoting] = useState(false);
  const [deciding, setDeciding] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState(DAY_STEPS[0]);
  const [limit, setLimit] = useState(LIMIT_STEPS[0]);
  const [fullPage, setFullPage] = useState(false);
  const [growing, setGrowing] = useState(false);
  // 每次本地投票/处理成功后递增：请求期间被它「超车」的加载结果已经过期，直接丢弃，
  // 否则慢返回的旧列表会把刚做的操作盖掉。
  const mutationSeq = useRef(0);
  const loadSeq = useRef(0);
  const pendingDecides = useRef(new Map<number, Status>());
  const liveRef = useRef(false);

  // 轮询与手动展开共用同一个加载：沿用当前 days/limit，返回条数 < limit 视为没有更多。
  const load = useCallback((opts: { force?: boolean; days?: number; limit?: number } = {}) => {
    const seq = mutationSeq.current;
    const my = ++loadSeq.current;
    const wantDays = opts.days ?? DAY_STEPS[0];
    const wantLimit = opts.limit ?? LIMIT_STEPS[0];
    return fetch(
      `/api/proposals?slug=${encodeURIComponent(slug)}&days=${wantDays}&limit=${wantLimit}`,
    )
      .then((r) => r.json())
      .then((d) => {
        if (!d.ok) throw new Error("bad response");
        if (my !== loadSeq.current || (!opts.force && seq !== mutationSeq.current)) return;
        const proposals = d.proposals.map((p: Proposal) => {
          const pending = pendingDecides.current.get(p.id);
          return pending ? { ...p, status: pending } : p;
        });
        setState({ proposals, loggedIn: d.loggedIn, canDecide: d.canDecide });
        setFullPage(proposals.length >= wantLimit);
        setStatus("ready");
      })
      .catch(() => {
        // 已经加载成功过：后台刷新偶尔失败就保持现状；首次加载失败才显示重试。
        setStatus((prev) => (prev === "ready" ? prev : "error"));
      });
  }, [slug]);

  useEffect(() => {
    const run = () => {
      if (document.visibilityState === "hidden" || liveRef.current) return;
      void load({ days, limit });
    };
    const onLive = (event: Event) => {
      const detail = (event as CustomEvent<{ kind: string; connected?: boolean; type?: string }>).detail;
      if (detail.kind === "status") {
        liveRef.current = Boolean(detail.connected);
        if (detail.connected) void load({ force: true, days, limit });
      } else if (detail.kind === "update" && detail.type === "proposals") void load({ force: true, days, limit });
    };
    const resume = () => {
      if (document.visibilityState === "visible") void load({ force: true, days, limit });
    };
    void load({ days, limit });
    const timer = setInterval(run, REFRESH_MS);
    window.addEventListener("focus", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("botstaff:live", onLive);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("botstaff:live", onLive);
    };
  }, [load, days, limit]);

  const retry = () => {
    setStatus("loading");
    void load({ days, limit });
  };

  // 加载更多：limit 沿台阶递增；查看更早：days 沿台阶放宽。都不回退现有状态。
  const grow = async (kind: "limit" | "days") => {
    if (growing) return;
    const nextLimit = kind === "limit" ? LIMIT_STEPS[LIMIT_STEPS.indexOf(limit) + 1] : limit;
    const nextDays = kind === "days" ? DAY_STEPS[DAY_STEPS.indexOf(days) + 1] : days;
    if (nextLimit == null || nextDays == null) return;
    setGrowing(true);
    setError(null);
    try {
      await load({ force: true, days: nextDays, limit: nextLimit });
      setDays(nextDays);
      setLimit(nextLimit);
    } finally {
      setGrowing(false);
    }
  };

  const patch = (id: number, fn: (p: Proposal) => Proposal) =>
    setState((prev) => prev && { ...prev, proposals: prev.proposals.map((p) => (p.id === id ? fn(p) : p)) });

  // 同一时间只允许一个应援请求在飞：快速连点会让多个切换请求乱序返回。
  const vote = async (id: number) => {
    if (voting) return;
    setVoting(true);
    setError(null);
    try {
      const res = await fetch("/api/proposals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const d = await res.json();
      if (d.ok) {
        mutationSeq.current++;
        patch(id, (p) => ({ ...p, voted: d.voted, votes: d.votes }));
      } else {
        setError(d.error ?? "应援失败，稍后再试");
      }
    } catch {
      setError("网络错误，稍后再试");
    } finally {
      setVoting(false);
    }
  };

  const setPending = (id: number, on: boolean) =>
    setDeciding((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  // 乐观更新状态；失败时重新拉取，而不是回滚到一个可能已经过期的旧值。
  const decide = async (id: number, next: Status) => {
    if (deciding.has(id)) return;
    setError(null);
    setPending(id, true);
    pendingDecides.current.set(id, next);
    mutationSeq.current++;
    patch(id, (p) => ({ ...p, status: next }));
    try {
      const res = await fetch("/api/proposals", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, status: next }),
      });
      const d = await res.json();
      if (d.ok) {
        pendingDecides.current.delete(id);
        mutationSeq.current++;
        patch(id, (p) => ({ ...p, status: d.status ?? next }));
        // 头部「已采纳 N 条」是服务端快照，采纳/搁置/恢复后让服务端重渲染。
        router.refresh();
      } else {
        pendingDecides.current.delete(id);
        mutationSeq.current++;
        setError(d.error ?? "操作失败");
        void load({ force: true, days, limit });
      }
    } catch {
      pendingDecides.current.delete(id);
      mutationSeq.current++;
      setError("网络错误，稍后再试");
      void load({ force: true, days, limit });
    } finally {
      setPending(id, false);
    }
  };

  return (
    <section className="rounded-2xl border border-cyan-500/15 bg-zinc-900/70 p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 font-mono text-sm text-cyan-300">
          共建提案
          <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-xs font-normal text-violet-300">
            AI 提炼
          </span>
        </h2>
        <p className="text-xs text-zinc-400">昨夜粉丝留言里提炼出的优化建议 · 支持你最想要的</p>
      </div>
      <p className="mt-1 text-xs text-zinc-400">由作者 {author} 决定是否采纳</p>

      {status === "loading" && <p className="py-8 text-center text-sm text-zinc-400">加载中…</p>}

      {status === "error" && (
        <div role="alert" className="py-6 text-center">
          <p className="text-sm text-rose-400">加载失败</p>
          <button
            type="button"
            onClick={retry}
            className="mt-2 rounded-lg border border-rose-500/40 px-4 py-1.5 text-sm text-rose-300 hover:bg-rose-500/10"
          >
            重试
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 text-xs text-rose-400">
          {error}
        </p>
      )}

      {status === "ready" && state && state.proposals.length === 0 && (
        <p className="py-8 text-center text-sm text-zinc-400">还没有提案，等今晚的提炼。</p>
      )}

      {status === "ready" && state && state.proposals.length > 0 && (
        <ul className="mt-4 space-y-3">
          {state.proposals.map((p) => (
            <li
              key={p.id}
              className={`rounded-xl border p-4 ${
                p.status === "accepted"
                  ? "border-emerald-500/30 bg-emerald-500/5"
                  : "border-zinc-800 bg-zinc-950/40"
              } ${p.status === "shelved" ? "opacity-60" : ""}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-white">{p.title}</h3>
                {p.category && (
                  <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-xs text-violet-300">
                    {CATEGORY_TEXT[p.category] ?? CATEGORY_TEXT.other}
                  </span>
                )}
                <span className={`rounded px-1.5 py-0.5 text-xs ${STATUS_STYLE[p.status] ?? STATUS_STYLE.proposed}`}>
                  {STATUS_TEXT[p.status] ?? STATUS_TEXT.proposed}
                </span>
                <span className="font-mono text-xs text-zinc-400">{p.day}</span>
              </div>
              {p.rationale && (
                <p className="mt-2 whitespace-pre-wrap break-words text-sm text-zinc-400">{p.rationale}</p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {state.loggedIn ? (
                  <button
                    type="button"
                    onClick={() => vote(p.id)}
                    disabled={voting}
                    aria-pressed={p.voted}
                    aria-label={`${p.voted ? "取消应援" : "应援"}：${p.title}`}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                      p.voted
                        ? "bg-cyan-500/90 text-zinc-950 hover:bg-cyan-400"
                        : "border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/10"
                    }`}
                  >
                    {p.voted ? "已应援" : "应援"}
                  </button>
                ) : (
                  <LoginLink className="rounded-lg border border-cyan-500/40 px-3 py-1 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/10">
                    登录后应援 →
                  </LoginLink>
                )}
                <span className="font-mono text-xs text-amber-400">🔥 {p.votes}</span>

                {state.canDecide && (
                  <span className="ml-auto flex gap-2">
                    {p.status !== "accepted" && (
                      <button
                        type="button"
                        onClick={() => decide(p.id, "accepted")}
                        disabled={deciding.has(p.id)}
                        aria-label={`采纳：${p.title}`}
                        className="text-xs text-emerald-400 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        采纳
                      </button>
                    )}
                    {p.status !== "shelved" && (
                      <button
                        type="button"
                        onClick={() => decide(p.id, "shelved")}
                        disabled={deciding.has(p.id)}
                        aria-label={`搁置：${p.title}`}
                        className="text-xs text-zinc-400 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        搁置
                      </button>
                    )}
                    {p.status !== "proposed" && (
                      <button
                        type="button"
                        onClick={() => decide(p.id, "proposed")}
                        disabled={deciding.has(p.id)}
                        aria-label={`恢复为待采纳：${p.title}`}
                        className="text-xs text-cyan-400 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        恢复
                      </button>
                    )}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {status === "ready" && state && (limit < 50 || days < 90) && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          {limit < 50 && fullPage && (
            <button
              type="button"
              onClick={() => grow("limit")}
              disabled={growing}
              aria-label="加载更多提案"
              className="rounded-lg border border-zinc-700 px-3 py-1 text-xs text-zinc-300 hover:border-cyan-500/40 hover:text-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {growing ? "加载中…" : "加载更多"}
            </button>
          )}
          {days < 90 && (
            <button
              type="button"
              onClick={() => grow("days")}
              disabled={growing}
              aria-label="查看更早的提案"
              className="rounded-lg border border-zinc-700 px-3 py-1 text-xs text-zinc-300 hover:border-violet-500/40 hover:text-violet-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {growing ? "加载中…" : `查看更早（近 ${DAY_STEPS[DAY_STEPS.indexOf(days) + 1]} 天）`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
