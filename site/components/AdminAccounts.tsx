"use client";

import { useCallback, useEffect, useState } from "react";

type Account = { login: string; added_by: string; ts: number };

export default function AdminAccounts() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [login, setLogin] = useState("");
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetch("/api/admin/accounts")
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setAccounts(d.accounts);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const add = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/accounts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ login, password: pw }),
      });
      const d = await res.json();
      if (d.ok) {
        setMsg(`✅ 已添加管理员 ${d.login}`);
        setLogin("");
        setPw("");
        load();
      } else {
        setMsg(`❌ ${d.error}`);
      }
    } catch {
      setMsg("❌ 网络错误");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (name: string) => {
    const res = await fetch("/api/admin/accounts", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ login: name }),
    });
    const d = await res.json();
    setMsg(d.ok ? `✅ 已移除 ${name}` : `❌ ${d.error}`);
    load();
  };

  return (
    <section className="mt-10">
      <h2 className="font-mono text-sm text-cyan-300">密码管理员 · {accounts.length}</h2>
      <div className="mt-3 space-y-2">
        {accounts.map((a) => (
          <div
            key={a.login}
            className="flex items-center gap-3 rounded-lg bg-zinc-800/60 px-3 py-2 text-sm"
          >
            <span className="font-mono text-white">{a.login}</span>
            <span className="text-xs text-zinc-500">by {a.added_by}</span>
            <button
              onClick={() => remove(a.login)}
              className="ml-auto rounded bg-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-600"
            >
              移除
            </button>
          </div>
        ))}
        {accounts.length === 0 && (
          <p className="text-xs text-zinc-600">暂无密码管理员（环境变量账号不在此列）</p>
        )}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <input
          value={login}
          onChange={(e) => setLogin(e.target.value)}
          placeholder="新管理员账号"
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
        />
        <input
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          type="password"
          placeholder="密码（≥8 位）"
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
        />
        <button
          onClick={add}
          disabled={busy}
          className="rounded-lg bg-gradient-to-r from-cyan-600 to-violet-600 px-4 py-2 text-sm font-semibold text-[#fff] disabled:opacity-50"
        >
          {busy ? "添加中…" : "添加管理员"}
        </button>
      </div>
      {msg && <p className="mt-2 text-xs text-zinc-400">{msg}</p>}
    </section>
  );
}