"use client";

import { useState } from "react";
import { resolveTheme, toggleTheme, type Theme } from "@/lib/theme";

function initialTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  try {
    return resolveTheme(localStorage.getItem("theme"));
  } catch {
    // storage blocked (private mode): fall back to the brand default
    return "dark";
  }
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(initialTheme);

  const flip = () => {
    const next = toggleTheme(theme);
    setTheme(next);
    document.documentElement.classList.toggle("light", next === "light");
    try {
      localStorage.setItem("theme", next);
    } catch {
      // storage blocked: theme still applies for this page view
    }
  };

  return (
    <button
      onClick={flip}
      suppressHydrationWarning
      aria-label={theme === "dark" ? "切换到白天模式" : "切换到黑夜模式"}
      title={theme === "dark" ? "白天模式" : "黑夜模式"}
      className="rounded-lg border border-cyan-500/30 px-2 py-1 text-sm hover:bg-cyan-500/10"
    >
      {theme === "dark" ? "☀️" : "🌙"}
    </button>
  );
}