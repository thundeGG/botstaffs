import { zip } from "fflate";

/** Same ceiling the upload API applies to the packed zip body (route.ts caps file.size). */
export const MAX_BUNDLE_BYTES = 20 * 1024 * 1024;
/** Ceiling on raw folder content, well above the zip limit so compressible folders still pass. */
export const MAX_RAW_BYTES = 4 * MAX_BUNDLE_BYTES;
export const MAX_BUNDLE_FILES = 2000;

/** Folder names that never belong in a published bundle (mirrors bundle-validate). */
const SKIP_DIRS = [".git", "node_modules", "__macosx", ".next", "memory", "notes", "legacy-dsh"];
const SKIP_NAMES = [".ds_store", "thumbs.db", "desktop.ini", "skills-lock.json"];
const KEEP_DOTENV = [".env.example", ".env.sample", ".env.template"];

/** Minimal shape of a File coming from `<input type="file" webkitdirectory>`. */
export type FolderFile = {
  name: string;
  size: number;
  webkitRelativePath?: string;
  arrayBuffer: () => Promise<ArrayBuffer>;
};

/**
 * Path inside the bundle. A folder picker prefixes every file with the picked
 * folder name, which would hide bot.json one level down — strip that root.
 */
export function bundlePath(webkitRelativePath: string, root?: string): string {
  const p = webkitRelativePath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (root) {
    const prefix = `${root.replace(/\/+$/, "")}/`;
    if (p.startsWith(prefix)) return p.slice(prefix.length);
  }
  const slash = p.indexOf("/");
  return slash === -1 ? p : p.slice(slash + 1);
}

/** True when a bundle-relative path should be packed. */
export function shouldInclude(rel: string): boolean {
  const parts = rel.split("/").filter(Boolean);
  if (parts.length === 0) return false;
  if (parts.some((part) => part === ".." || part.includes("\0"))) return false;
  if (parts.some((part) => SKIP_DIRS.includes(part.toLowerCase()))) return false;
  const name = parts[parts.length - 1].toLowerCase();
  if (SKIP_NAMES.includes(name)) return false;
  const lower = rel.toLowerCase();
  if (name.startsWith("._")) return false; // AppleDouble resource forks
  if (lower.includes(".bak-")) return false;
  if (name.startsWith(".env") && !KEEP_DOTENV.includes(name)) return false;
  return true;
}

export function zipEntries(entries: Record<string, Uint8Array>): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    zip(entries, { level: 6 }, (err, data) => (err ? reject(err) : resolve(data)));
  });
}

export type CollectedFolder = {
  root: string;
  filename: string;
  bytes: Uint8Array;
  entries: number;
  skipped: string[];
  /** Raw bytes of the packed files. */
  size: number;
  /** Bytes of the produced zip — the number the upload API checks. */
  packedSize: number;
};

/**
 * Pack a browser-selected folder into the ZIP the upload API already accepts.
 * Private/junk paths are dropped instead of failing the whole submission, so the
 * caller must show `skipped` — files vanish without a server-side error.
 */
export async function collectFolder(files: FolderFile[]): Promise<CollectedFolder> {
  if (files.length === 0) throw new Error("所选文件夹是空的");
  if (!files.some((f) => f.webkitRelativePath)) {
    throw new Error("浏览器没有按文件夹读取（没拿到相对路径），请改用 ZIP 上传或换个浏览器");
  }
  const root = (files[0].webkitRelativePath || "").split("/")[0] || "bot";
  const entries: Record<string, Uint8Array> = {};
  const skipped: string[] = [];
  let size = 0;
  for (const f of files) {
    const rel = bundlePath(f.webkitRelativePath || f.name, root);
    if (!shouldInclude(rel)) {
      skipped.push(rel);
      continue;
    }
    size += f.size;
    if (size > MAX_RAW_BYTES) {
      throw new Error(`文件夹原始内容超过 ${Math.round(MAX_RAW_BYTES / 1048576)}MB，请先清理后再提交`);
    }
    if (rel in entries) {
      throw new Error(`文件夹里有同名文件：${rel}（大小写或编码冲突），请重命名后再提交`);
    }
    entries[rel] = new Uint8Array(await f.arrayBuffer());
    if (Object.keys(entries).length > MAX_BUNDLE_FILES) {
      throw new Error(`文件数超过 ${MAX_BUNDLE_FILES}，请只保留 Bot 本体`);
    }
  }
  if (!entries["bot.json"]) {
    throw new Error("文件夹根目录缺少 bot.json（请选中 Bot 本体的文件夹）");
  }
  const bytes = await zipEntries(entries);
  if (bytes.length > MAX_BUNDLE_BYTES) {
    throw new Error(
      `打包后 ${(bytes.length / 1048576).toFixed(1)}MB，超过 20MB 上限，请清理媒体或多余文件后再提交`,
    );
  }
  return {
    root,
    filename: `${root}.zip`,
    bytes,
    entries: Object.keys(entries).length,
    skipped,
    size,
    packedSize: bytes.length,
  };
}
