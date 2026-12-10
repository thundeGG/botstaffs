export function authorizeUrl(opts: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const u = new URL("https://github.com/login/oauth/authorize");
  u.searchParams.set("client_id", opts.clientId);
  u.searchParams.set("redirect_uri", opts.redirectUri);
  u.searchParams.set("scope", "read:user");
  u.searchParams.set("state", opts.state);
  return u.toString();
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export async function exchangeCode(
  opts: { clientId: string; clientSecret: string; code: string },
  fetchImpl: FetchLike = fetch,
): Promise<string> {
  const res = await fetchImpl("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      code: opts.code,
    }),
  });
  if (!res.ok) throw new Error(`token exchange failed: ${res.status}`);
  const data = (await res.json()) as { access_token?: string; error?: string };
  if (!data.access_token) throw new Error(data.error ?? "no access_token");
  return data.access_token;
}

export async function fetchGithubUser(
  token: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ login: string; id: number; avatar_url: string }> {
  const res = await fetchImpl("https://api.github.com/user", {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" },
  });
  if (!res.ok) throw new Error(`user fetch failed: ${res.status}`);
  return res.json() as Promise<{ login: string; id: number; avatar_url: string }>;
}