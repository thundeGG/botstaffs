"use client";

import { useEffect, useState } from "react";
import LoginLink from "./LoginLink";

type RatingState = {
  avg: number;
  count: number;
  mine: number | null;
  loggedIn: boolean;
};

export default function RatingPanel({ slug }: { slug: string }) {
  const [state, setState] = useState<RatingState | null>(null);
  const [hover, setHover] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/rate?slug=${slug}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setState({ avg: d.avg, count: d.count, mine: d.mine, loggedIn: d.loggedIn });
      })
      .catch(() => {});
  }, [slug]);

  const rate = async (stars: number) => {
    if (!state?.loggedIn) {
      setMsg("登录后才能评分");
      return;
    }
    const res = await fetch("/api/rate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug, stars }),
    });
    const d = await res.json();
    if (d.ok) {
      setState({ avg: d.avg, count: d.count, mine: d.mine, loggedIn: true });
      setMsg(null);
    } else {
      setMsg(d.error ?? "评分失败");
    }
  };

  return (
    <div className="rounded-2xl border border-cyan-500/20 bg-zinc-900/70 p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-mono text-sm text-cyan-300">评分</h3>
        {state && state.count > 0 && (
          <span className="font-mono text-sm text-amber-400">
            ★ {state.avg.toFixed(1)}{" "}
            <span className="text-xs text-zinc-400">({state.count} 人)</span>
          </span>
        )}
      </div>
      <div className="mt-3 flex gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            onMouseEnter={() => setHover(n)}
            onClick={() => rate(n)}
            aria-label={`评 ${n} 星`}
            className={`text-2xl transition-colors ${
              n <= (hover || state?.mine || 0) ? "text-amber-400" : "text-zinc-700 hover:text-amber-300"
            }`}
          >
            ★
          </button>
        ))}
      </div>
      {state?.mine != null && (
        <p className="mt-2 text-xs text-zinc-400">你的评分：{state.mine} ★（可修改）</p>
      )}
      {msg && (
        <p className="mt-2 text-xs text-zinc-400">
          {msg}{" "}
          {!state?.loggedIn && (
            <LoginLink className="text-cyan-400 hover:underline">GitHub 登录 →</LoginLink>
          )}
        </p>
      )}
      {state?.count === 0 && !msg && (
        <p className="mt-2 text-xs text-zinc-400">暂无评分，登录后来打第一颗星</p>
      )}
    </div>
  );
}