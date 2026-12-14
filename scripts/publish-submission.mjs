#!/usr/bin/env node
// 审核发布：把 pending 上传包发布为 GitHub Release 并更新市场索引。
// 在服务器上运行（需 gh 已登录 + git push 权限）：
//   node scripts/publish-submission.mjs --list
//   node scripts/publish-submission.mjs <slug> <version>
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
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

// 下面三段是 site/lib/bundle-validate.ts（checkEntryNames）与
// site/lib/bundle-meta.ts（frontmatter / extractSkills / extractRoutines /
// writeBundleMeta）的纯 JS 等价实现。管理端用 Next 进程的 process.execPath 跑本脚本，
// 服务器 Node 只保证 ≥22.5，直接 import .ts 要 ≥22.18，所以这里不能引用 .ts。
// tests/publish-submission.test.mjs 会拿同一份 fixture 对拍两边的输出，改一边必须改另一边。

// 拒绝绝对路径与含 ".." 段的 zip 条目；返回错误信息或 null。
export function checkZipEntryNames(names) {
  for (const n of names) {
    if (n.startsWith("/") || n.split("/").includes("..")) return `unsafe zip entry: ${n}`;
  }
  return null;
}

function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return {};
  const get = (key) => {
    const mm = m[1].match(new RegExp(`^${key}:\\s*(.*)$`, "m"));
    if (!mm) return undefined;
    return mm[1].trim().replace(/^["']|["']$/g, "");
  };
  return { name: get("name"), description: get("description") };
}

function extractSkills(dir) {
  const skills = [];
  const skillsRoot = path.join(dir, "skills");
  if (fs.existsSync(skillsRoot)) {
    for (const ent of fs.readdirSync(skillsRoot, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const file = path.join(skillsRoot, ent.name, "SKILL.md");
      if (!fs.existsSync(file)) continue;
      const fm = frontmatter(fs.readFileSync(file, "utf8"));
      skills.push({ name: fm.name ?? ent.name, description: fm.description ?? "" });
    }
  }
  skills.sort((x, y) => x.name.localeCompare(y.name));
  return skills;
}

function extractRoutines(dir) {
  const routines = [];
  const routinesRoot = path.join(dir, "routines");
  if (fs.existsSync(routinesRoot)) {
    for (const ent of fs.readdirSync(routinesRoot)) {
      if (!ent.endsWith(".json")) continue;
      try {
        const r = JSON.parse(fs.readFileSync(path.join(routinesRoot, ent), "utf8"));
        routines.push({
          name: r.name ?? ent.replace(/\.json$/, ""),
          active: Boolean(r.active),
          schedule: r.schedule ?? null,
          instruction: r.instruction ?? "",
        });
      } catch {
        // skip malformed routine snapshots
      }
    }
  }
  return routines;
}

export function writeResumeMeta(extractDir, botDir) {
  const skills = extractSkills(extractDir);
  const routines = extractRoutines(extractDir);
  fs.mkdirSync(botDir, { recursive: true });
  fs.writeFileSync(path.join(botDir, "skills.json"), `${JSON.stringify(skills, null, 2)}\n`);
  fs.writeFileSync(path.join(botDir, "routines.json"), `${JSON.stringify(routines, null, 2)}\n`);
  return { skillCount: skills.length, routineCount: routines.length };
}

// 发布时（且仅在 sha256 校验通过后）把详情页用的 resume metadata 写进 bots/<slug>/：
// bot.json、SKILL.md 以及 skills.json / routines.json。上传接口不再碰 bots/，
// 这里是唯一改线上人设文件的地方，被拒/未发布的提交永远走不到。
export function installResumeMeta(zipPath, botDir) {
  const entries = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf8" })
    .trim()
    .split("\n");
  const unsafe = checkZipEntryNames(entries);
  if (unsafe) throw new Error(unsafe);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "botstaff-publish-"));
  try {
    execFileSync("unzip", ["-q", zipPath, "-d", tmpDir]);
    fs.mkdirSync(botDir, { recursive: true });
    fs.copyFileSync(path.join(tmpDir, "bot.json"), path.join(botDir, "bot.json"));
    fs.copyFileSync(path.join(tmpDir, "SKILL.md"), path.join(botDir, "SKILL.md"));
    return writeResumeMeta(tmpDir, botDir);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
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

    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(a)) throw new Error(`非法 slug: ${a}`);
    const tag = `${a}-v${b}`;
    const entry = buildEntry(row.file, tag);
    try {
      execFileSync("gh", ["release", "view", tag, "-R", REPO], { stdio: "ignore" });
      console.log(`Release ${tag} 已存在，跳过创建`);
    } catch {
      execFileSync("gh", ["release", "create", tag, row.file, "-R", REPO,
        "--title", `${entry.name} v${b}`, "--notes", `由 ${row.author_login} 提交，审核通过发布。`], { stdio: "inherit" });
    }

    // sha256 已在上面校验过，这里才把 resume metadata 写进线上 bots/<slug>/。
    const botDir = path.join(root, "bots", a);
    const meta = installResumeMeta(row.file, botDir);
    console.log(`resume metadata 写入 bots/${a}/（skills ${meta.skillCount}，routines ${meta.routineCount}）`);

    const indexFile = path.join(root, "bots", "index.json");
    const { bots } = JSON.parse(fs.readFileSync(indexFile, "utf8"));
    fs.writeFileSync(indexFile, `${JSON.stringify({ bots: mergeIndex(bots, entry) }, null, 2)}\n`);
    execFileSync("git", ["add", "bots/index.json"], { cwd: root });
    execFileSync("git", ["add", `bots/${a}`], { cwd: root });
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