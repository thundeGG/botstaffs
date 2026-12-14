"use client";

import { useState } from "react";
import { HOST_LABELS, installCommand, type Bot } from "@/lib/catalog";

export default function InstallPanel({ bot }: { bot: Bot }) {
  const [host, setHost] = useState(bot.hosts[0]);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(installCommand(bot, host));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
    fetch("/api/hire", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: bot.slug }),
    }).catch(() => {});
  };

  return (
    <div className="rounded-2xl border border-cyan-500/20 bg-zinc-900/70 p-5">
      <h3 className="font-mono text-sm text-cyan-300">一键入职</h3>
      <div className="mt-3 flex flex-wrap gap-2">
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
      <p className="mt-4 text-xs text-zinc-400">复制命令到终端运行（需 Node.js ≥ 20）：</p>
      <code className="mt-1 block overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-black p-3 font-mono text-xs text-emerald-400">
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
  );
}