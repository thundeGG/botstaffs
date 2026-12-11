#!/usr/bin/env node
// 描述中英双版回填：zh 缺失/与 en 相同/为空时，从 description-zh.json 自动补译。
//   node scripts/backfill-descriptions.mjs          # 回填 bots/*/bot.json 并报告缺口
// 已发布 Bot 回填后需升版本重发布（build-bundle + publish-submission）同步索引与包。
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

export function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export function needsZh(desc) {
  return !desc || !desc.zh || !desc.zh.trim() || desc.zh === desc.en;
}

export function backfillManifest(manifest, dict) {
  const changed = [];
  if (manifest.description) {
    for (const k of ["zh", "en"]) {
      const clean = decodeEntities(manifest.description[k] ?? "");
      if (clean !== manifest.description[k]) {
        manifest.description[k] = clean;
        changed.push(`entities:${k}`);
      }
    }
    if (needsZh(manifest.description)) {
      const zh = dict[manifest.slug];
      if (zh) {
        manifest.description.zh = zh;
        changed.push("zh");
      } else {
        changed.push("MISSING-ZH");
      }
    }
  }
  return changed;
}

const isMain = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]));
if (isMain) {
  const dict = JSON.parse(fs.readFileSync(path.join(root, "scripts", "description-zh.json"), "utf8"));
  const botsDir = path.join(root, "bots");
  const gaps = [];
  for (const slug of fs.readdirSync(botsDir)) {
    const file = path.join(botsDir, slug, "bot.json");
    if (!fs.existsSync(file)) continue;
    const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
    const changed = backfillManifest(manifest, dict);
    if (changed.includes("MISSING-ZH")) gaps.push(slug);
    if (changed.length && !changed.includes("MISSING-ZH")) {
      fs.writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
      console.log(`✅ ${slug}: ${changed.join(",")}`);
    } else if (changed.length) {
      console.log(`⚠️ ${slug}: 字典无译稿，待人工补充`);
    }
  }
  console.log(gaps.length ? `缺口：${gaps.join(", ")}` : "全部 Bot 描述已中英双版");
}