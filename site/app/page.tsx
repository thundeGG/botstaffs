import Link from "next/link";
import MarketGrid from "@/components/MarketGrid";
import { loadCatalog } from "@/lib/catalog-server";

export default function Home() {
  const bots = loadCatalog();
  return (
    <main className="flex-1 bg-zinc-950 pb-20">
      <header className="mx-auto max-w-6xl px-4 pb-10 pt-16 text-center">
        <h1 className="text-4xl font-black text-white sm:text-5xl">
          Bot 市场：<span className="text-indigo-400">{bots.length}</span> 个可安装的 Bot
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-zinc-400">
          探索、搜索并一键安装社区 Bot 到 OpenBot、Orca、DS-Bot。
          真实安装统计，每周排行榜，3D 闪卡展示。
        </p>
        <Link
          href="/leaderboard"
          className="mt-4 inline-block rounded-full border border-indigo-500 px-4 py-1.5 text-sm text-indigo-400 hover:bg-indigo-500/10"
        >
          🏆 安装排行榜
        </Link>
      </header>

      <MarketGrid bots={bots} />

      <section className="mx-auto mt-20 max-w-6xl px-4">
        <h2 className="text-center text-2xl font-bold text-white">为什么选择 BotStaffs</h2>
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["校验过的包", "每个 Bot 包带 SHA-256 校验，安装前自动验证完整性。"],
            ["多宿主一键装", "同一份包适配 OpenBot / Orca / DS-Bot，后续持续扩展。"],
            ["真实安装统计", "排行榜基于去重后的真实安装事件，不是外链点击。"],
            ["隐私安全", "发布包经过私有内容扫描，记忆与凭据绝不随包分发。"],
          ].map(([t, d]) => (
            <div key={t} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
              <h3 className="font-bold text-white">{t}</h3>
              <p className="mt-2 text-sm text-zinc-400">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-3xl px-4">
        <h2 className="text-center text-2xl font-bold text-white">如何安装</h2>
        <ol className="mt-6 space-y-4 text-zinc-400">
          <li>1️⃣ 浏览或搜索，挑一个合适的 Bot。</li>
          <li>2️⃣ 点「一键安装」，选择你的宿主（OpenBot / Orca / DS-Bot）。</li>
          <li>3️⃣ 复制命令到终端运行，包自动校验并落入技能目录。</li>
          <li>4️⃣ 在宿主里开始和你的新 Bot 对话。</li>
        </ol>
      </section>
    </main>
  );
}