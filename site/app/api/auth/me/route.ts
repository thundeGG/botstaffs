import { currentSession } from "@/lib/auth-cookies";

export async function GET(request: Request) {
  const session = currentSession(request);
  return Response.json({
    user: session ? { login: session.login, avatar: session.avatar } : null,
  });
}