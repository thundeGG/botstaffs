import fs from "node:fs";
import path from "node:path";

// Server-only: persona text for the detail page. Seed bots keep SKILL.md in
// the repo at bots/<slug>/; uploaded bots live in release ZIPs (fallback: null).
export function loadPersona(slug: string): string | null {
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug)) return null;
  const file = path.join(process.cwd(), "..", "bots", slug, "SKILL.md");
  if (!fs.existsSync(file)) return null;
  const raw = fs.readFileSync(file, "utf8");
  return raw.replace(/^---\n[\s\S]*?\n---\n/, "").trim();
}