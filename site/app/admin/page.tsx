"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AdminPublished from "@/components/AdminPublished";
import LoginLink from "@/components/LoginLink";

type Submission = {
  id: number;
  slug: string;
  version: string;
  author_login: string;
  sha256: string;
  status: string;
  ts: number;
};

type Me = { user: { login: string } | null; admin: boolean; superAdmin?: boolean };

export default function AdminPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [rows, setRows] = useState<Submission[]>([]);
  const [log, setLog] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [pwUser, setPwUser] = useState("");
  const [pwPass, setPwPass] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwBusy, setPwBusy] = useState(false);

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

  const passwordLogin = async () => {
    setPwBusy(true);
    setPwMsg(null);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ user: pwUser, password: pwPass }),
      });
      const d = await res.json();
      if (d.ok) {
        const m = await fetch("/api/auth/me").then((r) => r.json());
        setMe(m);
        if (m.admin) load();
      } else {
        setPwMsg(d.error ?? "登录失败");
      }
    } catch {
      setPwMsg("网络错误");
    } finally {
      setPwBusy(false);
    }
  };

  if (!me) return <main className="flex-1 bg-zinc-950" />;
  if (!me.user) {
    return (
      <main className="tech-bg flex-1 bg-zinc-950 pb-20">
        <div className="mx-auto max-w-sm px-4 pt-16">
          <h1 className="text-center text-2xl font-black text-white">审核台登录</h1>
          <div className="mt-6 space-y-3 rounded-2xl border border-cyan-500/20 bg-zinc-900/70 p-6">
            <input
              value={pwUser}
              onChange={(e) => setPwUser(e.target.value)}
              placeholder="管理员账号"
              autoComplete="username"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
            />
            <input
              value={pwPass}
              onChange={(e) => setPwPass(e.target.value)}
              type="password"
              placeholder="密码"
              autoComplete="current-password"
              onKeyDown={(e) => e.key === "Enter" && passwordLogin()}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
            />
            <button
              onClick={passwordLogin}
              disabled={pwBusy}
              className="w-full rounded-lg bg-gradient-to-r from-cyan-600 to-violet-600 py-2 text-sm font-semibold text-[#fff] disabled:opacity-50"
            >
              {pwBusy ? "登录中…" : "登录"}
            </button>
            {pwMsg && <p className="text-center text-xs text-amber-400">{pwMsg}</p>}
          </div>
          <p className="mt-4 text-center text-xs text-zinc-600">
            或{" "}
            <LoginLink className="text-cyan-400 hover:underline">GitHub 登录</LoginLink>
            （限管理员名单）
          </p>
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
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black text-white">
              Bot <span className="brand-gradient">审核台</span>
            </h1>
        <p className="mt-2 text-sm text-zinc-500">
          发布 = sha256 复核 → GitHub Release → 市场索引推送 → 即刻上架。
        </p>
        {me.superAdmin && (
          <Link
            href="/admin/users"
            className="mt-3 inline-block rounded-lg border border-cyan-500/40 px-3 py-1.5 font-mono text-sm text-cyan-300 hover:bg-cyan-500/10"
          >
            管理员名单 →
          </Link>
        )}
          </div>
          {me.superAdmin && (
            <Link
              href="/admin/users"
              className="rounded-lg border border-cyan-500/40 px-4 py-2 font-mono text-sm text-cyan-300 hover:bg-cyan-500/10"
            >
              管理员名单 →
            </Link>
          )}
        </div>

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

        <AdminPublished />
      </div>
    </main>
  );
}