"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CATEGORY_LABELS, HOST_LABELS, installCommand, type Bot } from "@/lib/catalog";

export default function BotCard({
  bot,
  hires = 0,
  rating,
}: {
  bot: Bot;
  hires?: number;
  rating?: { avg: number; count: number };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [installing, setInstalling] = useState(false);
  const [host, setHost] = useState(bot.hosts[0]);
  const [copied, setCopied] = useState(false);
  const [count, setCount] = useState(hires);

  const tilt = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--rx", `${-y * 14}deg`);
    el.style.setProperty("--ry", `${x * 14}deg`);
    el.style.setProperty("--mx", `${(x + 0.5) * 100}%`);
    el.style.setProperty("--my", `${(y + 0.5) * 100}%`);
  };
  const reset = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
  };

  const copy = async () => {
    await navigator.clipboard.writeText(installCommand(bot, host));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
    setCount((c) => c + 1);
    fetch("/api/hire", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: bot.slug }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setCount(d.count);
      })
      .catch(() => {});
  };

  return (
    <div style={{ perspective: "900px" }}>
      <div
        ref={ref}
        onMouseMove={tilt}
        onMouseLeave={reset}
        onClick={() => router.push(`/bots/${bot.slug}`)}
        className="bot-card relative cursor-pointer rounded-2xl border border-cyan-500/20 bg-zinc-900/80 p-5 transition-transform duration-150 hover:border-cyan-400/50 hover:shadow-[0_0_28px_rgba(34,211,238,0.15)]"
      >
        <div className="holo pointer-events-none absolute inset-0 rounded-2xl" />
        <div className="relative">
          <div className="mb-3 flex h-28 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 via-violet-600 to-fuchsia-600 text-4xl font-black text-[#fff]/90">
            {bot.name.slice(0, 2)}
          </div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold text-white">
              <Link href={`/bots/${bot.slug}`} className="hover:text-cyan-300">
                {bot.name}
              </Link>
            </h3>
            <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-xs text-cyan-300">⭐ 明星员工</span>
          </div>
          <p className="mt-0.5 font-mono text-xs text-violet-400">
            {CATEGORY_LABELS[bot.category] ?? bot.category}
          </p>
          <p className="mt-2 line-clamp-3 text-sm text-zinc-400">{bot.description.zh}</p>
          <p className="mt-3 text-xs text-zinc-500">作者 {bot.author.github}</p>
          <div className="mt-2 flex flex-wrap gap-1">
            {bot.tags.slice(0, 3).map((t) => (
              <span key={t} className="rounded bg-zinc-800 px-1.5 py-0.5 text-xs text-zinc-400">
                {t}
              </span>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-2">
            <span className="whitespace-nowrap font-mono text-xs text-amber-400">
              {rating && rating.count > 0 ? (
                <>
                  ★{rating.avg.toFixed(1)}{" "}
                  <span className="text-zinc-600">({rating.count})</span>
                </>
              ) : (
                <span className="text-zinc-600">暂无评分</span>
              )}
            </span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setInstalling(true);
              }}
              className="flex-1 rounded-lg bg-gradient-to-r from-cyan-600 to-violet-600 py-2 text-sm font-semibold text-[#fff] hover:from-cyan-500 hover:to-violet-500"
            >
              一键入职 ▾
            </button>
            <span className="whitespace-nowrap font-mono text-xs text-zinc-500">
              聘请 <span className="text-cyan-400">{count}</span>
            </span>
          </div>
        </div>
      </div>

      {installing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setInstalling(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-zinc-700 bg-zinc-900 p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-lg font-bold text-white">{bot.name} 入职</h4>
            <div className="mt-3 flex gap-2">
              {bot.hosts.map((h) => (
                <button
                  key={h}
                  onClick={() => setHost(h)}
                  className={`rounded-lg px-3 py-1.5 text-sm ${
                    host === h ? "bg-cyan-600 text-[#fff]" : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {HOST_LABELS[h] ?? h}
                </button>
              ))}
            </div>
            <p className="mt-4 text-xs text-zinc-500">复制命令到终端运行（需 Node.js ≥ 20）：</p>
            <code className="mt-1 block break-all rounded-lg bg-black p-3 text-xs text-emerald-400">
              {installCommand(bot, host)}
            </code>
            <div className="mt-4 flex gap-2">
              <button
                onClick={copy}
                className="flex-1 rounded-lg bg-gradient-to-r from-cyan-600 to-violet-600 py-2 text-sm font-semibold text-[#fff] hover:from-cyan-500 hover:to-violet-500"
              >
                {copied ? "已复制 ✓" : "复制命令"}
              </button>
              <a
                href={bot.url}
                className="flex-1 rounded-lg bg-zinc-800 py-2 text-center text-sm text-zinc-300 hover:bg-zinc-700"
              >
                下载 ZIP
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}