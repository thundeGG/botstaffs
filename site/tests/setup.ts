import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

// Keep tests away from site/data/botstaffs.db: each test file gets its own DB.
const dbFile = path.join(os.tmpdir(), `botstaffs-test-${randomUUID()}.db`);
process.env.BOTSTAFFS_DB ??= dbFile;
process.env.AUTH_SECRET ??= "test-secret-for-vitest";

afterAll(() => {
  if (process.env.BOTSTAFFS_DB === dbFile) fs.rmSync(dbFile, { force: true });
});