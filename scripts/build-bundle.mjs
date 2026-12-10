#!/usr/bin/env node
// Assemble a public BotStaffs bundle from a bot dir + its private source snapshot.
// Repo stores manifest/persona/config only; skill copies are pulled at build time.
// Usage: node scripts/build-bundle.mjs bots/dr-eggbot [outDir]
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export function planFiles(botDir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(botDir, "bot.json"), "utf8"));
  const config = JSON.parse(fs.readFileSync(path.join(botDir, "bundle.config.json"), "utf8"));
  const excluded = (rel) => config.excludePatterns.some((p) => rel.includes(p));
  const files = [
    { rel: "bot.json", src: path.join(botDir, "bot.json") },
    { rel: "SKILL.md", src: path.join(botDir, "SKILL.md") },
  ];
  const walk = (dir, relBase, skipTop) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = `${relBase}/${ent.name}`;
      if (excluded(rel)) continue;
      if (ent.isDirectory()) {
        if (skipTop && config.excludeSkills.includes(ent.name)) continue;
        walk(path.join(dir, ent.name), rel, false);
      } else if (ent.isFile()) {
        files.push({ rel, src: path.join(dir, ent.name) });
      }
    }
  };
  for (const d of config.copyDirs) {
    const src = path.join(config.source, d);
    if (!fs.existsSync(src)) throw new Error(`missing source dir: ${src}`);
    walk(src, d, d === "skills");
  }
  return { manifest, files };
}

export function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return {};
  const get = (key) => {
    const mm = m[1].match(new RegExp(`^${key}:\\s*(.*)$`, "m"));
    if (!mm) return undefined;
    return mm[1].trim().replace(/^["']|["']$/g, "");
  };
  return { name: get("name"), description: get("description") };
}

// Public resume metadata for the detail page: skill names/descriptions and
// routine configs (ids stripped). Written next to the committed manifest.
export function emitResumeMeta(stageDir, botDir) {
  const skills = [];
  const skillsRoot = path.join(stageDir, "skills");
  if (fs.existsSync(skillsRoot)) {
    for (const ent of fs.readdirSync(skillsRoot, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const file = path.join(skillsRoot, ent.name, "SKILL.md");
      if (!fs.existsSync(file)) continue;
      const fm = frontmatter(fs.readFileSync(file, "utf8"));
      skills.push({ name: fm.name ?? ent.name, description: fm.description ?? "" });
    }
  }
  skills.sort((a, b) => a.name.localeCompare(b.name));
  fs.writeFileSync(path.join(botDir, "skills.json"), `${JSON.stringify(skills, null, 2)}\n`);
  const routines = [];
  const routinesRoot = path.join(stageDir, "routines");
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
  fs.writeFileSync(path.join(botDir, "routines.json"), `${JSON.stringify(routines, null, 2)}\n`);
  return { skillCount: skills.length, routineCount: routines.length };
}

export function build(botDir, outDir) {
  const { manifest, files } = planFiles(botDir);
  const name = `${manifest.slug}-${manifest.version}`;
  fs.mkdirSync(outDir, { recursive: true });
  const stage = fs.mkdtempSync(path.join(outDir, ".stage-"));
  try {
    for (const f of files) {
      const dst = path.join(stage, f.rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(f.src, dst);
    }
    // Byte-deterministic zip: fixed mtimes + no extra fields, so rebuilds of
    // unchanged content keep the same sha256 as the published release asset.
    const epoch = new Date("2020-01-01T00:00:00Z");
    const normalize = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) normalize(p);
        fs.utimesSync(p, epoch, epoch);
      }
      fs.utimesSync(dir, epoch, epoch);
    };
    normalize(stage);
    emitResumeMeta(stage, botDir);
    const zipPath = path.resolve(outDir, `${name}.zip`);
    fs.rmSync(zipPath, { force: true });
    execFileSync("zip", ["-qrX", zipPath, "."], { cwd: stage });
    const sha256 = createHash("sha256").update(fs.readFileSync(zipPath)).digest("hex");
    const tag = `${manifest.slug}-v${manifest.version}`;
    const entry = {
      ...manifest, tag, file: `${name}.zip`, sha256, fileCount: files.length,
      url: `https://github.com/thundeGG/botstaffs/releases/download/${tag}/${name}.zip`,
    };
    fs.writeFileSync(path.join(outDir, "index.json"), `${JSON.stringify({ bots: [entry] }, null, 2)}\n`);
    const repoIndex = path.join(botDir, "..", "index.json");
    const prev = fs.existsSync(repoIndex)
      ? JSON.parse(fs.readFileSync(repoIndex, "utf8")).bots
      : [];
    const bots = [...prev.filter((b) => b.slug !== entry.slug), entry];
    fs.writeFileSync(repoIndex, `${JSON.stringify({ bots }, null, 2)}\n`);
    return { zipPath, sha256, fileCount: files.length };
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const [botDir, outDir = "dist"] = process.argv.slice(2);
  if (!botDir) {
    console.error("usage: build-bundle.mjs <botDir> [outDir]");
    process.exit(1);
  }
  const r = build(path.resolve(botDir), path.resolve(outDir));
  console.log(`${r.zipPath}\nsha256=${r.sha256}\nfiles=${r.fileCount}`);
}