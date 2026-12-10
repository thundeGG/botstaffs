"use client";

import { useMemo, useState } from "react";
import BotCard from "./BotCard";
import { CATEGORY_LABELS, type Bot } from "@/lib/catalog";

export default function MarketGrid({ bots }: { bots: Bot[] }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);

  const cats = useMemo(
    () => [...new Set(bots.map((b) => b.category))],
    [bots],
  );
  const shown = bots.filter((b) => {
    if (cat && b.category !== cat) return false;
    if (!q) return true;
    const s = q.toLowerCase();
    return (
      b.name.toLowerCase().includes(s) ||
      b.description.zh.includes(q) ||
      b.tags.some((t) => t.includes(s))
    );
  });

  return (
    <section className="mx-auto w-full max-w-6xl px-4">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="搜索 Bot：名字、用途、标签…"
        className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-white placeholder-zinc-500 outline-none focus:border-indigo-500"
      />
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={() => setCat(null)}
          className={`rounded-full px-3 py-1 text-sm ${!cat ? "bg-indigo-600 text-white" : "bg-zinc-800 text-zinc-400"}`}
        >
          全部
        </button>
        {cats.map((c) => (
          <button
            key={c}
            onClick={() => setCat(c === cat ? null : c)}
            className={`rounded-full px-3 py-1 text-sm ${cat === c ? "bg-indigo-600 text-white" : "bg-zinc-800 text-zinc-400"}`}
          >
            {CATEGORY_LABELS[c] ?? c}
          </button>
        ))}
      </div>
      <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((b) => (
          <BotCard key={b.slug} bot={b} />
        ))}
      </div>
      {shown.length === 0 && (
        <p className="mt-10 text-center text-zinc-500">没有匹配的 Bot</p>
      )}
    </section>
  );
}