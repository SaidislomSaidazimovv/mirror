// Before anything is drawn, so that the night theme never opens with a white flash.
// src/lib/theme.ts keeps it up to date. People who have not signed in see the white first page.
try {
  const { theme } = JSON.parse(localStorage.getItem("mirror-session")).state;
  const inside = localStorage.getItem("mirror-account") || location.pathname.startsWith("/privacy");
  if (inside && (theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches)))
    document.documentElement.dataset.theme = "dark";
} catch {
  // Nothing chosen yet.
}
