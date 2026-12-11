export function adminLogins(): string[] {
  return (process.env.ADMIN_LOGINS ?? "thundeGG")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isAdmin(login: string | undefined | null): boolean {
  return Boolean(login) && adminLogins().includes(login!);
}