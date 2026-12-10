// BotStaffs CLI core: host adapters, verified download, install, best-effort report.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const DEFAULT_INDEX_URL =
  "https://raw.githubusercontent.com/thundeGG/botstaffs/main/bots/index.json";
export const REPORT_URL = "https://bot.revis.cn/api/install";

export function resolveSkillsDir(host, home = os.homedir()) {
  switch (host) {
    case "dsh":
    case "ds-bot":
      return path.join(home, ".dsh", "skills");
    case "openbot":
    case "orca":
    case "generic":
      return path.join(home, ".agents", "skills");
    default:
      throw new Error(`unknown host: ${host} (use openbot|dsh|orca|generic)`);
  }
}

export async function fetchIndex(url = DEFAULT_INDEX_URL) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`index fetch failed: ${res.status} ${url}`);
  return JSON.parse(await res.text());
}

export async function downloadVerified(url, expectedSha256, destFile) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed: ${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const sha256 = createHash("sha256").update(buf).digest("hex");
  if (sha256 !== expectedSha256) {
    throw new Error(`sha256 mismatch: expected ${expectedSha256}, got ${sha256}`);
  }
  fs.writeFileSync(destFile, buf);
  return sha256;
}

export function installZip(zipFile, skillsDir, slug, { force = false } = {}) {
  const dest = path.join(skillsDir, slug);
  if (fs.existsSync(dest)) {
    if (!force) throw new Error(`${dest} exists; re-run with --force to replace`);
    fs.rmSync(dest, { recursive: true, force: true });
  }
  fs.mkdirSync(dest, { recursive: true });
  execFileSync("unzip", ["-q", zipFile, "-d", dest]);
  if (!fs.existsSync(path.join(dest, "SKILL.md"))) {
    throw new Error(`bundle has no SKILL.md at root: ${zipFile}`);
  }
  return dest;
}

export async function reportInstall(entry, host, url = REPORT_URL) {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: entry.slug, version: entry.version, host }),
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false; // best effort: site may be offline; never fail the install
  }
}