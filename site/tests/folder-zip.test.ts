import { describe, expect, it } from "vitest";
import { unzipSync } from "fflate";
import { bundlePath, collectFolder, shouldInclude, zipEntries, type FolderFile } from "../lib/folder-zip";

function file(rel: string, content = "hi"): FolderFile {
  const bytes = new TextEncoder().encode(content);
  const name = rel.split("/").pop()!;
  return { name, size: bytes.length, webkitRelativePath: rel, arrayBuffer: async () => bytes.buffer as ArrayBuffer };
}

describe("bundlePath", () => {
  it("strips the picked root folder", () => {
    expect(bundlePath("dr-eggbot/bot.json", "dr-eggbot")).toBe("bot.json");
    expect(bundlePath("dr-eggbot/skills/a/SKILL.md", "dr-eggbot")).toBe("skills/a/SKILL.md");
    expect(bundlePath("any-root/bot.json")).toBe("bot.json");
  });

  it("keeps a bare filename and normalizes backslashes", () => {
    expect(bundlePath("bot.json")).toBe("bot.json");
    expect(bundlePath("root\\sub\\bot.json", "root")).toBe("sub/bot.json");
  });
});

describe("shouldInclude", () => {
  it("drops private and junk paths the validator would reject", () => {
    for (const rel of [
      ".git/config",
      "node_modules/x/index.js",
      "__MACOSX/._bot.json",
      "memory/2026-01.md",
      "notes/private.md",
      "legacy-dsh/old.json",
      "skills-lock.json",
      ".DS_Store",
      "img/.DS_Store",
      "bot.json.bak-1234",
      ".env",
      "._bot.json",
    ]) {
      expect(shouldInclude(rel)).toBe(false);
    }
  });

  it("keeps the bundle payload", () => {
    for (const rel of ["bot.json", "SKILL.md", "skills/a/SKILL.md", ".env.example", "README.md"]) {
      expect(shouldInclude(rel)).toBe(true);
    }
  });

  it("refuses traversal and empty paths", () => {
    expect(shouldInclude("../etc/passwd")).toBe(false);
    expect(shouldInclude("a/../../b")).toBe(false);
    expect(shouldInclude("")).toBe(false);
  });
});

describe("collectFolder", () => {
  it("packs a folder into a zip with bot.json at the root", async () => {
    const result = await collectFolder([
      file("dr-eggbot/bot.json", '{"slug":"dr-eggbot"}'),
      file("dr-eggbot/SKILL.md", "# persona"),
      file("dr-eggbot/skills/scan/SKILL.md", "# scan"),
      file("dr-eggbot/.git/config", "secret"),
      file("dr-eggbot/memory/private.md", "secret"),
      file("dr-eggbot/.DS_Store", "junk"),
    ]);
    expect(result.root).toBe("dr-eggbot");
    expect(result.filename).toBe("dr-eggbot.zip");
    expect(result.entries).toBe(3);
    expect(result.skipped.sort()).toEqual([".DS_Store", ".git/config", "memory/private.md"]);
    const unzipped = unzipSync(result.bytes);
    expect(Object.keys(unzipped).sort()).toEqual(["SKILL.md", "bot.json", "skills/scan/SKILL.md"]);
    expect(new TextDecoder().decode(unzipped["bot.json"])).toBe('{"slug":"dr-eggbot"}');
  });

  it("rejects an empty folder or one without bot.json", async () => {
    await expect(collectFolder([])).rejects.toThrow(/空的/);
    await expect(collectFolder([file("somewhere/readme.md")])).rejects.toThrow(/bot\.json/);
  });

  it("rejects a folder over the size limit", async () => {
    const huge: FolderFile = {
      name: "bot.json",
      size: 21 * 1024 * 1024,
      webkitRelativePath: "big/bot.json",
      arrayBuffer: async () => new ArrayBuffer(0),
    };
    await expect(collectFolder([huge])).rejects.toThrow(/20MB/);
  });
});

describe("zipEntries", () => {
  it("round-trips entries", async () => {
    const bytes = await zipEntries({ "a.txt": new TextEncoder().encode("alpha") });
    expect(new TextDecoder().decode(unzipSync(bytes)["a.txt"])).toBe("alpha");
  });
});
