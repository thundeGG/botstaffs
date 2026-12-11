import { spawn } from "node:child_process";
import { createHmac, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const MAX_BODY = 1024 * 1024;

/** 校验 GitHub Webhook 的 X-Hub-Signature-256。 */
export function verifySignature(secret: string, body: string, header: string | null): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const given = header.slice("sha256=".length);
  if (!/^[0-9a-f]{64}$/i.test(given)) return false;
  const expected = createHmac("sha256", secret).update(body).digest("hex");
  return timingSafeEqual(Buffer.from(given, "hex"), Buffer.from(expected, "hex"));
}

/** 只对 main 分支的 push（含 PR 合并后的 push）触发部署。 */
export function isDeployablePush(
  event: string | null,
  payload: { ref?: string; deleted?: boolean },
): boolean {
  return event === "push" && payload.ref === "refs/heads/main" && !payload.deleted;
}

function queueDeploy(repoRoot: string, expectRev: string) {
  const script = path.join(repoRoot, "scripts", "auto-deploy.sh");
  const log = process.env.DEPLOY_LOG ?? path.join(repoRoot, "site", "data", "auto-deploy.log");
  let fd: number | undefined;
  try {
    fs.mkdirSync(path.dirname(log), { recursive: true });
    fd = fs.openSync(/* turbopackIgnore: true */ log, "a");
  } catch {
    // 日志打不开也继续部署，只是没有日志
  }
  try {
    const child = spawn("bash", [script], {
      cwd: repoRoot,
      detached: true,
      stdio: fd === undefined ? "ignore" : ["ignore", fd, fd],
      env: { ...process.env, EXPECT_REV: expectRev },
    });
    child.unref();
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

export async function POST(request: Request) {
  const secret = process.env.DEPLOY_WEBHOOK_SECRET;
  if (!secret) {
    return Response.json({ ok: false, error: "DEPLOY_WEBHOOK_SECRET 未配置" }, { status: 503 });
  }

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY) return new Response("payload too large", { status: 413 });

  const body = await request.text();
  if (Buffer.byteLength(body) > MAX_BODY) return new Response("payload too large", { status: 413 });

  if (!verifySignature(secret, body, request.headers.get("x-hub-signature-256"))) {
    return new Response("invalid signature", { status: 401 });
  }

  let payload: { ref?: string; after?: string; deleted?: boolean };
  try {
    payload = JSON.parse(body);
  } catch {
    return new Response("invalid json", { status: 400 });
  }

  if (!isDeployablePush(request.headers.get("x-github-event"), payload)) {
    return Response.json({ ok: true, ignored: true }, { status: 202 });
  }

  try {
    queueDeploy(path.resolve(process.cwd(), ".."), payload.after ?? "");
  } catch {
    return Response.json({ ok: false, error: "无法启动部署" }, { status: 500 });
  }

  return Response.json({ ok: true, queued: payload.after ?? null }, { status: 202 });
}