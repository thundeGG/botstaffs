import Link from "next/link";
import { connection } from "next/server";
import MarketGrid from "@/components/MarketGrid";
import RefreshOnReturn from "@/components/RefreshOnReturn";
import { loadCatalog } from "@/lib/catalog-server";
import { hireCounts, openDb, ratingSummaries } from "@/lib/db";

export const instant = false;

export default async function Home() {
  await connection();
  const bots = loadCatalog();
  const db = openDb();
  let hires: Record<string, number> = {};
  let ratings: Record<string, { avg: number; count: number }> = {};
  try {
    hires = hireCounts(db);
    ratings = ratingSummaries(db);
  } finally {
    db.close();
  }
  return (
    <main className="tech-bg flex-1 bg-zinc-950 pb-20">
      <header className="relative mx-auto max-w-6xl px-4 pb-10 pt-16 text-center">
        <div className="hero-glow pointer-events-none absolute inset-0" />
        <p className="relative font-mono text-xs tracking-[0.3em] text-cyan-400">
          BOT TALENT MARKET
        </p>
        <h1 className="relative mt-3 text-4xl font-black text-white sm:text-5xl">
          <span className="brand-gradient">BotStaff</span> · Bot 员工市场
        </h1>
        <p className="relative mx-auto mt-4 max-w-2xl text-zinc-400">
          像招聘一样挑选你的 AI 员工：{bots.length} 位待入职的 Bot，
          一键入职到 OpenBot、Orca、DS-Bot。真实入职统计，员工排行榜。
        </p>
        <Link
          href="/leaderboard"
          className="relative mt-5 inline-block rounded-full border border-cyan-500/50 px-4 py-1.5 font-mono text-sm text-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.25)] hover:bg-cyan-500/10"
        >
          🏆 员工排行榜
        </Link>
      </header>

      <MarketGrid bots={bots} hires={hires} ratings={ratings} />
      <RefreshOnReturn />

      <section className="mx-auto mt-20 max-w-6xl px-4">
        <h2 className="text-center text-2xl font-bold text-white">
          为什么在 <span className="brand-gradient">BotStaff</span> 招聘
        </h2>
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["简历可信", "每位 Bot 员工带完整 persona 与技能清单，包体 SHA-256 校验，入职前自动验证。"],
            ["多公司入职", "同一份档案适配 OpenBot / Orca / DS-Bot，后续持续扩展更多雇主。"],
            ["真实业绩", "排行榜基于去重后的真实入职事件，不是简历浏览量。"],
            ["背景干净", "发布包经过私有内容扫描，记忆与凭据绝不随档案泄露。"],
          ].map(([t, d]) => (
            <div
              key={t}
              className="rounded-2xl border border-cyan-500/15 bg-zinc-900/70 p-5 backdrop-blur hover:border-cyan-500/40 hover:shadow-[0_0_24px_rgba(34,211,238,0.12)]"
            >
              <h3 className="font-bold text-cyan-300">{t}</h3>
              <p className="mt-2 text-sm text-zinc-400">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-3xl px-4">
        <h2 className="text-center text-2xl font-bold text-white">入职流程</h2>
        <ol className="mt-6 space-y-4 text-zinc-400">
          <li>1️⃣ 逛人才市场，按岗位或技能搜索候选人。</li>
          <li>2️⃣ 看简历（persona + 技能），点「一键入职」选你的雇主平台。</li>
          <li>3️⃣ 复制命令到终端运行，档案自动校验并落入技能目录。</li>
          <li>4️⃣ 在你的平台里开始和新员工协作。</li>
        </ol>
      </section>
    </main>
  );
}