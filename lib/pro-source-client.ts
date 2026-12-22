"use client";
import {visualStyleQuery,type StyleTheme,type VisualStyle} from "./visual-styles";

export type SourcePayload = {
  code: string;
  codeHtml: string;
  prompt: string;
  promptJson: string;
  promptJsonHtml: string;
};

export class SourceLoadError extends Error {
  constructor() { super("The component source could not be loaded."); }
}

const cache = new Map<string, Promise<SourcePayload | null>>();

/** True once the server has released Pro source to this visitor. */
let licence = false;
const listeners = new Set<() => void>();
export const licenceSeen = () => licence;
export function onLicenceSeen(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * A Pro component's source for the signed-in visitor, or null when they have
 * no licence. The server checks the licence (/api/pro/source); this only makes
 * sure the page asks once, however many panels need it.
 */
export function fetchProSource(slug: string, visualStyle: VisualStyle = "original",theme:StyleTheme="light"): Promise<SourcePayload | null> {
  return fetchSource(slug, "pro", visualStyle,theme);
}

export function fetchFreeSource(slug: string): Promise<SourcePayload | null> {
  return fetchSource(slug, "free");
}

function fetchSource(slug: string, tier: "free" | "pro", visualStyle: VisualStyle = "original",theme:StyleTheme="light"): Promise<SourcePayload | null> {
  const key = `${tier}:${slug}:${visualStyle}:${visualStyle==="crayon"?theme:""}`;
  let p = cache.get(key);
  if (!p) {
    p = fetch(tier === "free" ? `/api/source/${slug}` : `/api/pro/source/${slug}${visualStyleQuery(visualStyle,theme)}`, { credentials: "same-origin", ...(tier === "pro" ? { cache: "no-store" as const } : {}) })
      .then(async (r) => {
        if (r.status === 401 || r.status === 403) return null;
        if (!r.ok) throw new SourceLoadError();
        const data: unknown = await r.json();
        if (data && typeof data === "object" && "locked" in data && data.locked === true) return null;
        const fields = ["code", "codeHtml", "prompt", "promptJson", "promptJsonHtml"] as const;
        if (!data || typeof data !== "object" || !fields.every((field) => field in data && typeof (data as Record<string, unknown>)[field] === "string")) throw new SourceLoadError();
        if (tier === "pro" && !licence) { licence = true; listeners.forEach((listener) => listener()); }
        return data as SourcePayload;
      }).catch(() => { throw new SourceLoadError(); });
    cache.set(key, p);
    // A failure shouldn't stick for the life of the page.
    const request = p;
    const clear = () => { if (cache.get(key) === request) cache.delete(key); };
    p.then((v) => { if (v === null || visualStyle !== "original") clear(); }, clear);
  }
  return p;
}
