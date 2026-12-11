"use client";

import { useCallback, useEffect, useState } from "react";

type ListedBot = { slug: string; name: string; version: string };

export default function AdminPublished() {
  const [bots, setBots] = useState<ListedBot[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch("/api/admin/bots")
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setBots(d.bots);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const delist = async (slug: string) => {
    if (!window.confirm(`下架 ${slug}？市场与安装索引将移除它（Release 与已安装副本保留）。`)) return;
    setBusy(slug);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/bots", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      const d = await res.json();
      setMsg(d.ok ? `✅ ${slug} 已下架\n${d.log ?? ""}` : `❌ ${d.error}\n${d.log ?? ""}`);
      load();
    } catch {
      setMsg("❌ 网络错误");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="mt-10">
      <h2 className="font-mono text-sm text-cyan-300">在架 Bot · {bots.length}</h2>
      <div className="mt-3 space-y-2">
        {bots.map((b) => (
          <div
            key={b.slug}
            className="flex items-center gap-3 rounded-lg bg-zinc-800/60 px-3 py-2 text-sm"
          >
            <span className="font-mono text-white">{b.slug}</span>
            <span className="text-xs text-zinc-500">v{b.version}</span>
            <button
              onClick={() => delist(b.slug)}
              disabled={busy === b.slug}
              className="ml-auto rounded bg-red-900/60 px-2 py-1 text-xs text-red-300 hover:bg-red-900 disabled:opacity-50"
            >
              {busy === b.slug ? "下架中…" : "下架"}
            </button>
          </div>
        ))}
      </div>
      {msg && (
        <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-black p-3 font-mono text-xs text-emerald-400">
          {msg}
        </pre>
      )}
    </section>
  );
}