import { loadCatalog } from "@/lib/catalog-server";
import { publish } from "@/lib/events";
import { currentSession } from "@/lib/auth-cookies";
import { isAdmin } from "@/lib/admin";
import {
  listProposals,
  openDb,
  proposalById,
  setProposalStatus,
  toggleProposalVote,
  type ProposalListItem,
  type ProposalStatus,
} from "@/lib/db";

const STATUSES: ProposalStatus[] = ["accepted", "shelved", "proposed"];

function parseEvidence(raw: string): number[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}

function shape(p: ProposalListItem) {
  return {
    id: p.id,
    title: p.title,
    rationale: p.rationale,
    evidence: parseEvidence(p.evidence),
    category: p.category,
    status: p.status,
    day: p.day,
    votes: p.votes,
    voted: p.voted,
  };
}

function isAuthor(login: string, author: string): boolean {
  return login.trim().toLowerCase() === author.trim().toLowerCase();
}

async function readJson(request: Request): Promise<{ id?: unknown; status?: unknown } | null> {
  try {
    const v = await request.json();
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

function validId(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 1;
}

// days 只允许 7/30/90：db 的 days=0 表示「今天起」而不是全时段，所以不能用 0 表示全部。
const DAY_WINDOWS = [7, 30, 90];

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const slug = params.get("slug");
  const bot = loadCatalog().find((b) => b.slug === slug);
  if (!bot) return Response.json({ ok: false, error: "unknown bot" }, { status: 400 });
  const daysRaw = params.get("days");
  const days = daysRaw == null ? 7 : Number(daysRaw);
  if (!DAY_WINDOWS.includes(days)) {
    return Response.json({ ok: false, error: "days 参数无效" }, { status: 400 });
  }
  const limitRaw = params.get("limit");
  const limit = limitRaw == null ? 10 : Number(limitRaw);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    return Response.json({ ok: false, error: "limit 参数无效" }, { status: 400 });
  }
  const session = currentSession(request);
  const db = openDb();
  try {
    const proposals = listProposals(db, bot.slug, {
      days,
      limit,
      login: session?.login,
    }).map(shape);
    const canDecide = Boolean(
      session && (isAdmin(session.login, db) || isAuthor(session.login, bot.author.github)),
    );
    return Response.json({
      ok: true,
      proposals,
      loggedIn: Boolean(session),
      me: session
        ? { login: session.login, name: session.login, avatar: session.avatar }
        : null,
      canDecide,
    });
  } finally {
    db.close();
  }
}

// 应援：同一个人对同一条提案再点一次 = 取消。
export async function POST(request: Request) {
  const session = currentSession(request);
  if (!session) return Response.json({ ok: false, error: "请先登录" }, { status: 401 });
  const input = await readJson(request);
  if (!input) return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  if (!validId(input.id)) {
    return Response.json({ ok: false, error: "id 参数无效" }, { status: 400 });
  }
  const db = openDb();
  try {
    if (!proposalById(db, input.id)) {
      return Response.json({ ok: false, error: "提案不存在" }, { status: 404 });
    }
    const { voted, votes } = toggleProposalVote(db, input.id, session.login);
    const proposal = proposalById(db, input.id);
    if (proposal) publish(proposal.slug, "proposals");
    return Response.json({ ok: true, voted, votes });
  } finally {
    db.close();
  }
}

// 采纳 / 搁置 / 恢复：仅管理员或该 Bot 的作者。
export async function PATCH(request: Request) {
  const session = currentSession(request);
  if (!session) return Response.json({ ok: false, error: "请先登录" }, { status: 401 });
  const input = await readJson(request);
  if (!input) return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  if (!validId(input.id)) {
    return Response.json({ ok: false, error: "id 参数无效" }, { status: 400 });
  }
  if (typeof input.status !== "string" || !STATUSES.includes(input.status as ProposalStatus)) {
    return Response.json(
      { ok: false, error: "status 需为 accepted / shelved / proposed" },
      { status: 400 },
    );
  }
  const status = input.status as ProposalStatus;
  const db = openDb();
  try {
    const proposal = proposalById(db, input.id);
    if (!proposal) return Response.json({ ok: false, error: "提案不存在" }, { status: 404 });
    const bot = loadCatalog().find((b) => b.slug === proposal.slug);
    const allowed =
      isAdmin(session.login, db) || (bot !== undefined && isAuthor(session.login, bot.author.github));
    if (!allowed) {
      return Response.json({ ok: false, error: "只有 Bot 作者或管理员可以处理提案" }, { status: 403 });
    }
    if (setProposalStatus(db, proposal.id, status) === "missing") {
      return Response.json({ ok: false, error: "提案不存在" }, { status: 404 });
    }
    publish(proposal.slug, "proposals");
    return Response.json({ ok: true, status });
  } finally {
    db.close();
  }
}
