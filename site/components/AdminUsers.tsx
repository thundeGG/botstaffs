"use client";

import { useCallback, useEffect, useState } from "react";

type AdminRow = {
  login: string;
  note: string;
  added_by: string;
  ts: number;
  source: "env" | "db" | "super";
};

const inputClass =
  "rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400";

export default function AdminUsers() {
  const [rows, setRows] = useState<AdminRow[]>([]);
  const [login, setLogin] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetch("/api/admin/users")
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setRows(d.admins);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const add = async () => {
    const name = login.trim();
    if (!name) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ login: name, note: note.trim() }),
      });
      const d = await res.json();
      if (!d.ok) {
        setMsg(`❌ ${d.error ?? "添加失败"}`);
      } else if (d.created) {
        setMsg(`✅ 已添加 ${name}`);
        setLogin("");
        setNote("");
      } else if (d.updated) {
        setMsg(`✅ ${name} 已在名单中，备注已更新`);
      } else if (d.existing === "env" || d.existing === "super") {
        setMsg(`ℹ️ ${name} 是内置管理员，无需添加`);
      } else {
        setMsg(`ℹ️ ${name} 已经是管理员`);
      }
      load();
    } catch {
      setMsg("❌ 网络错误");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: AdminRow) => {
    if (!window.confirm(`移除管理员 ${row.login}？`)) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/users?login=${encodeURIComponent(row.login)}`, {
        method: "DELETE",
      });
      const d = await res.json();
      if (!d.ok) {
        setMsg(`❌ ${d.error ?? "移除失败"}`);
      } else {
        setMsg(`✅ 已移除 ${row.login}`);
        load();
      }
    } catch {
      setMsg("❌ 网络错误");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-12">
      <h2 className="font-mono text-sm text-cyan-300">管理员 · {rows.length}</h2>
      <p className="mt-2 text-sm text-zinc-500">
        超级管理员和环境变量里的管理员只读；这里维护数据库中的管理员名单，GitHub 登录后按此名单放行。
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <input
          value={login}
          onChange={(e) => setLogin(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="GitHub 用户名"
          autoComplete="off"
          className={`w-56 ${inputClass}`}
        />
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="备注（可选）"
          autoComplete="off"
          maxLength={80}
          className={`min-w-40 flex-1 ${inputClass}`}
        />
        <button
          onClick={add}
          disabled={busy || !login.trim()}
          className="rounded-lg bg-gradient-to-r from-cyan-600 to-violet-600 px-4 py-2 text-sm font-semibold text-[#fff] disabled:opacity-50"
        >
          添加管理员
        </button>
      </div>

      {msg && <p className="mt-3 text-sm text-zinc-400">{msg}</p>}

      <div className="mt-4 space-y-2">
        {rows.map((row) => (
          <div
            key={row.login}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2"
          >
            <span className="font-mono text-sm text-white">{row.login}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] ${
                row.source === "super"
                  ? "bg-amber-500/10 text-amber-300"
                  : row.source === "env"
                    ? "bg-cyan-500/10 text-cyan-300"
                    : "bg-violet-500/10 text-violet-300"
              }`}
            >
              {row.source === "super"
                ? "超级管理员"
                : row.source === "env"
                  ? "环境变量"
                  : "数据库"}
            </span>
            {row.note && <span className="text-xs text-zinc-500">{row.note}</span>}
            {row.source === "db" && row.added_by && (
              <span className="text-xs text-zinc-600">
                由 {row.added_by} 添加 · {new Date(row.ts).toLocaleString()}
              </span>
            )}
            <div className="ml-auto">
              {row.source === "db" ? (
                <button
                  onClick={() => remove(row)}
                  disabled={busy}
                  className="rounded-lg bg-zinc-800 px-3 py-1 text-xs text-zinc-300 hover:bg-zinc-700 disabled:opacity-50"
                >
                  移除
                </button>
              ) : (
                <span className="text-xs text-zinc-600">只读</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}