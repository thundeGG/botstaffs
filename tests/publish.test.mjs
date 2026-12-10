import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildEntry, mergeIndex } from "../scripts/publish-submission.mjs";

function zipFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "botstaffs-publish-"));
  fs.writeFileSync(path.join(dir, "bot.json"), JSON.stringify({
    slug: "t", name: "T", version: "0.1.0", hosts: ["dsh"],
  }));
  fs.writeFileSync(path.join(dir, "SKILL.md"), "# t");
  const zip = path.join(dir, "t-0.1.0.zip");
  execFileSync("zip", ["-qr", zip, "."], { cwd: dir });
  return { dir, zip };
}

test("buildEntry derives tag/url/sha/fileCount from the zip", () => {
  const { dir, zip } = zipFixture();
  const e = buildEntry(zip, "t-v0.1.0");
  assert.equal(e.slug, "t");
  assert.equal(e.tag, "t-v0.1.0");
  assert.equal(e.file, "t-0.1.0.zip");
  assert.equal(e.fileCount, 2);
  assert.match(e.sha256, /^[a-f0-9]{64}$/);
  assert.equal(e.url, "https://github.com/thundeGG/botstaffs/releases/download/t-v0.1.0/t-0.1.0.zip");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("mergeIndex replaces the same slug and keeps others", () => {
  const old = { slug: "t", version: "0.0.1" };
  const other = { slug: "u", version: "1.0.0" };
  const next = { slug: "t", version: "0.1.0" };
  assert.deepEqual(mergeIndex([old, other], next), [other, next]);
  assert.deepEqual(mergeIndex([], next), [next]);
});