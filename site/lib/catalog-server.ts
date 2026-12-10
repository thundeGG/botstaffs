import fs from "node:fs";
import path from "node:path";
import type { Bot } from "./catalog";

// Server-only: reads the committed catalog at repo root. Never import from
// client components (node:fs cannot enter the client bundle).
export function loadCatalog(): Bot[] {
  const file = path.join(process.cwd(), "..", "bots", "index.json");
  const { bots } = JSON.parse(fs.readFileSync(file, "utf8")) as { bots: Bot[] };
  return bots;
}