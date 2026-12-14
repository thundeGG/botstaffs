import Link from "next/link";
import { connection } from "next/server";
import { loadCatalog } from "@/lib/catalog-server";
import { CATEGORY_LABELS } from "@/lib/catalog";
import { leaderboard, openDb, totalInstalls } from "@/lib/db";
import { fillBoard } from "@/lib/leaderboard-fill";
import RefreshOnReturn from "@/components/RefreshOnReturn";

const PERIODS = {
  week: { label: "周榜", days: 7 },
  month: { label: "月榜", days: 30 },
  all: { label: "总榜", days: 0 },
} as const;

type Period = keyof typeof PERIODS;

const TOP_N = 20;

export const instant = false;

export default async function Leaderboard({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  // Render at request time: the window uses Date.now() and must not be cached.
  await connection();
  const { period: raw } = await searchParams;
  const period: Period = raw && raw in PERIODS ? (raw as Period) : "week";
  const bots = loadCatalog();
  const bySlug = new Map(bots.map((b) => [b.slug, b]));
  const db = openDb();
  let rows: { slug: string; installs: number }[];
  try {
    const days = PERIODS[period].days;
    rows = days
      ? leaderboard(db, { since: Date.now() - days * 24 * 60 * 60 * 1000, limit: TOP_N })
      : leaderboard(db, { limit: TOP_N });
    if (period === "all") {
      rows = rows.map((r) => ({ slug: r.slug, installs: totalInstalls(db, r.slug) }));
    }
    rows = fillBoard(rows, bots.map((b) => b.slug), TOP_N);
  } finally {
    db.close();
  }

  return (
    <main className="flex-1 bg-zinc-950 pb-20">
      <div className="mx-auto max-w-4xl px-4 pt-12">
        <RefreshOnReturn />
        <Link href="/" className="font-mono text-sm text-cyan-400 hover:underline">
          ← 返回市场
        </Link>
        <h1 className="mt-4 text-3xl font-black text-white">员工排行榜</h1>
        <p className="mt-2 text-sm text-zinc-500">
          口径：去重后的真实入职事件（同设备同 Bot 24 小时计 1 次）；每个榜单显示前 {TOP_N} 名，
          不足时列出全部已发布 Bot（入职数 0，置灰显示）。
        </p>
        <div className="mt-6 flex gap-2">
          {(Object.keys(PERIODS) as Period[]).map((p) => (
            <Link
              key={p}
              href={`/leaderboard?period=${p}`}
              className={`rounded-full px-4 py-1.5 font-mono text-sm ${
                period === p ? "bg-cyan-600 text-[#fff]" : "bg-zinc-800 text-zinc-400"
              }`}
            >
              {PERIODS[p].label}
            </Link>
          ))}
        </div>
        <table className="mt-6 w-full text-left">
          <thead>
            <tr className="border-b border-zinc-700 text-sm text-zinc-500">
              <th className="py-2 pr-4">#</th>
              <th className="py-2 pr-4">Bot</th>
              <th className="py-2 pr-4">分类</th>
              <th className="py-2 pr-4">作者</th>
              <th className="py-2 text-right">入职数</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const bot = bySlug.get(r.slug);
              return (
                <tr
                  key={r.slug}
                  className={`border-b border-zinc-700 text-sm ${r.installs ? "" : "opacity-50"}`}
                >
                  <td className="py-3 pr-4 font-bold text-zinc-500">{i + 1}</td>
                  <td className="py-3 pr-4 font-semibold text-white">{bot?.name ?? r.slug}</td>
                  <td className="py-3 pr-4 text-zinc-400">
                    {bot ? (CATEGORY_LABELS[bot.category] ?? bot.category) : "—"}
                  </td>
                  <td className="py-3 pr-4 text-zinc-400">{bot?.author.github ?? "—"}</td>
                  <td className="py-3 text-right font-bold text-cyan-400">{r.installs}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="mt-10 text-center text-zinc-500">这个时间段还没有入职记录</p>
        )}
      </div>
    </main>
  );
}