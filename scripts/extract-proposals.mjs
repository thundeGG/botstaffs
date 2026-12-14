#!/usr/bin/env node
// 夜间提炼：把某天粉丝留言交给 LLM，提炼成「共建提案」写入 proposals 表。
//   node scripts/extract-proposals.mjs [--day YYYY-MM-DD] [--slug <slug>]
//        [--min-comments 3] [--limit 5] [--dry-run] [--force]
// 环境变量：LLM_BASE_URL（OpenAI 兼容，如 http://127.0.0.1:3425/v1）、LLM_API_KEY、LLM_MODEL；
//          BOTSTAFFS_DB（默认 <仓库>/site/data/botstaffs.db，按脚本位置解析，与当前目录无关）。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import {
  PROPOSALS_DDL,
  buildMessages,
  dayWindow,
  isDayEnded,
  isValidDay,
  parseProposals,
  shouldRun,
  todayInShanghai,
} from "./lib/proposals.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MAX_PROMPT_COMMENTS = 200; // 单个 Bot 一天最多喂给模型的留言数（取最新的）
const PAUSE_MS = 300;
const STALE_LOCK_MS = 10 * 60 * 1000;

const USAGE = `用法: node scripts/extract-proposals.mjs [选项]
  --day <YYYY-MM-DD>    提炼哪一天（东八区），默认今天
  --slug <slug>         只处理这一个 Bot
  --min-comments <n>    当天留言少于 n 条的 Bot 跳过，默认 3
  --limit <n>           每个 Bot 最多写入几条提案，默认 5（上限 10）
  --dry-run             只打印，不写库
  --force               该 Bot 在该日结束之后已有提案时也照样重跑（见下）
  --help                显示本说明
环境变量: LLM_BASE_URL  LLM_API_KEY  LLM_MODEL（必填）；BOTSTAFFS_DB（可选）

已结束的一天，只有在该日结束后写入的提案才算已提炼；白天手动跑过的部分结果不会阻止凌晨补跑，可能多出措辞相近的重复提案。
--force 会重跑；标题完全相同的提案仍会被唯一索引挡掉，但模型换个说法时会多出一批
近义提案，所以平时（含 cron）不要加 --force。
进行中的「今天」不受这条限制，可以反复跑，同样可能多出换了说法的近义提案。
任一 Bot 出错时脚本处理完所有 Bot 后以退出码 1 结束。
同一个库同时只允许一个提炼进程：库文件旁会建 <库>.extract.lock（--dry-run 不加锁）。`;

class FatalError extends Error {}

function parseArgs(argv) {
  const opts = { day: todayInShanghai(), slug: null, minComments: 3, limit: 5, dryRun: false, force: false, help: false };
  const intArg = (name, v, min, max) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw new FatalError(`${name} 需为 ${min}-${max} 的整数: ${v}`);
    return n;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new FatalError(`${a} 缺少参数值`);
      return argv[++i];
    };
    if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--force") opts.force = true;
    else if (a === "--day") opts.day = next();
    else if (a === "--slug") opts.slug = next();
    else if (a === "--min-comments") opts.minComments = intArg("--min-comments", next(), 1, 1000);
    else if (a === "--limit") opts.limit = intArg("--limit", next(), 1, 10);
    else throw new FatalError(`未知参数: ${a}`);
  }
  if (!isValidDay(opts.day)) throw new FatalError(`--day 格式应为 YYYY-MM-DD: ${opts.day}`);
  return opts;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function notifyProposals(slug) {
  const url = process.env.EVENTS_NOTIFY_URL;
  const secret = process.env.EVENTS_NOTIFY_SECRET;
  if (!url || !secret) return;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-events-secret": secret },
      body: JSON.stringify({ slug }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) console.log(`[通知] ${slug} notify HTTP ${res.status}`);
  } catch (err) {
    console.log(`[通知] ${slug} notify 失败：${err instanceof Error ? err.message : String(err)}`);
  }
}

async function callLlm({ baseUrl, apiKey, model }, messages) {
  const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, temperature: 0.3, messages }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new Error("LLM 返回里没有 message.content");
  return content;
}

