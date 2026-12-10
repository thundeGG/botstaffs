"use client";

import { useMemo, useState } from "react";
import BotCard from "./BotCard";
import { CATEGORY_LABELS, type Bot } from "@/lib/catalog";

export default function MarketGrid({
  bots,
  hires,
  ratings,
}: {
  bots: Bot[];
  hires: Record<string, number>;
  ratings: Record<string, { avg: number; count: number }>;
}) {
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
        placeholder="搜索 Bot 员工：名字、岗位、技能…"
        className="w-full rounded-xl border border-cyan-500/25 bg-zinc-900/80 px-4 py-3 text-white placeholder-zinc-500 outline-none focus:border-cyan-400 focus:shadow-[0_0_16px_rgba(34,211,238,0.2)]"
      />
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={() => setCat(null)}
          className={`rounded-full px-3 py-1 font-mono text-sm ${!cat ? "bg-cyan-600 text-[#fff]" : "bg-zinc-800 text-zinc-400 hover:text-cyan-300"}`}
        >
          全部
        </button>
        {cats.map((c) => (
          <button
            key={c}
            onClick={() => setCat(c === cat ? null : c)}
            className={`rounded-full px-3 py-1 font-mono text-sm ${cat === c ? "bg-cyan-600 text-[#fff]" : "bg-zinc-800 text-zinc-400 hover:text-cyan-300"}`}
          >
            {CATEGORY_LABELS[c] ?? c}
          </button>
        ))}
      </div>
      <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((b) => (
          <BotCard key={b.slug} bot={b} hires={hires[b.slug] ?? 0} rating={ratings[b.slug]} />
        ))}
      </div>
      {shown.length === 0 && (
        <p className="mt-10 text-center text-zinc-500">没有匹配的 Bot 员工</p>
      )}
    </section>
  );
}