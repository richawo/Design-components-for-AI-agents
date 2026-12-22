import type { RegistryEntry } from "./registry-types";

export const VISUAL_STYLES = [
  {id:"original",name:"Original",tier:"free",description:"The original component design."},
  {id:"glass",name:"Glass",tier:"pro",description:"The same component in clear glass, over a softly lit scene."},
] as const;
export type VisualStyle = typeof VISUAL_STYLES[number]["id"];
export const VISUAL_STYLE_IDS = VISUAL_STYLES.map(style=>style.id);
/** Styles that have left the library, and the one that took their place in saved choices and old links. */
const RETIRED_STYLES: Record<string, VisualStyle> = { crayon: "glass" };
const current = (value: unknown) => (typeof value === "string" && Object.hasOwn(RETIRED_STYLES, value) ? RETIRED_STYLES[value] : value);
export function parseVisualStyle(value: unknown): VisualStyle | null {
  const style = current(value);
  return style === undefined || style === null || style === "" ? "original" : VISUAL_STYLE_IDS.includes(style as VisualStyle) ? style as VisualStyle : null;
}
export function supportsVisualStyle(entry: Pick<RegistryEntry, "visualStyles">, style: VisualStyle) {
  return style === "original" || Boolean(entry.visualStyles?.includes(style));
}
/** A style someone picked themselves, or null. Nothing saved and an unknown id both mean "not chosen yet". */
export function parseStyleChoice(value: unknown): VisualStyle | null {
  const style = current(value);
  return VISUAL_STYLE_IDS.includes(style as VisualStyle) ? style as VisualStyle : null;
}
/**
 * The style one component is shown in. A choice applies wherever it is supported.
 * Until there is one, Pro components show Glass and free ones Original: what you
 * see by default is what that component's licence gives you. The tier and the
 * recordings are known on the server, so its first render is already right.
 */
export function shownStyle(choice: VisualStyle | null, component: { tier: "free" | "pro"; supported?: boolean; recorded?: boolean }): VisualStyle {
  const supported = component.supported ?? true;
  if (choice) return supported ? choice : "original";
  return component.tier === "pro" && supported && component.recorded ? "glass" : "original";
}
/** The light or dark surface a component opens with in a style. Glass opens some of them light. */
export function openingTheme(entry: Pick<RegistryEntry, "theme" | "glassTheme">, style: VisualStyle) {
  return style === "glass" ? entry.glassTheme ?? entry.theme : entry.theme;
}
/** A link to a component's page that opens in this style whatever the default is. */
export function stylePageQuery(style: VisualStyle, tier: "free" | "pro") {
  return shownStyle(null, { tier, recorded: true }) === style ? "" : "?visualStyle=" + style;
}
export function visualStyleQuery(style: VisualStyle) {
  return style === "original" ? "" : "?visualStyle=" + style;
}

export function styleInstallText(entry: Pick<RegistryEntry,"slug">): string {
  return [
    "# Once per project, add this licensed registry to components.json:",
    '# "registries": { "@design-for-ai-glass": {',
    '#   "url": "https://design.yaps.ai/r/styles/glass/{name}.json",',
    '#   "headers": { "Authorization": "Bearer ${DESIGN_FOR_AI_LICENSE}" }',
    '# } }',
    `npx shadcn@latest add @design-for-ai-glass/${entry.slug}`,
    "",
    '# Or ask your connected agent for visualStyle: "glass".',
    "# Set --glass-stage on any parent to put your own background behind the glass.",
  ].join("\n");
}
