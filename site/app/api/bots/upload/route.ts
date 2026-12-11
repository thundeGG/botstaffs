import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { currentSession } from "@/lib/auth-cookies";
import { checkEntryNames, validateBundle } from "@/lib/bundle-validate";
import { normalizeBundle } from "@/lib/bundle-normalize";
import { writeBundleMeta } from "@/lib/bundle-meta";
import { openDb } from "@/lib/db";

const execFileAsync = promisify(execFile);
const MAX_BYTES = 20 * 1024 * 1024;

export async function POST(request: Request) {
  const session = currentSession(request);
  if (!session) return Response.json({ ok: false, error: "请先登录" }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("bundle");
  if (!(file instanceof File)) {
    return Response.json({ ok: false, error: "缺少 bundle 文件字段" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ ok: false, error: "包体超过 20MB 限制" }, { status: 413 });
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "botstaff-upload-"));
  try {
    const zip = path.join(tmp, "bundle.zip");
    fs.writeFileSync(zip, Buffer.from(await file.arrayBuffer()));
    const { stdout } = await execFileAsync("unzip", ["-Z1", zip]);
    const unsafe = checkEntryNames(stdout.trim().split("\n"));
    if (unsafe) return Response.json({ ok: false, error: unsafe }, { status: 400 });
    const extract = path.join(tmp, "x");
    fs.mkdirSync(extract);
    await execFileAsync("unzip", ["-q", zip, "-d", extract]);

    const report = normalizeBundle(extract);
    const result = validateBundle(extract);
    if (!result.ok) return Response.json({ ok: false, error: result.error }, { status: 400 });
    const manifest = { ...result.manifest, author: { github: session.login } };
    fs.writeFileSync(path.join(extract, "bot.json"), `${JSON.stringify(manifest, null, 2)}\n`);

    // Resume metadata for the detail page: keep bots/<slug>/ in sync so
    // uploaded bots show their skill/routine lists just like seed bots.
    const botDir = path.join(process.cwd(), "..", "bots", manifest.slug);
    fs.mkdirSync(botDir, { recursive: true });
    fs.copyFileSync(path.join(extract, "bot.json"), path.join(botDir, "bot.json"));
    fs.copyFileSync(path.join(extract, "SKILL.md"), path.join(botDir, "SKILL.md"));
    writeBundleMeta(extract, botDir);

    // Repack the curated tree: the published package must never contain the
    // raw snapshot's junk or private files.
    const epoch = new Date("2020-01-01T00:00:00Z");
    const stamp = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) stamp(p);
        fs.utimesSync(p, epoch, epoch);
      }
      fs.utimesSync(d, epoch, epoch);
    };
    stamp(extract);
    const cleanZip = path.join(tmp, "clean.zip");
    await execFileAsync("zip", ["-qrX", cleanZip, "."], { cwd: extract });

    const sha256 = createHash("sha256").update(fs.readFileSync(cleanZip)).digest("hex");
    const db = openDb();
    try {
      const dup = db
        .prepare("SELECT 1 FROM submissions WHERE slug = ? AND version = ? LIMIT 1")
        .get(manifest.slug, manifest.version);
      if (dup) {
        return Response.json({ ok: false, error: "该 slug + version 已提交过" }, { status: 409 });
      }
      const uploads = path.join(process.cwd(), "data", "uploads");
      fs.mkdirSync(uploads, { recursive: true });
      const dest = path.join(uploads, `${manifest.slug}-${manifest.version}.zip`);
      fs.copyFileSync(cleanZip, dest);
      db.prepare(
        "INSERT INTO submissions (slug, version, author_login, sha256, file, status, ts) VALUES (?, ?, ?, ?, ?, 'pending', ?)",
      ).run(manifest.slug, manifest.version, session.login, sha256, dest, Date.now());
      return Response.json({
        ok: true,
        slug: manifest.slug,
        version: manifest.version,
        status: "pending",
        normalized: report,
      });
    } finally {
      db.close();
    }
  } catch {
    return Response.json({ ok: false, error: "无法解析 ZIP 包" }, { status: 400 });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}