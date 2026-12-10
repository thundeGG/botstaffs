import fs from "node:fs";
import path from "node:path";

export type BundleManifest = {
  slug: string;
  name: string;
  version: string;
  title?: string;
  description: { zh: string; en: string };
  category: string;
  tags: string[];
  author: { github: string };
  hosts: string[];
};

const PRIVATE_PATH = /(^|\/)(memory|notes|legacy-dsh|\.git)(\/|$)|\.bak-|skills-lock\.json|\.DS_Store/;
const PRIVATE_CONTENT =
  /gho_[A-Za-z0-9]{20}|sk-[A-Za-z0-9]{20}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\/(Users|home)\/(?!you\b|user\b|username\b|name\b|yourname\b|example\b|foo\b|alice\b|bob\b)[a-z]/;
const KNOWN_HOSTS = ["openbot", "dsh", "orca", "generic"];

// Reject zip-slip and absolute paths before extracting anything.
export function checkEntryNames(names: string[]): string | null {
  for (const n of names) {
    if (n.startsWith("/") || n.split("/").includes("..")) return `unsafe zip entry: ${n}`;
  }
  return null;
}

export function validateBundle(dir: string): { ok: true; manifest: BundleManifest } | { ok: false; error: string } {
  const manifestFile = path.join(dir, "bot.json");
  const personaFile = path.join(dir, "SKILL.md");
  if (!fs.existsSync(manifestFile)) return { ok: false, error: "包根目录缺少 bot.json" };
  if (!fs.existsSync(personaFile)) return { ok: false, error: "包根目录缺少 SKILL.md（persona）" };
  let m: BundleManifest;
  try {
    m = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
  } catch {
    return { ok: false, error: "bot.json 不是合法 JSON" };
  }
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(m.slug ?? "")) return { ok: false, error: "slug 需为小写字母/数字/连字符" };
  if (!/^\d+\.\d+\.\d+$/.test(m.version ?? "")) return { ok: false, error: "version 需为 x.y.z" };
  if (!m.name || !m.description?.zh || !m.description?.en || !m.category) {
    return { ok: false, error: "缺少 name/description(zh+en)/category" };
  }
  if (!Array.isArray(m.hosts) || m.hosts.length === 0 || m.hosts.some((h) => !KNOWN_HOSTS.includes(h))) {
    return { ok: false, error: `hosts 需为 ${KNOWN_HOSTS.join("/")} 的非空子集` };
  }
  const walk = (d: string, rel: string): string | null => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${ent.name}` : ent.name;
      if (PRIVATE_PATH.test(r)) return `包含私有内容路径: ${r}`;
      if (ent.isDirectory()) {
        const err = walk(path.join(d, ent.name), r);
        if (err) return err;
      } else if (ent.isFile() && /\.(md|json|txt|mjs|js|ts|py|ya?ml)$/i.test(ent.name)) {
        const text = fs.readFileSync(path.join(d, ent.name), "utf8");
        if (PRIVATE_CONTENT.test(text)) return `文件疑似含凭据或本机路径: ${r}`;
      }
    }
    return null;
  };
  const privacy = walk(dir, "");
  if (privacy) return { ok: false, error: privacy };
  return { ok: true, manifest: m };
}