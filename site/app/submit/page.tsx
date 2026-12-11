"use client";

import { useEffect, useRef, useState } from "react";
import { collectFolder } from "@/lib/folder-zip";

type User = { login: string; avatar: string } | null;

export default function SubmitPage() {
  const [user, setUser] = useState<User>(null);
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [packing, setPacking] = useState(false);
  const [folder, setFolder] = useState<{ name: string; entries: number } | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef<{ blob: Blob; name: string } | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setUser(d.user))
      .catch(() => setUser(null))
      .finally(() => setLoaded(true));
  }, []);

  // React strips unknown JSX attributes, so set the folder-picking flags by hand.
  useEffect(() => {
    const el = dirRef.current;
    if (el) {
      el.setAttribute("webkitdirectory", "");
      el.setAttribute("directory", "");
    }
  }, [user]);

  const pickFolder = async (list: FileList | null) => {
    const files = list ? Array.from(list) : [];
    if (files.length === 0) return;
    pendingRef.current = null;
    setPacking(true);
    setMsg(null);
    setFolder(null);
    setSkipped([]);
    try {
      const packed = await collectFolder(files);
      if (fileRef.current) fileRef.current.value = "";
      setFolder({ name: packed.filename, entries: packed.entries });
      setSkipped(packed.skipped);
      pendingRef.current = {
        blob: new Blob([packed.bytes as BlobPart], { type: "application/zip" }),
        name: packed.filename,
      };
      setMsg(
        `📦 已打包 ${packed.root}/ → ${packed.filename}（${packed.entries} 个文件 · ${(
          packed.packedSize / 1048576
        ).toFixed(1)}MB），点「提交审核」上传。`,
      );
    } catch (e) {
      setMsg(`❌ ${e instanceof Error ? e.message : "打包失败"}`);
    } finally {
      if (dirRef.current) dirRef.current.value = "";
      setPacking(false);
    }
  };

  const upload = async () => {
    const pending = pendingRef.current;
    const f = pending ? pending.blob : fileRef.current?.files?.[0];
    if (!f) return setMsg("请先选择 ZIP 包或 Bot 文件夹");
    setBusy(true);
    setMsg(null);
    try {
      const form = new FormData();
      form.append("bundle", f, pending ? pending.name : (f as File).name);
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
          上传 Bot 包（ZIP，或直接选文件夹、由浏览器打包，打包后 ≤20MB、≤2000 个文件）：根目录需含
          bot.json 与 SKILL.md。选文件夹时会自动跳过 .git、node_modules、memory/、notes/、.env
          等私有或无关文件，并在下方列出跳过了哪些。提交后进入人工审核，通过后发布到市场；
          私有记忆与凭据会被自动拒收。
        </p>

        {!loaded ? null : user ? (
          <div className="mt-8 rounded-2xl border border-cyan-500/20 bg-zinc-900/70 p-6">
            <p className="font-mono text-sm text-cyan-300">以 {user.login} 身份提交</p>
            <input
              ref={fileRef}
              type="file"
              accept=".zip,application/zip"
              aria-label="选择 ZIP 包"
              disabled={busy || packing}
              onChange={() => {
                pendingRef.current = null;
                setFolder(null);
                setSkipped([]);
                setMsg(null);
              }}
              className="mt-4 block w-full text-sm text-zinc-400 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-600 file:px-4 file:py-2 file:text-[#fff] hover:file:bg-cyan-500 disabled:opacity-50"
            />
            <input
              ref={dirRef}
              type="file"
              multiple
              aria-label="选择 Bot 文件夹"
              className="hidden"
              onChange={(e) => pickFolder(e.target.files)}
            />
            <button
              onClick={() => dirRef.current?.click()}
              disabled={busy || packing}
              className="mt-3 w-full rounded-lg border border-cyan-500/40 py-2 text-sm font-semibold text-cyan-300 hover:bg-cyan-500/10 disabled:opacity-50"
            >
              {packing
                ? "打包中…"
                : folder
                  ? `✅ 已打包 ${folder.name} · ${folder.entries} 个文件`
                  : "或选择 Bot 文件夹"}
            </button>
            <button
              onClick={upload}
              disabled={busy || packing}
              className="mt-4 w-full rounded-lg bg-gradient-to-r from-cyan-600 to-violet-600 py-2 text-sm font-semibold text-[#fff] hover:from-cyan-500 hover:to-violet-500 disabled:opacity-50"
            >
              {busy ? "上传中…" : "提交审核"}
            </button>
            {msg && (
              <p role="status" aria-live="polite" className="mt-3 text-sm text-zinc-300">
                {msg}
              </p>
            )}
            {skipped.length > 0 && (
              <p className="mt-2 text-xs text-zinc-500">
                已自动跳过 {skipped.length} 项私有/无关文件：
                {skipped.slice(0, 8).map((s) => (
                  <span key={s} className="mr-1 font-mono text-zinc-400">
                    {s}
                  </span>
                ))}
                {skipped.length > 8 && <span className="font-mono text-zinc-400">…</span>}
              </p>
            )}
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