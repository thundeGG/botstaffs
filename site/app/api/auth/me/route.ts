import { currentSession } from "@/lib/auth-cookies";
import { isAdmin, isSuperAdmin } from "@/lib/admin";

export async function GET(request: Request) {
  const session = currentSession(request);
  return Response.json({
    user: session ? { login: session.login, avatar: session.avatar } : null,
    admin: isAdmin(session?.login),
    superAdmin: isSuperAdmin(session?.login),
  });
}