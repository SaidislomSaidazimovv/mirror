import { useSyncExternalStore } from "react";
import { useSession } from "@/store/session";

export type Theme = "light" | "dark" | "system";

const night = window.matchMedia("(prefers-color-scheme: dark)");
const root = document.documentElement;
const watchers = new Set<() => void>();

/** Puts the chosen theme on the page. The white first page (`.sheet`) has no night version. */
export function applyTheme() {
  const { theme } = useSession.getState();
  const dark = theme === "dark" || (theme === "system" && night.matches);
  if (dark) root.dataset.theme = "dark";
  else delete root.dataset.theme;
  const bar = root.classList.contains("sheet") ? "#FFFFFF" : dark ? "#121211" : "#FAFAF7";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bar);
  watchers.forEach((tell) => tell());
}

export function startTheme() {
  applyTheme();
  useSession.subscribe((s, before) => s.theme !== before.theme && applyTheme());
  night.addEventListener("change", applyTheme);
}

/** The colour of text right now, for what is painted on a canvas. It changes with the theme. */
export function useInk(): string {
  return useSyncExternalStore(
    (tell) => {
      watchers.add(tell);
      return () => watchers.delete(tell);
    },
    () => getComputedStyle(root).getPropertyValue("--color-fg").trim()
  );
}
