#!/usr/bin/env node
// 导入 Grok 官方 Bot 到 BotStaff（pending 审核队列，/admin 或 CLI 发布）。
//   node scripts/import-grok.mjs                 # 导入精选目录（完整 persona 整理稿）
//   node scripts/import-grok.mjs --crawl [--limit 8] [--allow-summary] [--author SpaceX]
//                                                # 爬 botshelf 官方列表；目录优先，其余需 --allow-summary 出摘要版
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { decodeEntities } from "./backfill-descriptions.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SHELF_URL = "https://botshelf.dev/official/";
const ZH_DICT = JSON.parse(fs.readFileSync(path.join(root, "scripts", "description-zh.json"), "utf8"));

const decode = decodeEntities;

export function parseShelf(html) {
  const bots = [];
  for (const item of html.split('<li class="shelf-item">').slice(1)) {
    const name = item.match(/<h2><a href="\/templates\/[^"]+">([^<]+)<\/a><\/h2>/)?.[1];
    if (!name) continue;
    bots.push({
      name: decode(name),
      author: decode(item.match(/shelf-by">by <a[^>]*>([^<]+)<\/a>/)?.[1] ?? "unknown"),
      descriptionEn: decode(item.match(/<p class="shelf-desc">([^<]*)<\/p>/)?.[1] ?? ""),
      shareUrl: item.match(/href="(https:\/\/x\.ai\/bot\/[^"]+)"/)?.[1] ?? "",
      official: item.includes("official-chip"),
    });
  }
  return bots;
}

export const slugify = (name) =>
  `grok-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`;

export function summaryEntry(b) {
  return {
    slug: slugify(b.name),
    name: b.name,
    author: `${b.author} (xAI 官方)`,
    category: "assistant",
    source: SHELF_URL,
    shareUrl: b.shareUrl,
    personaKind: "official-summary (auto)",
    descriptionEn: b.descriptionEn,
    descriptionZh: ZH_DICT[slugify(b.name)] ?? b.descriptionEn,
    persona: `You are ${b.name}, ported from the official Grok Bot template (summary edition).\n\nJob: ${b.descriptionEn}\n\nRules:\n- Draft only; never send, publish, purchase, book, submit, delete or modify external data without explicit approval.\n- Start read-only; state missing information or connections instead of guessing.\n- This is a summary persona; the full official instructions live at the source link below.`,
  };
}

export function bundleFiles(e) {
  const manifest = {
    schemaVersion: 1,
    slug: e.slug,
    name: e.name,
    version: "0.1.0",
    title: e.descriptionEn.slice(0, 80),
    description: { zh: e.descriptionZh, en: e.descriptionEn },
    category: e.category,
    tags: ["grok-official", e.category],
    author: { github: "xAI-official" },
    hosts: ["openbot", "dsh", "orca", "generic"],
    persona: "SKILL.md",
    skillsDir: "skills",
    routinesDir: "routines",
    card: null,
    source: e.source,
    shareUrl: e.shareUrl,
    personaKind: e.personaKind,
  };
  const persona = `---
name: ${e.slug}
description: ${JSON.stringify(e.descriptionEn)}
---

# ${e.name}

> 移植自 Grok 官方 Bot（${e.author}）。persona 类型：${e.personaKind}。
> 公开资料整理，非 x.ai 完整指令原文；完整配置见源页：${e.source}
> 原分享页：${e.shareUrl}
> 连接器（邮件/日历/Slides 等）需你在宿主应用自行配置；本包只含人格与规则。

${e.persona}
`;
  return { manifest, persona };
}

export function planImport(entries, takenSlugs) {
  const seen = new Set(takenSlugs);
  const out = [];
  for (const e of entries) {
    if (seen.has(e.slug)) continue;
    seen.add(e.slug);
    out.push(e);
  }
  return out;
}

/**
 * 从爬到的列表里挑要导入的条目：先按作者过滤（"SpaceX" 即 xAI 官方号），
 * 再截 limit 条；精选目录里有同名条目就用整理稿，否则 --allow-summary 才出摘要版。
 * 返回 { entries, pool, missing }：pool 是过滤后的全部官方 Bot，missing 是目录未收录的名称。
 */
export function selectFromShelf({ bots, catalog = [], limit = 8, allowSummary = false, author = "" } = {}) {
  const pool = author ? bots.filter((b) => b.author === author) : bots;
  const byName = new Map(catalog.map((e) => [e.name, e]));
  const entries = pool
    .slice(0, limit)
    .map((b) => byName.get(b.name) ?? (allowSummary ? summaryEntry(b) : null))
    .filter(Boolean);
  const missing = pool.filter((b) => !byName.has(b.name)).map((b) => b.name);
  return { entries, pool, missing };
}

function takenSlugs() {
  const slugs = new Set();
  const indexFile = path.join(root, "bots", "index.json");
  if (fs.existsSync(indexFile)) {
    for (const b of JSON.parse(fs.readFileSync(indexFile, "utf8")).bots) slugs.add(b.slug);
  }
  const dbFile = path.join(root, "site", "data", "botstaffs.db");
  if (fs.existsSync(dbFile)) {
    const db = new DatabaseSync(dbFile);
    for (const r of db.prepare("SELECT slug FROM submissions").all()) slugs.add(r.slug);
    db.close();
  }
  return slugs;
}

function importEntry(e) {
  const botDir = path.join(root, "bots", e.slug);
  const { manifest, persona } = bundleFiles(e);
  fs.mkdirSync(botDir, { recursive: true });
  fs.writeFileSync(path.join(botDir, "bot.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(path.join(botDir, "SKILL.md"), persona);
  fs.writeFileSync(
    path.join(botDir, "bundle.config.json"),
    `${JSON.stringify({ source: botDir, copyDirs: [], excludeSkills: [], excludePatterns: [".DS_Store"] }, null, 2)}\n`,
  );
  const stage = fs.mkdtempSync(path.join(root, "dist", ".import-"));
  try {
    for (const f of ["bot.json", "SKILL.md"]) {
      fs.copyFileSync(path.join(botDir, f), path.join(stage, f));
    }
    const epoch = new Date("2020-01-01T00:00:00Z");
    for (const f of fs.readdirSync(stage)) fs.utimesSync(path.join(stage, f), epoch, epoch);
    fs.utimesSync(stage, epoch, epoch);
    const file = `${e.slug}-0.1.0.zip`;
    const zip = path.join(root, "dist", file);
    fs.rmSync(zip, { force: true });
    execFileSync("zip", ["-qrX", zip, "."], { cwd: stage });
    const sha256 = createHash("sha256").update(fs.readFileSync(zip)).digest("hex");
    const uploads = path.join(root, "site", "data", "uploads");
    fs.mkdirSync(uploads, { recursive: true });
    fs.copyFileSync(zip, path.join(uploads, file));
    const db = new DatabaseSync(path.join(root, "site", "data", "botstaffs.db"));
    db.prepare(
      "INSERT INTO submissions (slug, version, author_login, sha256, file, status, ts) VALUES (?, '0.1.0', 'xAI-official', ?, ?, 'pending', ?)",
    ).run(e.slug, sha256, path.join(uploads, file), Date.now());
    db.close();
    return { slug: e.slug, sha256 };
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

const isMain = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]));
if (isMain) {
  const argv = process.argv.slice(2);
  const has = (f) => argv.includes(f);
  const limit = Number(argv[argv.indexOf("--limit") + 1] ?? 8) || 8;
  const catalog = JSON.parse(fs.readFileSync(path.join(root, "scripts", "grok-official.json"), "utf8"));
  let entries = catalog;
  const author = has("--author") ? argv[argv.indexOf("--author") + 1] : "";
  if (has("--crawl")) {
    const html = execFileSync("curl", ["-fsSL", "--max-time", "30", SHELF_URL], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const discovered = parseShelf(html).filter((b) => b.official);
    const picked = selectFromShelf({
      bots: discovered,
      catalog,
      limit,
      allowSummary: has("--allow-summary"),
      author,
    });
    entries = picked.entries;
    console.log(
      `爬取到 ${discovered.length} 个官方 Bot（botshelf.dev/official）` +
        (author ? `，其中作者 ${author} 的 ${picked.pool.length} 个` : ""),
    );
    console.log(`本次取 ${entries.length} 个（--limit ${limit}${has("--allow-summary") ? "，允许摘要版" : "，仅精选目录"}）`);
    if (picked.missing.length)
      console.log(
        `目录未收录（可补充精选 persona）：${picked.missing.slice(0, 20).join(", ")}${picked.missing.length > 20 ? " …" : ""}`,
      );
  }
  const todo = planImport(entries, takenSlugs());
  if (todo.length === 0) {
    console.log("没有新 Bot 可导入（均已上架或待审）");
  }
  for (const e of todo) {
    const r = importEntry(e);
    console.log(`✅ ${r.slug} 已入待审队列 sha256=${r.sha256.slice(0, 12)}…`);
  }
  console.log("发布：/admin 审核台一键上架，或 node scripts/publish-submission.mjs <slug> 0.1.0");
}