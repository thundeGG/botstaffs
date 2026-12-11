export function adminLogins(): string[] {
  return (process.env.ADMIN_LOGINS ?? "thundeGG")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isAdmin(login: string | undefined | null): boolean {
  if (!login) return false;
  return login === process.env.ADMIN_USER || adminLogins().includes(login);
}