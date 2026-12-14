import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import Markdown from "react-markdown";
import InstallPanel from "@/components/InstallPanel";
import RatingPanel from "@/components/RatingPanel";
import FanZone from "@/components/FanZone";
import ProposalPanel from "@/components/ProposalPanel";
import BotLiveRefresh from "@/components/BotLiveRefresh";
import RefreshOnReturn from "@/components/RefreshOnReturn";
import BotTabs from "@/components/BotTabs";
import { CATEGORY_LABELS } from "@/lib/catalog";
import { loadCatalog } from "@/lib/catalog-server";
import { loadMcp, loadPersona, loadRoutines, loadSkills, scheduleText } from "@/lib/bot-detail";
import {
  acceptanceCount,
  commentCount,
  fanCount,
  openDb,
  proposalCountSince,
  totalInstalls,
} from "@/lib/db";

export const instant = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const bot = loadCatalog().find((b) => b.slug === slug);
  if (!bot) return {}; // Unknown slug: keep the site-wide metadata.
  return { title: `${bot.name} · ${bot.title} · Bot 爱豆`, description: bot.description.zh };
}

export default async function BotDetail({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  await connection();
  const bot = loadCatalog().find((b) => b.slug === slug);
  if (!bot) notFound();
  const persona = loadPersona(bot.slug, bot.name);
  const skills = loadSkills(bot.slug);
  const routines = loadRoutines(bot.slug);
  const mcp = loadMcp(bot.slug);
  const db = openDb();
  let installs = 0;
  let accepted = 0;
  let fans = 0;
  let comments = 0;
  let recentProposals = 0;
  try {
    installs = totalInstalls(db, bot.slug);
    accepted = acceptanceCount(db, bot.slug);
    fans = fanCount(db, bot.slug);
    comments = commentCount(db, bot.slug);
    recentProposals = proposalCountSince(db, bot.slug, Date.now() - 7 * 24 * 60 * 60 * 1000);
  } finally {
    db.close();
  }

  return (
    <main className="tech-bg flex-1 bg-zinc-950 pb-20">
      <div className="mx-auto max-w-6xl px-4 pt-10">
        <Link href="/" className="font-mono text-sm text-cyan-400 hover:underline">
          ← 返回人才市场
        </Link>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-black text-white">{bot.name}</h1>
          <span className="rounded bg-cyan-500/15 px-2 py-0.5 text-xs text-cyan-300">⭐ 明星员工</span>
          <span className="font-mono text-sm text-zinc-400">v{bot.version}</span>
        </div>
        <p className="mt-1 text-sm text-violet-400">
          {CATEGORY_LABELS[bot.category] ?? bot.category} · 作者 {bot.author.github} ·{" "}
          <span className="text-cyan-300">{fans} 位粉丝</span> ·{" "}
          <span className="text-cyan-300">{comments} 条留言</span> ·{" "}
          <span className="text-cyan-300">{recentProposals} 条提案</span> ·{" "}
          <a href="#proposals" className="text-emerald-400 hover:underline">
            已采纳 {accepted} 条粉丝提案
          </a>{" "}
          · <span className="text-cyan-400">{installs} 次入职</span>
        </p>

        <BotTabs
          overview={<>
        <div className="mt-8 grid gap-8 lg:grid-cols-[340px_1fr]">
          <div className="min-w-0 space-y-5">
            <div className="flex h-56 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 via-violet-600 to-fuchsia-600 text-6xl font-black text-[#fff]/90 shadow-[0_0_40px_rgba(139,92,246,0.25)]">
              {bot.name.slice(0, 2)}
            </div>
            <InstallPanel bot={bot} />
            <RatingPanel slug={bot.slug} />
            <RefreshOnReturn />
            <BotLiveRefresh slug={slug} />
            <div className="rounded-2xl border border-cyan-500/15 bg-zinc-900/70 p-5 text-xs text-zinc-400">
              <p className="font-mono text-cyan-300">档案校验</p>
              <p className="mt-2 break-all font-mono">SHA-256 {bot.sha256}</p>
              <div className="mt-3 flex flex-wrap gap-1">
                {bot.tags.map((t) => (
                  <span key={t} className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-400">
                    {t}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="min-w-0 rounded-2xl border border-cyan-500/15 bg-zinc-900/70 p-6">
            <h2 className="font-mono text-sm text-cyan-300">人设 · Persona</h2>
            <p className="mt-3 break-words text-sm leading-relaxed text-zinc-300">
              {bot.description.zh}
            </p>
            {persona ? (
              <details className="mt-4 border-t border-zinc-700 pt-3">
                <summary className="cursor-pointer text-xs text-zinc-400 hover:text-cyan-300">
                  展开完整人设（SKILL.md）
                </summary>
                <div className="persona mt-3 text-sm leading-relaxed text-zinc-300">
                  <Markdown components={{ h1: ({ children }) => <h2>{children}</h2> }}>
                    {persona}
                  </Markdown>
                </div>
              </details>
            ) : (
              <p className="mt-4 text-sm text-zinc-400">
                简历在发布包内，
                <a href={bot.url} className="text-cyan-400 hover:underline">
                  下载 ZIP
                </a>
                查看 SKILL.md。
              </p>
            )}

            {skills && (
              <section className="mt-6 border-t border-zinc-700 pt-4">
                <h2 className="font-mono text-sm text-cyan-300">技能清单 · {skills.length}</h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  {skills.map((s) =>
                    /\p{L}/u.test(s.description) ? (
                      <div key={s.name} className="rounded-lg bg-zinc-800/60 p-3 sm:w-[calc(50%-0.25rem)]">
                        <p className="text-sm font-semibold text-white">{s.name}</p>
                        <p className="mt-1 line-clamp-2 text-xs text-zinc-400">{s.description}</p>
                      </div>
                    ) : (
                      <span
                        key={s.name}
                        className="rounded-lg bg-zinc-800/60 px-3 py-1.5 text-sm text-zinc-300"
                      >
                        {s.name}
                      </span>
                    ),
                  )}
                </div>
              </section>
            )}

            {mcp && (
              <section className="mt-6 border-t border-zinc-700 pt-4">
                <h2 className="font-mono text-sm text-cyan-300">MCP 服务 · {mcp.length}</h2>
                <ul className="mt-3 space-y-1">
                  {mcp.map((m) => (
                    <li key={m.name} className="font-mono text-sm text-zinc-300">
                      {m.name}
                      {m.command && <span className="ml-2 text-xs text-zinc-400">{m.command}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {routines && (
              <section className="mt-6 border-t border-zinc-700 pt-4">
                <h2 className="font-mono text-sm text-cyan-300">自动化任务 · {routines.length}</h2>
                <div className="mt-3 space-y-2">
                  {routines.map((r) => (
                    <div key={r.name} className="rounded-lg bg-zinc-800/60 p-3">
                      <div className="flex items-center gap-2">
                        <p className="font-mono text-sm text-white">{r.name}</p>
                        <span
                          className={`rounded px-1.5 py-0.5 text-xs ${
                            r.active ? "bg-emerald-500/15 text-emerald-400" : "bg-zinc-700 text-zinc-400"
                          }`}
                        >
                          {r.active ? "运行中" : "已暂停"}
                        </span>
                        <span className="text-xs text-zinc-400">{scheduleText(r.schedule)}</span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-zinc-400">{r.instruction}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>

          </>}
          fans={<FanZone slug={bot.slug} />}
          proposals={<ProposalPanel slug={bot.slug} author={bot.author.github} />}
        />

      </div>
    </main>
  );
}