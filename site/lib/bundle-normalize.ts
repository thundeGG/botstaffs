import fs from "node:fs";
import path from "node:path";

export type NormalizeReport = {
  wrapper: string | null;
  stripped: string[];
  generated: string[];
};

const JUNK = /(^|\/)(__MACOSX|\.DS_Store)(\/|$)|(^|\/)\._|\.bak-/;
const PRIVATE = /(^|\/)(memory|notes|legacy-dsh)(\/|$)|(^|\/)(MEMORY|SYNC|LOCAL-INDEX)\.md$|(^|\/)skills-lock\.json$/;
const PRIVATE_MANIFEST_KEYS = [
  "canonicalBotId", "harnessIds", "openbotWorkspace", "sharedBotRoot",
  "memoryPath", "model", "reasoningEffort", "section", "source",
];
const HOSTS = ["openbot", "dsh", "orca", "generic"];
const ZH_DICT: Record<string, string> = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "..", "scripts", "description-zh.json"), "utf8"),
);

const slugify = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "bot";

function walk(dir: string, rel: string, visit: (rel: string, full: string, isDir: boolean) => void) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${ent.name}` : ent.name;
    const full = path.join(dir, ent.name);
    visit(r, full, ent.isDirectory());
    if (ent.isDirectory()) walk(full, r, visit);
  }
}

function removeMatching(dir: string, re: RegExp, stripped: string[]) {
  const doomed: string[] = [];
  walk(dir, "", (rel, full) => {
    if (re.test(rel)) doomed.push(full);
  });
  for (const p of doomed.sort((a, b) => b.length - a.length)) {
    fs.rmSync(p, { recursive: true, force: true });
    stripped.push(path.relative(dir, p));
  }
}

// Accept raw bot sync snapshots: unwrap single top dir, drop junk/private
// files, adapt the snapshot manifest to the public schema, derive persona.
export function normalizeBundle(dir: string): NormalizeReport {
  const report: NormalizeReport = { wrapper: null, stripped: [], generated: [] };
  removeMatching(dir, JUNK, report.stripped);

  if (!fs.existsSync(path.join(dir, "bot.json"))) {
    const candidates = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, "bot.json")));
    if (candidates.length === 1) {
      const wrap = path.join(dir, candidates[0].name);
      report.wrapper = candidates[0].name;
      for (const ent of fs.readdirSync(wrap)) {
        fs.renameSync(path.join(wrap, ent), path.join(dir, ent));
      }
      fs.rmdirSync(wrap);
    }
  }

  removeMatching(dir, PRIVATE, report.stripped);

  const manifestFile = path.join(dir, "bot.json");
  if (!fs.existsSync(manifestFile)) return report;
  const m = JSON.parse(fs.readFileSync(manifestFile, "utf8")) as Record<string, unknown>;
  for (const k of PRIVATE_MANIFEST_KEYS) delete m[k];
  m.schemaVersion = 1;
  if (typeof m.name !== "string" || !m.name) m.name = "Unnamed Bot";
  if (typeof m.slug !== "string" || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(m.slug)) m.slug = slugify(m.name as string);
  if (typeof m.version !== "string" || !/^\d+\.\d+\.\d+$/.test(m.version)) m.version = "0.1.0";
  if (typeof m.title !== "string") m.title = m.name;
  const d = m.description;
  if (typeof d === "string") m.description = { zh: ZH_DICT[m.slug as string] ?? d, en: d };
  else if (d && typeof d === "object") {
    const obj = d as { zh?: string; en?: string };
    m.description = { zh: obj.zh || obj.en || "", en: obj.en || obj.zh || "" };
  } else m.description = { zh: "", en: "" };
  if (typeof m.category !== "string") m.category = "assistant";
  if (!Array.isArray(m.tags)) m.tags = [];
  if (!Array.isArray(m.hosts) || m.hosts.length === 0 || (m.hosts as string[]).some((h) => !HOSTS.includes(h))) {
    m.hosts = HOSTS;
  }
  m.persona = "SKILL.md";
  fs.writeFileSync(manifestFile, `${JSON.stringify(m, null, 2)}\n`);

  const personaFile = path.join(dir, "SKILL.md");
  if (!fs.existsSync(personaFile)) {
    const identity = path.join(dir, "identity.md");
    const desc = m.description as { en: string };
    const raw = fs.existsSync(identity) ? fs.readFileSync(identity, "utf8") : desc.en;
    // identity snapshots carry workspace metadata lines with local paths
    const body = raw
      .split("\n")
      .filter((l) => !/\/Users\/[a-z]|\/Volumes\//.test(l))
      .join("\n");
    const fmDesc = String(m.title).slice(0, 120);
    fs.writeFileSync(
      personaFile,
      `---\nname: ${m.slug}\ndescription: ${JSON.stringify(fmDesc)}\n---\n\n# ${m.name}\n\n${body}\n`,
    );
    report.generated.push("SKILL.md");
    if (fs.existsSync(identity)) {
      fs.rmSync(identity);
      report.stripped.push("identity.md");
    }
  }
  return report;
}