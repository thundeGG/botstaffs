export type Theme = "dark" | "light";

export function resolveTheme(stored: string | null): Theme {
  return stored === "light" ? "light" : "dark";
}

export function toggleTheme(t: Theme): Theme {
  return t === "dark" ? "light" : "dark";
}