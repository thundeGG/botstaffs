import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import AdminUsers from "@/components/AdminUsers";
import AdminAccounts from "@/components/AdminAccounts";
import { isSuperAdmin } from "@/lib/admin";
import { SESSION_COOKIE } from "@/lib/auth-cookies";
import { verifySession } from "@/lib/session";

// Auth-gated page: allow blocking on request data (cookies) instead of prerendering.
export const instant = false;

export default async function AdminUsersPage() {
  await connection();
  const store = await cookies();
  const secret = process.env.AUTH_SECRET;
  const session = secret ? verifySession(store.get(SESSION_COOKIE)?.value, secret) : null;
  if (!session || !isSuperAdmin(session.login)) notFound();

  return (
    <main className="tech-bg flex-1 bg-zinc-950 pb-20">
      <div className="mx-auto max-w-4xl px-4 pt-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-black text-white">
              管理员<span className="brand-gradient">名单</span>
            </h1>
            <p className="mt-2 text-sm text-zinc-500">
              添加的账号可用 GitHub 登录审核台；环境变量里的管理员在这里只读。
            </p>
          </div>
          <Link
            href="/admin"
            className="rounded-lg border border-zinc-700 px-4 py-2 font-mono text-sm text-zinc-300 hover:bg-zinc-800"
          >
            ← 返回审核台
          </Link>
        </div>

        <AdminUsers />
        <AdminAccounts />
      </div>
    </main>
  );
}