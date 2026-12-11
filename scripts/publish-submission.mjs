#!/usr/bin/env node
// 审核发布：把 pending 上传包发布为 GitHub Release 并更新市场索引。
// 在服务器上运行（需 gh 已登录 + git push 权限）：
//   node scripts/publish-submission.mjs --list
//   node scripts/publish-submission.mjs <slug> <version>
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const REPO = "thundeGG/botstaffs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

export function buildEntry(zipPath, tag) {
  const manifest = JSON.parse(
    execFileSync("unzip", ["-p", zipPath, "bot.json"], { encoding: "utf8" }),
  );
  const fileCount = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf8" })
    .trim().split("\n").length;
  const sha256 = createHash("sha256").update(fs.readFileSync(zipPath)).digest("hex");
  const file = `${manifest.slug}-${manifest.version}.zip`;
  return {
    ...manifest, tag, file, sha256, fileCount,
    url: `https://github.com/${REPO}/releases/download/${tag}/${file}`,
  };
}

export function mergeIndex(bots, entry) {
  return [...bots.filter((b) => b.slug !== entry.slug), entry];
}

function openDb() {
  return new DatabaseSync(path.join(root, "site", "data", "botstaffs.db"));
}

const [a, b] = process.argv.slice(2);
const isMain = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]));
if (isMain && a === "--list") {
  const db = openDb();
  const rows = db.prepare("SELECT slug, version, author_login, ts FROM submissions WHERE status = 'pending'").all();
  for (const r of rows) console.log(`${r.slug}@${r.version}  by ${r.author_login}  ${new Date(r.ts).toISOString()}`);
  if (rows.length === 0) console.log("没有待审核提交");
  db.close();
} else if (isMain && a && b) {
  const db = openDb();
  try {
    const row = db.prepare("SELECT * FROM submissions WHERE slug = ? AND version = ? AND status = 'pending'").get(a, b);
    if (!row) throw new Error(`没有 pending 的 ${a}@${b}`);
    if (!fs.existsSync(row.file)) throw new Error(`上传文件丢失: ${row.file}`);
    const sha = createHash("sha256").update(fs.readFileSync(row.file)).digest("hex");
    if (sha !== row.sha256) throw new Error("sha256 与提交记录不符，拒绝发布");

    const tag = `${a}-v${b}`;
    const entry = buildEntry(row.file, tag);
    try {
      execFileSync("gh", ["release", "view", tag, "-R", REPO], { stdio: "ignore" });
      console.log(`Release ${tag} 已存在，跳过创建`);
    } catch {
      execFileSync("gh", ["release", "create", tag, row.file, "-R", REPO,
        "--title", `${entry.name} v${b}`, "--notes", `由 ${row.author_login} 提交，审核通过发布。`], { stdio: "inherit" });
    }

    const indexFile = path.join(root, "bots", "index.json");
    const { bots } = JSON.parse(fs.readFileSync(indexFile, "utf8"));
    fs.writeFileSync(indexFile, `${JSON.stringify({ bots: mergeIndex(bots, entry) }, null, 2)}\n`);
    execFileSync("git", ["add", "bots/index.json"], { cwd: root });
    const metaDir = path.join(root, "bots", a);
    if (fs.existsSync(metaDir)) execFileSync("git", ["add", `bots/${a}`], { cwd: root });
    try {
      execFileSync("git", ["commit", "-m", `Publish ${a} v${b} to marketplace`], { cwd: root });
    } catch {
      // index already carries this version (e.g. a prior failed push was
      // carried by another commit): nothing to commit is fine
      console.log("索引已含该版本，跳过提交");
    }
    // Converge with remote first (API pushes / other sessions leave twins);
    // --autostash protects any unrelated work-in-progress in the checkout.
    // Retry the pull+push pair: a concurrent push between pull and push
    // invalidates the ref lock expectation ("cannot lock ref ... expected").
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

    db.prepare("UPDATE submissions SET status = 'published' WHERE id = ?").run(row.id);
    console.log(`✅ ${a}@${b} 已发布并上架（索引已推送）`);
  } finally {
    db.close();
  }
} else if (isMain) {
  console.error("usage: publish-submission.mjs --list | <slug> <version>");
  process.exit(1);
}