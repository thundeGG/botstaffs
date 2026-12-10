"use client";

import { useRef, useState } from "react";
import { CATEGORY_LABELS, HOST_LABELS, installCommand, type Bot } from "@/lib/catalog";

export default function BotCard({ bot }: { bot: Bot }) {
  const ref = useRef<HTMLDivElement>(null);
  const [installing, setInstalling] = useState(false);
  const [host, setHost] = useState(bot.hosts[0]);
  const [copied, setCopied] = useState(false);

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
  };

  return (
    <div style={{ perspective: "900px" }}>
      <div
        ref={ref}
        onMouseMove={tilt}
        onMouseLeave={reset}
        className="bot-card relative rounded-2xl border border-zinc-700 bg-zinc-900 p-5 transition-transform duration-150"
      >
        <div className="holo pointer-events-none absolute inset-0 rounded-2xl" />
        <div className="relative">
          <div className="mb-3 flex h-28 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-fuchsia-600 to-amber-500 text-4xl font-black text-white/90">
            {bot.name.slice(0, 2)}
          </div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold text-white">{bot.name}</h3>
            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-xs text-amber-400">⭐ 精选</span>
          </div>
          <p className="mt-0.5 text-xs text-indigo-400">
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
          <button
            onClick={() => setInstalling(true)}
            className="mt-4 w-full rounded-lg bg-indigo-600 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            一键安装 ▾
          </button>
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
            <h4 className="text-lg font-bold text-white">安装 {bot.name}</h4>
            <div className="mt-3 flex gap-2">
              {bot.hosts.map((h) => (
                <button
                  key={h}
                  onClick={() => setHost(h)}
                  className={`rounded-lg px-3 py-1.5 text-sm ${
                    host === h ? "bg-indigo-600 text-white" : "bg-zinc-800 text-zinc-400"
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
                className="flex-1 rounded-lg bg-indigo-600 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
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