// 独占锁：库文件旁的 <库>.extract.lock，防止两个进程同时提炼同一天。
// 已有锁就报错退出；锁超过 10 分钟只告警，不自动删除，交给运维确认后手动清理。
// 只有在本进程真的建出锁文件之后失败时才删掉它（写内容、关描述符出错也不能留死锁）；
// openSync 自己失败（例如 EACCES）时锁文件不是我们建的，绝不能删别人的锁。
function acquireLock(dbFile) {
  const lockFile = `${dbFile}.extract.lock`;
  let fd = null;
  let created = false;
  try {
    fd = fs.openSync(lockFile, "wx");
    created = true;
    fs.writeSync(fd, `${process.pid} ${new Date().toISOString()}\n`);
    fs.closeSync(fd);
    fd = null;
  } catch (err) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch { /* unlink below still cleans up */ }
    }
    if (err?.code !== "EEXIST") {
      if (created) {
        try { fs.rmSync(lockFile, { force: true }); } catch { /* best effort */ }
      }
      throw err;
    }
    let ageMs = 0;
    try {
      ageMs = Date.now() - fs.statSync(lockFile).mtimeMs;
    } catch {
      // 锁刚被释放：当作被占用处理，让调用方稍后重试
    }
    if (ageMs > STALE_LOCK_MS) {
      throw new FatalError(
        `发现超过 ${Math.round(STALE_LOCK_MS / 60000)} 分钟的旧锁 ${lockFile}（${Math.round(ageMs / 60000)} 分钟前创建），` +
          "可能是上次运行异常退出。确认没有提炼进程在跑后，手动删除这个文件再重试。",
      );
    }
    throw new FatalError(`另一个提炼进程正在运行（锁文件 ${lockFile}），本次退出。`);
  }
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    try {
      fs.rmSync(lockFile, { force: true });
    } catch {
      // 尽力而为
    }
  };
  return release;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }

  // 先校验 LLM 配置：缺失就在碰数据库之前退出。
  const llm = {
    baseUrl: process.env.LLM_BASE_URL ?? "",
    apiKey: process.env.LLM_API_KEY ?? "",
    model: process.env.LLM_MODEL ?? "",
  };
  const missing = [
    !llm.baseUrl && "LLM_BASE_URL",
    !llm.apiKey && "LLM_API_KEY",
    !llm.model && "LLM_MODEL",
  ].filter(Boolean);
  if (missing.length) {
    throw new FatalError(`缺少环境变量 ${missing.join("、")}，未执行任何操作。\n\n${USAGE}`);
  }

  const { bots } = JSON.parse(fs.readFileSync(path.join(root, "bots", "index.json"), "utf8"));
  const targets = opts.slug ? bots.filter((b) => b.slug === opts.slug) : bots;
  if (opts.slug && targets.length === 0) throw new FatalError(`bots/index.json 里没有 slug=${opts.slug}`);

  const dbFile = process.env.BOTSTAFFS_DB || path.join(root, "site", "data", "botstaffs.db");
  if (!fs.existsSync(dbFile)) throw new FatalError(`数据库不存在: ${dbFile}（不会自动创建）`);
  // dry-run 只读，不加锁（也不往库目录写文件）；真正写库的运行互斥。
  const release = opts.dryRun ? () => {} : acquireLock(dbFile);
  const onSignal = () => {
    release();
    process.exit(130);
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  let db;
  try {
    db = new DatabaseSync(dbFile, { readOnly: opts.dryRun });
    db.exec("PRAGMA busy_timeout = 5000");
    if (!opts.dryRun) db.exec(PROPOSALS_DDL);
  } catch (err) {
    release();
    throw err;
  }
  let called = false;
  let failures = 0;
  try {
    const dayEnded = isDayEnded(opts.day);
    const { start, end } = dayWindow(opts.day);
    console.log(
      `[提炼] ${opts.day} · ${targets.length} 个 Bot · 模型 ${llm.model}${opts.dryRun ? " · dry-run" : ""}${opts.force ? " · force" : ""}`,
    );
    const hasComments = Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'comments'").get());
    if (opts.dryRun && !hasComments) {
      console.log("[提炼] 这个库还没有 comments 表（站点尚未运行过），没有可提炼的留言");
      return 0;
    }
    const hasProposals = Boolean(
      db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'proposals'").get(),
    );
    const insert = opts.dryRun
      ? null
      : db.prepare(
          "INSERT OR IGNORE INTO proposals (slug, day, title, rationale, evidence, category, status, model, created_at) VALUES (?, ?, ?, ?, ?, ?, 'proposed', ?, ?)",
        );
    for (const bot of targets) {
      try {
        const total = db
          .prepare("SELECT COUNT(*) AS n FROM comments WHERE slug = ? AND created_at >= ? AND created_at < ?")
          .get(bot.slug, start, end).n;
        const existing = hasProposals
          ? db
              .prepare(dayEnded
                ? "SELECT COUNT(*) AS n FROM proposals WHERE slug = ? AND day = ? AND created_at >= ?"
                : "SELECT COUNT(*) AS n FROM proposals WHERE slug = ? AND day = ?")
              .get(...(dayEnded ? [bot.slug, opts.day, end] : [bot.slug, opts.day])).n
          : 0;
        const decision = shouldRun({
          commentCount: total,
          minComments: opts.minComments,
          existingProposals: existing,
          force: opts.force,
          dayEnded,
        });
        if (!decision.run) {
          console.log(
            decision.reason === "few-comments"
              ? `${bot.slug}  留言 ${total}  跳过（少于 ${opts.minComments} 条）`
              : `${bot.slug}  留言 ${total}  提案 ${existing}  已有提案，跳过（--force 可重跑）`,
          );
          continue;
        }
        const comments = db
          .prepare(
            "SELECT * FROM (SELECT id, user_login, body FROM comments WHERE slug = ? AND created_at >= ? AND created_at < ? ORDER BY id DESC LIMIT ?) ORDER BY id ASC",
          )
          .all(bot.slug, start, end, MAX_PROMPT_COMMENTS);

        if (total > MAX_PROMPT_COMMENTS) console.log(`${bot.slug}  留言超过 ${MAX_PROMPT_COMMENTS} 条（取最新 ${MAX_PROMPT_COMMENTS} 条）`);
        if (called) await sleep(PAUSE_MS);
        called = true;
        const messages = buildMessages({ botName: bot.name, slug: bot.slug, day: opts.day, comments, limit: opts.limit });
        const text = await callLlm(llm, messages);
        const proposals = parseProposals(text, {
          limit: opts.limit,
          validIds: new Set(comments.map((c) => c.id)),
        });

        let inserted = 0;
        let skipped = 0;
        for (const p of proposals) {
          if (opts.dryRun) {
            console.log(`  [dry-run] ${p.category} | ${p.title} | ${p.rationale} | 证据 ${JSON.stringify(p.evidence)}`);
            continue;
          }
          const r = insert.run(bot.slug, opts.day, p.title, p.rationale, JSON.stringify(p.evidence), p.category, llm.model, Date.now());
          if (Number(r.changes) > 0) inserted++;
          else skipped++;
        }
        console.log(
          opts.dryRun
            ? `${bot.slug}  留言 ${total}  提案 ${proposals.length}（dry-run，未写入）`
            : `${bot.slug}  留言 ${total}  新增 ${inserted}  已存在跳过 ${skipped}`,
        );
        if (!opts.dryRun && inserted > 0) await notifyProposals(bot.slug);
      } catch (err) {
        failures++;
        console.log(`${bot.slug}  出错: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } finally {
    db.close();
    release();
  }
  console.log(`[提炼] 完成${failures ? `，${failures} 个 Bot 出错（见上）` : ""}`);
  // 所有 Bot 都处理完之后，只要有出错的就以 1 退出，方便 cron / 监控发现。
  return failures > 0 ? 1 : 0;
}

// 被 `node scripts/extract-proposals.mjs` 直接运行时才执行主流程；
// 测试会 import 本模块单独验证加锁/释放逻辑（那种失败在子进程里很难复现），不该顺带跑一遍提炼。
export { acquireLock };

const invokedDirectly =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      console.error(`错误: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    },
  );
}
