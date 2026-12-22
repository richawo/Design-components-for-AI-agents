"use client";

import { useSyncExternalStore } from "react";
import { SITE_THEME_KEY } from "./site-theme-bootstrap";

export type SiteTheme = "light" | "dark";

const KEY = SITE_THEME_KEY;
const listeners = new Set<() => void>();
const current = (): SiteTheme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

export function setSiteTheme(theme: SiteTheme) {
  if (theme === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  try { localStorage.setItem(KEY, theme); } catch { /* Private windows keep the choice for this page only. */ }
  listeners.forEach((notify) => notify());
}

export function useSiteTheme(): SiteTheme {
  return useSyncExternalStore((notify) => { listeners.add(notify); return () => listeners.delete(notify); }, current, () => "light");
}
