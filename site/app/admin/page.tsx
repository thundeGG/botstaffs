"use client";

import { useCallback, useEffect, useState } from "react";

type Submission = {
  id: number;
  slug: string;
  version: string;
  author_login: string;
  sha256: string;
  status: string;
  ts: number;
};

type Me = { user: { login: string } | null; admin: boolean };

export default function AdminPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [rows, setRows] = useState<Submission[]>([]);
  const [log, setLog] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(() => {
    fetch("/api/admin/submissions")
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setRows(d.submissions);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        setMe(d);
        if (d.admin) load();
      })
      .catch(() => setMe({ user: null, admin: false }));
  }, [load]);

  const act = async (id: number, action: "publish" | "reject") => {
    setBusy(id);
    setLog(null);
    try {
      const res = await fetch("/api/admin/submissions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const d = await res.json();
      setLog(d.ok ? `✅ ${d.status}\n${d.log ?? ""}` : `❌ ${d.error}\n${d.log ?? ""}`);
      load();
    } catch {
      setLog("❌ 网络错误");
    } finally {
      setBusy(null);
    }
  };

  if (!me) return <main className="flex-1 bg-zinc-950" />;
  if (!me.user) {
    return (
      <main className="tech-bg flex-1 bg-zinc-950 pb-20">
        <div className="mx-auto max-w-xl px-4 pt-16 text-center">
          <h1 className="text-2xl font-black text-white">审核台</h1>
          <a
            href="/api/auth/login"
            className="mt-6 inline-block rounded-lg border border-cyan-500/40 px-4 py-2 font-mono text-cyan-300 hover:bg-cyan-500/10"
          >
            GitHub 登录
          </a>
        </div>
      </main>
    );
  }
  if (!me.admin) {
    return (
      <main className="tech-bg flex-1 bg-zinc-950 pb-20">
        <div className="mx-auto max-w-xl px-4 pt-16 text-center">
          <h1 className="text-2xl font-black text-white">审核台</h1>
          <p className="mt-4 text-zinc-500">{me.user.login} 无审核权限</p>
        </div>
      </main>
    );
  }

  const pending = rows.filter((r) => r.status === "pending");
  const history = rows.filter((r) => r.status !== "pending");

  return (
    <main className="tech-bg flex-1 bg-zinc-950 pb-20">
      <div className="mx-auto max-w-4xl px-4 pt-12">
        <h1 className="text-3xl font-black text-white">
          Bot <span className="brand-gradient">审核台</span>
        </h1>
        <p className="mt-2 text-sm text-zinc-500">
          发布 = sha256 复核 → GitHub Release → 市场索引推送 → 即刻上架。
        </p>

        <h2 className="mt-8 font-mono text-sm text-cyan-300">待审核 · {pending.length}</h2>
        {pending.length === 0 && <p className="mt-3 text-sm text-zinc-600">没有待审提交</p>}
        <div className="mt-3 space-y-3">
          {pending.map((r) => (
            <div key={r.id} className="rounded-2xl border border-cyan-500/20 bg-zinc-900/70 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <p className="font-mono text-white">
                  {r.slug}@{r.version}
                </p>
                <span className="text-xs text-zinc-500">by {r.author_login}</span>
                <span className="text-xs text-zinc-600">{new Date(r.ts).toLocaleString()}</span>
                <div className="ml-auto flex gap-2">
                  <button
                    onClick={() => act(r.id, "publish")}
                    disabled={busy === r.id}
                    className="rounded-lg bg-gradient-to-r from-cyan-600 to-violet-600 px-3 py-1.5 text-sm font-semibold text-[#fff] disabled:opacity-50"
                  >
                    {busy === r.id ? "处理中…" : "发布上架"}
                  </button>
                  <button
                    onClick={() => act(r.id, "reject")}
                    disabled={busy === r.id}
                    className="rounded-lg bg-zinc-800 px-3 py-1.5 text-sm text-zinc-300 hover:bg-zinc-700 disabled:opacity-50"
                  >
                    驳回
                  </button>
                </div>
              </div>
              <p className="mt-2 break-all font-mono text-xs text-zinc-600">SHA-256 {r.sha256}</p>
            </div>
          ))}
        </div>

        {log && (
          <pre className="mt-6 whitespace-pre-wrap rounded-lg bg-black p-4 font-mono text-xs text-emerald-400">
            {log}
          </pre>
        )}

        {history.length > 0 && (
          <>
            <h2 className="mt-10 font-mono text-sm text-cyan-300">处理记录</h2>
            <table className="mt-3 w-full text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-700 text-zinc-500">
                  <th className="py-2 pr-4">Bot</th>
                  <th className="py-2 pr-4">提交者</th>
                  <th className="py-2">状态</th>
                </tr>
              </thead>
              <tbody>
                {history.map((r) => (
                  <tr key={r.id} className="border-b border-zinc-700">
                    <td className="py-2 pr-4 font-mono text-white">
                      {r.slug}@{r.version}
                    </td>
                    <td className="py-2 pr-4 text-zinc-400">{r.author_login}</td>
                    <td className="py-2 text-zinc-400">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </main>
  );
}