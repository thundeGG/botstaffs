import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  checkZipEntryNames,
  installResumeMeta,
  writeResumeMeta,
} from "../scripts/publish-submission.mjs";
// 测试进程直接加载 .ts 只是为了对拍；生产脚本本身不依赖 .ts 加载。
import { writeBundleMeta } from "../site/lib/bundle-meta.ts";
import { checkEntryNames } from "../site/lib/bundle-validate.ts";

function bundleZip(slug) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "botstaffs-meta-"));
  fs.writeFileSync(path.join(dir, "bot.json"), JSON.stringify({
    slug, name: "Pony", version: "1.0.0",
    description: { zh: "测", en: "t" }, category: "fun", tags: ["x"],
    author: { github: "fan" }, hosts: ["orca"],
  }));
  fs.writeFileSync(path.join(dir, "SKILL.md"), "# Pony\n\n人设。\n");
  fs.mkdirSync(path.join(dir, "skills", "foo"), { recursive: true });
  fs.writeFileSync(path.join(dir, "skills", "foo", "SKILL.md"),
    "---\nname: foo\ndescription: a foo skill\n---\n");
  const zip = path.join(dir, `${slug}-1.0.0.zip`);
  execFileSync("zip", ["-qr", zip, "."], { cwd: dir });
  return { dir, zip };
}

test("installResumeMeta writes bot.json/SKILL.md/skills.json/routines.json and cleans tmp", () => {
  const { dir, zip } = bundleZip("pony");
  const botDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "botstaffs-out-")), "bots", "pony");
  const tmpBefore = fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith("botstaff-publish-"));

  const meta = installResumeMeta(zip, botDir);

  assert.deepEqual(meta, { skillCount: 1, routineCount: 0 });
  const manifest = JSON.parse(fs.readFileSync(path.join(botDir, "bot.json"), "utf8"));
  assert.equal(manifest.slug, "pony");
  assert.match(fs.readFileSync(path.join(botDir, "SKILL.md"), "utf8"), /人设/);
  const skills = JSON.parse(fs.readFileSync(path.join(botDir, "skills.json"), "utf8"));
  assert.deepEqual(skills.map((s) => s.name), ["foo"]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(botDir, "routines.json"), "utf8")), []);

  // 临时解压目录被清理。
  const tmpAfter = fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith("botstaff-publish-"));
  assert.deepEqual(tmpAfter, tmpBefore);

  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(path.join(botDir, "..", ".."), { recursive: true, force: true });
});

test("installResumeMeta rejects zip-slip entries", () => {
  const { dir } = bundleZip("pony");
  const evil = fs.mkdtempSync(path.join(os.tmpdir(), "botstaffs-evil-"));
  const badZip = path.join(evil, "bad.zip");
  execFileSync("python3", [
    "-c",
    "import sys,zipfile;zipfile.ZipFile(sys.argv[1],'w').writestr('../evil.txt','x')",
    badZip,
  ]);
  const botDir = path.join(evil, "out");
  assert.throws(() => installResumeMeta(badZip, botDir), /unsafe zip entry/);
  assert.equal(fs.existsSync(path.join(botDir, "bot.json")), false);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(evil, { recursive: true, force: true });
});

// ---- 与 site/lib 的 TS 实现对拍：服务器脚本是纯 JS 副本，两边输出必须逐字节一致 ----

function parityFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "botstaffs-parity-"));
  const w = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  // 两个 skill：一个带完整 frontmatter（含引号），一个没有 description；
  // 再来一个没有 frontmatter 的，name 应退回目录名。
  w("skills/zeta/SKILL.md", '---\nname: "Zeta Skill"\ndescription: \'does zeta things\'\n---\nbody\n');
  w("skills/alpha/SKILL.md", "---\nname: alpha\n---\nbody\n");
  w("skills/plain/SKILL.md", "no frontmatter here\n");
  w("skills/no-skill-md/README.md", "ignored");
  // 两个 routine，一个坏 JSON；再带一个缺省字段的。
  w("routines/morning.json", JSON.stringify({
    name: "Morning", active: 1, schedule: { cron: "0 8 * * *" }, instruction: "say hi",
  }));
  w("routines/broken.json", "{ not json");
  w("routines/bare.json", "{}");
  w("routines/notes.txt", "ignored");
  return dir;
}

test("writeResumeMeta matches site/lib writeBundleMeta byte for byte", () => {
  const src = parityFixture();
  const outJs = fs.mkdtempSync(path.join(os.tmpdir(), "botstaffs-parity-js-"));
  const outTs = fs.mkdtempSync(path.join(os.tmpdir(), "botstaffs-parity-ts-"));
  try {
    const js = writeResumeMeta(src, outJs);
    const ts = writeBundleMeta(src, outTs);
    assert.deepEqual(js, ts);
    assert.deepEqual(js, { skillCount: 3, routineCount: 2 });
    for (const f of ["skills.json", "routines.json"]) {
      assert.equal(
        fs.readFileSync(path.join(outJs, f)).compare(fs.readFileSync(path.join(outTs, f))),
        0,
        `${f} differs between publish script and site/lib`,
      );
    }
    // 排序与回退规则：按 name localeCompare，无 frontmatter 用目录名。
    const skills = JSON.parse(fs.readFileSync(path.join(outJs, "skills.json"), "utf8"));
    assert.deepEqual(skills.map((s) => s.name), ["alpha", "plain", "Zeta Skill"]);
    assert.equal(skills.find((s) => s.name === "alpha").description, "");
  } finally {
    for (const d of [src, outJs, outTs]) fs.rmSync(d, { recursive: true, force: true });
  }
});

test("writeResumeMeta on a bundle with no skills/routines matches too", () => {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), "botstaffs-parity-empty-"));
  const outJs = path.join(src, "out-js");
  const outTs = path.join(src, "out-ts");
  try {
    assert.deepEqual(writeResumeMeta(src, outJs), writeBundleMeta(src, outTs));
    for (const f of ["skills.json", "routines.json"]) {
      assert.equal(fs.readFileSync(path.join(outJs, f), "utf8"), fs.readFileSync(path.join(outTs, f), "utf8"));
    }
  } finally {
    fs.rmSync(src, { recursive: true, force: true });
  }
});

test("checkZipEntryNames agrees with checkEntryNames", () => {
  const cases = [
    ["bot.json", "SKILL.md", "skills/foo/SKILL.md"],
    ["bot.json", "../evil"],
    ["/abs/path"],
    ["a/../b"],
    ["a/b/.."],
    ["..hidden", "a..b/c"],
    [],
  ];
  for (const names of cases) {
    assert.equal(checkZipEntryNames(names), checkEntryNames(names), JSON.stringify(names));
  }
  assert.equal(checkZipEntryNames(["../evil"]), "unsafe zip entry: ../evil");
  assert.equal(checkZipEntryNames(["/abs"]), "unsafe zip entry: /abs");
  assert.equal(checkZipEntryNames(["ok/file"]), null);
});

test("publish-submission.mjs has no .ts imports (server Node may be < 22.18)", () => {
  const src = fs.readFileSync(new URL("../scripts/publish-submission.mjs", import.meta.url), "utf8");
  const imports = src.match(/^\s*import\s[^;]*;?$/gm) ?? [];
  assert.ok(imports.length > 0);
  for (const line of imports) assert.doesNotMatch(line, /\.tsx?["']/, line);
});
