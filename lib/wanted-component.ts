/** The Pro component a visitor last looked at, so pricing can name it. Stays in this tab. */
export type Wanted = { slug: string; name: string };
const KEY = "dfa.want";

export function rememberWanted(wanted: Wanted) {
  try { window.sessionStorage.setItem(KEY, JSON.stringify(wanted)); } catch { /* Private browsing: pricing keeps its general copy. */ }
}

export function readWanted(): Wanted | null {
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null");
    if (!value || typeof value !== "object") return null;
    const { slug, name } = value as Record<string, unknown>;
    return typeof slug === "string" && /^[a-z0-9-]{1,80}$/.test(slug) && typeof name === "string" && name ? { slug, name: name.slice(0, 60) } : null;
  } catch { return null; }
}
