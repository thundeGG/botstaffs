"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import ThemeToggle from "./ThemeToggle";

type User = { login: string; avatar: string } | null;

const CREATE_BOT_URL = "https://github.com/thundeGG/create-bot-anything";

export default function SiteHeader() {
  const [user, setUser] = useState<User>(null);
  const [admin, setAdmin] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        setUser(d.user);
        setAdmin(Boolean(d.admin));
      })
      .catch(() => setUser(null))
      .finally(() => setLoaded(true));
  }, []);

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
  };

  return (
    <nav className="border-b border-cyan-500/15 bg-zinc-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link href="/" className="brand-gradient font-mono text-lg font-black">
          BotStaff
        </Link>
        <div className="flex items-center gap-3 text-sm">
          <ThemeToggle />
          <Link href="/leaderboard" className="text-zinc-400 hover:text-cyan-300">
            排行榜
          </Link>
          <Link href="/submit" className="text-zinc-400 hover:text-cyan-300">
            提交 Bot
          </Link>
          {admin && (
            <Link href="/admin" className="text-amber-400 hover:text-amber-300">
              审核台
            </Link>
          )}
          {loaded &&
            (user ? (
              <span className="flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {user.avatar && (
                  <img src={user.avatar} alt={user.login} className="h-6 w-6 rounded-full" />
                )}
                <span className="font-mono text-cyan-300">{user.login}</span>
                <button onClick={logout} className="text-zinc-500 hover:text-zinc-300">
                  退出
                </button>
              </span>
            ) : (
              <a
                href="/api/auth/login"
                className="rounded-lg border border-cyan-500/40 px-3 py-1 font-mono text-cyan-300 hover:bg-cyan-500/10"
              >
                GitHub 登录
              </a>
            ))}
          <a
            href={CREATE_BOT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-zinc-400 hover:text-cyan-300"
          >
            想自己创建 Bot →
          </a>
        </div>
      </div>
    </nav>
  );
}