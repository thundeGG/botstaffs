// BotStaffs CLI core: host adapters, verified download, install, best-effort report.
import { createHash } from "node:crypto";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const DEFAULT_INDEX_URL =
  "https://raw.githubusercontent.com/thundeGG/botstaffs/main/bots/index.json";
// The public site is served on :8443; keep this in sync with where the API is reachable.
// Self-hosted or temporary ports can override without republishing the CLI.
export const REPORT_URL =
  process.env.BOTSTAFFS_REPORT_URL ?? "https://bot.revis.cn:8443/api/install";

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

// System curl instead of node fetch: undici's HTTP/2 stalls on some networks
// (observed against GitHub), while curl negotiates and retries reliably.
const execFileAsync = promisify(execFile);

async function httpGet(url, timeoutSec = 60) {
  const { stdout } = await execFileAsync(
    "curl",
    ["-fsSL", "--retry", "2", "--max-time", String(timeoutSec), url],
    { maxBuffer: 256 * 1024 * 1024, encoding: "buffer" },
  );
  return stdout;
}

export async function fetchIndex(url = DEFAULT_INDEX_URL) {
  return JSON.parse((await httpGet(url)).toString("utf8"));
}

export async function downloadVerified(url, expectedSha256, destFile) {
  const buf = await httpGet(url);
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
    await execFileAsync("curl", [
      "-fsS", "--max-time", "3", "-X", "POST",
      "-H", "content-type: application/json",
      "-d", JSON.stringify({ slug: entry.slug, version: entry.version, host }),
      url,
    ], { stdio: "ignore" });
    return true;
  } catch {
    return false; // best effort: site may be offline; never fail the install
  }
}