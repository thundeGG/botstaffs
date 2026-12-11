import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";

vi.mock("node:child_process", () => ({
  spawn: vi.fn(() => ({ unref: vi.fn() })),
}));

import { spawn } from "node:child_process";
import { POST, isDeployablePush, verifySignature } from "../app/api/deploy-webhook/route";

const SECRET = "test-webhook-secret";
process.env.DEPLOY_LOG = "/tmp/botstaff-deploy-webhook-test.log";

function sign(body: string, secret = SECRET): string {
  return "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
}

function hook(body: unknown, opts: { event?: string; signature?: string } = {}): Request {
  const raw = JSON.stringify(body);
  return new Request("http://x/api/deploy-webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-github-event": opts.event ?? "push",
      "x-hub-signature-256": opts.signature ?? sign(raw),
    },
    body: raw,
  });
}

beforeEach(() => {
  process.env.DEPLOY_WEBHOOK_SECRET = SECRET;
  vi.clearAllMocks();
});

afterEach(() => {
  delete process.env.DEPLOY_WEBHOOK_SECRET;
});

describe("verifySignature", () => {
  it("accepts a valid HMAC and rejects bad headers", () => {
    expect(verifySignature(SECRET, '{"a":1}', sign('{"a":1}'))).toBe(true);
    expect(verifySignature(SECRET, '{"a":1}', sign('{"a":1}', "wrong"))).toBe(false);
    expect(verifySignature(SECRET, '{"a":1}', null)).toBe(false);
    expect(verifySignature(SECRET, '{"a":1}', "sha256=not-hex")).toBe(false);
  });
});

describe("isDeployablePush", () => {
  it("only deploys main pushes", () => {
    expect(isDeployablePush("push", { ref: "refs/heads/main" })).toBe(true);
    expect(isDeployablePush("push", { ref: "refs/heads/dev" })).toBe(false);
    expect(isDeployablePush("pull_request", { ref: "refs/heads/main" })).toBe(false);
    expect(isDeployablePush("push", { ref: "refs/heads/main", deleted: true })).toBe(false);
  });
});

describe("POST /api/deploy-webhook", () => {
  it("is inert until the secret is configured", async () => {
    delete process.env.DEPLOY_WEBHOOK_SECRET;
    const res = await POST(hook({ ref: "refs/heads/main", after: "abc" }));
    expect(res.status).toBe(503);
  });

  it("rejects a bad signature", async () => {
    const res = await POST(
      hook({ ref: "refs/heads/main", after: "abc" }, { signature: "sha256=00" }),
    );
    expect(res.status).toBe(401);
    expect(spawn).not.toHaveBeenCalled();
  });

  it("ignores pushes to other refs", async () => {
    const res = await POST(hook({ ref: "refs/heads/dev", after: "abc" }));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true, ignored: true });
    expect(spawn).not.toHaveBeenCalled();
  });

  it("queues a detached deploy for a main push", async () => {
    const res = await POST(hook({ ref: "refs/heads/main", after: "abc123" }));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true, queued: "abc123" });
    expect(spawn).toHaveBeenCalledTimes(1);
    const calls = vi.mocked(spawn).mock.calls as unknown as Array<
      [string, string[], { detached?: boolean; env?: Record<string, string | undefined> }]
    >;
    const [cmd, args, opts] = calls[0];
    expect(cmd).toBe("bash");
    expect(args[0]).toContain("scripts/auto-deploy.sh");
    expect(opts.detached).toBe(true);
    expect(opts.env?.EXPECT_REV).toBe("abc123");
  });
});