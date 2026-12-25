import { accentInk } from "./accent";
import type { ComponentControl, PropDoc } from "./registry-types";

export type PreviewAccent = { prop?: string; variables: string[] };
/** Only documented brand accents. Never infer colours from data or status tokens. */
export function previewAccent(code: string, controls: ComponentControl[], props: PropDoc[]): PreviewAccent {
  const names = new Set(props.map(p => p.name));
  if (/\baccent\??:\s*string\b/.test(code)) names.add("accent");
  const colors = new Set(controls.filter(c => c.kind === "color").map(c => c.prop));
  const prop = ["accent", "stampColor", "flashColor", "color"].find(name => colors.has(name) || (name === "accent" && names.has(name)));
  const variables = [...new Set([...code.matchAll(/--(?:[a-z][a-z0-9]*-)*accent\b/g)].map(match => match[0]))];
  return { prop, variables };
}

/** Paints the chosen accent, and the ink that sits on it (`--x-on-accent`) in whichever of black or white reads. */
export function previewAccentCss(variables: string[], accent: string): string {
  const ink = accentInk(accent);
  return variables.map(token => /-on-accent$/.test(token)
    ? `[style*="${token}"]{${token}:${ink}!important;}`
    : `[style*="${token}"]{${token}:${accent}!important;${token === "--accent" ? `--on:${ink}!important;` : ""}}` +
      `[class~="bg-(${token})"],[class~="bg-[var(${token})]"]{color:${ink}!important;}`).join("\n");
}
