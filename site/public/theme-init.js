// Apply the stored theme before first paint to avoid a flash.
try {
  if (localStorage.theme === "light") document.documentElement.classList.add("light");
} catch {
  // storage blocked: keep the default dark theme
}