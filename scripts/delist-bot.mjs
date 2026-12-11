#!/usr/bin/env node
// Bot 下架：从市场索引移除（停止新安装），保留 Release 历史与已安装副本。
//   node scripts/delist-bot.mjs <slug> [--dry-run]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

export function removeFromIndex(bots, slug) {
  return bots.filter((b) => b.slug !== slug);
}

const isMain = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]));
if (isMain) {
  const [slug, ...flags] = process.argv.slice(2);
  const dry = flags.includes("--dry-run");
  if (!slug) {
    console.error("usage: delist-bot.mjs <slug> [--dry-run]");
    process.exit(1);
  }
  const indexFile = path.join(root, "bots", "index.json");
  const { bots } = JSON.parse(fs.readFileSync(indexFile, "utf8"));
  if (!bots.some((b) => b.slug === slug)) {
    console.error(`索引中不存在 ${slug}`);
    process.exit(1);
  }
  const next = removeFromIndex(bots, slug);
  if (dry) {
    console.log(`[dry-run] 将下架 ${slug}：索引 ${bots.length} → ${next.length}`);
    process.exit(0);
  }
  fs.writeFileSync(indexFile, `${JSON.stringify({ bots: next }, null, 2)}\n`);
  execFileSync("git", ["add", "bots/index.json"], { cwd: root });
  try {
    execFileSync("git", ["commit", "-m", `Delist ${slug} from marketplace`], { cwd: root });
  } catch {
    console.log("索引无变化，跳过提交");
  }
  let pushed = false;
  for (let attempt = 1; attempt <= 3 && !pushed; attempt++) {
    execFileSync("git", ["pull", "--rebase", "--autostash", "origin", "main"], { cwd: root, stdio: "inherit" });
    try {
      execFileSync("git", ["push"], { cwd: root, stdio: "inherit" });
      pushed = true;
    } catch (e) {
      if (attempt === 3) throw e;
      console.log(`push 被并发更新拒绝，第 ${attempt + 1} 次重试…`);
    }
  }
  const dbFile = path.join(root, "site", "data", "botstaffs.db");
  if (fs.existsSync(dbFile)) {
    const db = new DatabaseSync(dbFile);
    db.prepare("UPDATE submissions SET status = 'delisted' WHERE slug = ?").run(slug);
    db.close();
  }
  console.log(`✅ ${slug} 已下架（索引 ${next.length} 个 Bot；Release 保留）`);
}