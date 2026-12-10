"use client";

import { useEffect, useRef, useState } from "react";

type User = { login: string; avatar: string } | null;

export default function SubmitPage() {
  const [user, setUser] = useState<User>(null);
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setUser(d.user))
      .catch(() => setUser(null))
      .finally(() => setLoaded(true));
  }, []);

  const upload = async () => {
    const f = fileRef.current?.files?.[0];
    if (!f) return setMsg("请先选择 ZIP 包");
    setBusy(true);
    setMsg(null);
    try {
      const form = new FormData();
      form.append("bundle", f);
      const res = await fetch("/api/bots/upload", { method: "POST", body: form });
      const data = await res.json();
      setMsg(
        data.ok
          ? `✅ ${data.slug}@${data.version} 已提交，等待审核发布。`
          : `❌ ${data.error ?? "提交失败"}`,
      );
    } catch {
      setMsg("❌ 网络错误");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="tech-bg flex-1 bg-zinc-950 pb-20">
      <div className="mx-auto max-w-2xl px-4 pt-12">
        <h1 className="text-3xl font-black text-white">
          提交 <span className="brand-gradient">Bot 员工</span>
        </h1>
        <p className="mt-2 text-sm text-zinc-500">
          上传 Bot 包（ZIP，≤20MB）：根目录需含 bot.json 与 SKILL.md。
          提交后进入人工审核，通过后发布到市场。私有记忆与凭据会被自动拒收。
        </p>

        {!loaded ? null : user ? (
          <div className="mt-8 rounded-2xl border border-cyan-500/20 bg-zinc-900/70 p-6">
            <p className="font-mono text-sm text-cyan-300">以 {user.login} 身份提交</p>
            <input
              ref={fileRef}
              type="file"
              accept=".zip,application/zip"
              className="mt-4 block w-full text-sm text-zinc-400 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-600 file:px-4 file:py-2 file:text-[#fff] hover:file:bg-cyan-500"
            />
            <button
              onClick={upload}
              disabled={busy}
              className="mt-4 w-full rounded-lg bg-gradient-to-r from-cyan-600 to-violet-600 py-2 text-sm font-semibold text-[#fff] hover:from-cyan-500 hover:to-violet-500 disabled:opacity-50"
            >
              {busy ? "上传中…" : "提交审核"}
            </button>
            {msg && <p className="mt-3 text-sm text-zinc-300">{msg}</p>}
          </div>
        ) : (
          <div className="mt-8 rounded-2xl border border-cyan-500/20 bg-zinc-900/70 p-6 text-center">
            <p className="text-zinc-400">提交 Bot 需要先登录</p>
            <a
              href="/api/auth/login"
              className="mt-4 inline-block rounded-lg border border-cyan-500/40 px-4 py-2 font-mono text-cyan-300 hover:bg-cyan-500/10"
            >
              GitHub 登录
            </a>
          </div>
        )}
      </div>
    </main>
  );
}