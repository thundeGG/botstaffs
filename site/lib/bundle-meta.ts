import fs from "node:fs";
import path from "node:path";

export type SkillItem = { name: string; description: string };
export type RoutineItem = {
  name: string;
  active: boolean;
  schedule: unknown;
  instruction: string;
};

export function frontmatter(text: string): { name?: string; description?: string } {
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return {};
  const get = (key: string) => {
    const mm = m[1].match(new RegExp(`^${key}:\\s*(.*)$`, "m"));
    if (!mm) return undefined;
    return mm[1].trim().replace(/^["']|["']$/g, "");
  };
  return { name: get("name"), description: get("description") };
}

export function extractSkills(dir: string): SkillItem[] {
  const skills: SkillItem[] = [];
  const root = path.join(dir, "skills");
  if (fs.existsSync(root)) {
    for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const file = path.join(root, ent.name, "SKILL.md");
      if (!fs.existsSync(file)) continue;
      const fm = frontmatter(fs.readFileSync(file, "utf8"));
      skills.push({ name: fm.name ?? ent.name, description: fm.description ?? "" });
    }
  }
  skills.sort((a, b) => a.name.localeCompare(b.name));
  return skills;
}

export function extractRoutines(dir: string): RoutineItem[] {
  const routines: RoutineItem[] = [];
  const root = path.join(dir, "routines");
  if (fs.existsSync(root)) {
    for (const ent of fs.readdirSync(root)) {
      if (!ent.endsWith(".json")) continue;
      try {
        const r = JSON.parse(fs.readFileSync(path.join(root, ent), "utf8"));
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

// Detail-page resume metadata lives in bots/<slug>/; both the seed build and
// the upload pipeline emit it so uploaded bots show their skill lists too.
export function writeBundleMeta(extractDir: string, botDir: string): { skillCount: number; routineCount: number } {
  const skills = extractSkills(extractDir);
  const routines = extractRoutines(extractDir);
  fs.mkdirSync(botDir, { recursive: true });
  fs.writeFileSync(path.join(botDir, "skills.json"), `${JSON.stringify(skills, null, 2)}\n`);
  fs.writeFileSync(path.join(botDir, "routines.json"), `${JSON.stringify(routines, null, 2)}\n`);
  return { skillCount: skills.length, routineCount: routines.length };
}