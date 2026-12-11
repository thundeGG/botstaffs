import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveSkillsDir, downloadVerified, installZip, reportInstall, REPORT_URL } from "../cli/lib.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "botstaffs-cli-"));

test("resolveSkillsDir maps hosts to skill directories", () => {
  assert.equal(resolveSkillsDir("dsh", "/h"), "/h/.dsh/skills");
  assert.equal(resolveSkillsDir("ds-bot", "/h"), "/h/.dsh/skills");
  for (const h of ["openbot", "orca", "generic"]) {
    assert.equal(resolveSkillsDir(h, "/h"), "/h/.agents/skills");
  }
  assert.throws(() => resolveSkillsDir("nope", "/h"), /unknown host/);
});

function zipFixture(dir, { withPersona = true } = {}) {
  const stage = path.join(dir, "stage");
  fs.mkdirSync(stage, { recursive: true });
  if (withPersona) fs.writeFileSync(path.join(stage, "SKILL.md"), "# t");
  fs.writeFileSync(path.join(stage, "bot.json"), "{}");
  const zip = path.join(dir, "b.zip");
  execFileSync("zip", ["-qr", zip, "."], { cwd: stage });
  return zip;
}

test("installZip installs, refuses overwrite, replaces with force", () => {
  const dir = tmp();
  const zip = zipFixture(dir);
  const skills = path.join(dir, "skills");
  const dest = installZip(zip, skills, "t");
  assert.ok(fs.existsSync(path.join(dest, "SKILL.md")));
  assert.throws(() => installZip(zip, skills, "t"), /--force/);
  fs.writeFileSync(path.join(dest, "stale.txt"), "old");
  installZip(zip, skills, "t", { force: true });
  assert.ok(!fs.existsSync(path.join(dest, "stale.txt")));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("installZip rejects a bundle without root SKILL.md", () => {
  const dir = tmp();
  const zip = zipFixture(dir, { withPersona: false });
  assert.throws(() => installZip(zip, path.join(dir, "skills"), "t"), /no SKILL.md/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("downloadVerified accepts matching sha and rejects mismatch", async () => {
  const body = Buffer.from("zip-bytes");
  const sha = createHash("sha256").update(body).digest("hex");
  const server = http.createServer((_req, res) => res.end(body));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/b.zip`;
  const dir = tmp();
  try {
    const dest = path.join(dir, "b.zip");
    assert.equal(await downloadVerified(url, sha, dest), sha);
    assert.deepEqual(fs.readFileSync(dest), body);
    await assert.rejects(downloadVerified(url, "0".repeat(64), dest), /sha256 mismatch/);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("reportInstall posts slug/version/host to the install endpoint", async () => {
  let received;
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      received = { method: req.method, body: JSON.parse(body) };
      res.end("ok");
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const ok = await reportInstall(
      { slug: "dr-eggbot", version: "0.1.0" },
      "openbot",
      `http://127.0.0.1:${server.address().port}/api/install`,
    );
    assert.equal(ok, true);
  } finally {
    server.close();
  }
  assert.equal(received.method, "POST");
  assert.deepEqual(received.body, { slug: "dr-eggbot", version: "0.1.0", host: "openbot" });
});

test("REPORT_URL targets the live site port", () => {
  assert.equal(REPORT_URL, "https://bot.revis.cn:8443/api/install");
});