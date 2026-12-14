import fs from "node:fs";
import path from "node:path";

// Server-only: persona text for the detail page. Seed bots keep SKILL.md in
// the repo at bots/<slug>/; uploaded bots live in release ZIPs (fallback: null).
export function loadPersona(slug: string, botName?: string): string | null {
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug)) return null;
  const file = path.join(process.cwd(), "..", "bots", slug, "SKILL.md");
  if (!fs.existsSync(file)) return null;
  const raw = fs.readFileSync(file, "utf8");
  const body = raw.replace(/^---\n[\s\S]*?\n---\n/, "").trim();
  // The bot name is already the page heading; generated SKILL.md files repeat it
  // as leading H1s. Only those exact headings are dropped, so an uploaded pack's
  // own "# 快速开始" section survives.
  if (!botName) return body;
  const escaped = botName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return body.replace(new RegExp(`^(?:#\\s+${escaped}\\s*(?:\\n+|$))+`, "i"), "").trim();
}

export type SkillItem = { name: string; description: string };
export type RoutineItem = {
  name: string;
  active: boolean;
  schedule: { kind?: string; weekday?: number; time?: string } | null;
  instruction: string;
};
export type McpItem = { name: string; command?: string };

function readJson<T>(slug: string, file: string): T | null {
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug)) return null;
  const p = path.join(process.cwd(), "..", "bots", slug, file);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as T;
  } catch {
    return null;
  }
}

export function loadSkills(slug: string): SkillItem[] | null {
  const items = readJson<SkillItem[]>(slug, "skills.json");
  return items && items.length > 0 ? items : null;
}

export function loadRoutines(slug: string): RoutineItem[] | null {
  const items = readJson<RoutineItem[]>(slug, "routines.json");
  return items && items.length > 0 ? items : null;
}

export function loadMcp(slug: string): McpItem[] | null {
  const manifest = readJson<{ mcpServers?: McpItem[] }>(slug, "bot.json");
  const items = manifest?.mcpServers;
  return items && items.length > 0 ? items : null;
}

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export function scheduleText(s: RoutineItem["schedule"]): string {
  if (!s) return "";
  const day = s.weekday != null ? WEEKDAYS[s.weekday] ?? "" : "";
  return [s.kind === "weekly" ? `每周${day}` : s.kind ?? "", s.time ?? ""]
    .filter(Boolean)
    .join(" ");
}