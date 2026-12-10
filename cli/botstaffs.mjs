#!/usr/bin/env node
// Usage:
//   botstaffs list [--index-url URL]
//   botstaffs add <slug> --host openbot|dsh|orca|generic [--force] [--no-report]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_INDEX_URL, fetchIndex, downloadVerified, installZip, resolveSkillsDir, reportInstall,
} from "./lib.mjs";

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : fallback;
}
const has = (name) => process.argv.includes(name);

const [cmd, slug] = process.argv.slice(2);
const indexUrl = arg("--index-url", DEFAULT_INDEX_URL);

if (cmd === "list") {
  const { bots } = await fetchIndex(indexUrl);
  for (const b of bots) console.log(`${b.slug}@${b.version}  ${b.title ?? ""}  [${b.hosts.join(",")}]`);
} else if (cmd === "add" && slug) {
  const host = arg("--host", "generic");
  const { bots } = await fetchIndex(indexUrl);
  const entry = bots.find((b) => b.slug === slug);
  if (!entry) throw new Error(`bot not found in index: ${slug}`);
  if (!entry.hosts.includes(host)) throw new Error(`${slug} does not support host ${host}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "botstaffs-"));
  try {
    const zip = path.join(tmp, entry.file);
    await downloadVerified(entry.url, entry.sha256, zip);
    const dest = installZip(zip, resolveSkillsDir(host), entry.slug, { force: has("--force") });
    console.log(`installed ${entry.slug}@${entry.version} → ${dest}`);
    if (!has("--no-report")) {
      const ok = await reportInstall(entry, host);
      console.log(ok ? "install reported" : "install report skipped (site unreachable)");
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
} else {
  console.error("usage: botstaffs list | add <slug> --host openbot|dsh|orca|generic [--force]");
  process.exit(1);
}