/**
 * Compile one component's reviewed Glass map to scoped CSS. A map names the
 * authored rules that paint each part; nothing here inspects or moves the DOM.
 *
 * Rule keys read `[tone/]role[!][:value][@media query]`. The mark is for paint
 * the component sets inline, which a stylesheet can only replace by insisting.
 *
 * Every rule has the same specificity, so order alone decides: resting paint,
 * then hover and focus. Unlayered, it also outranks Tailwind's utilities.
 */
import { inkCss } from "./ink.mjs";

const SCOPE = '[data-dfa-style="glass"]';
const LIGHT = '[data-dfa-tone="light"]';
const FIRM = "[data-dfa-style]" + SCOPE;
// The wrapper that carries the light is never one of the component's own surfaces.
const within = `:is(${FIRM},${FIRM} *):not([data-dfa-stage])`;
const toneTail = { "": "", light: `:where(${LIGHT},${LIGHT} *)`, dark: `:where(:not(${LIGHT},${LIGHT} *))` };
const both = (value) => `-webkit-backdrop-filter:${value};backdrop-filter:${value}`;

const FIRMER = "min(.9,calc(var(--glass-density) + .22))";

/** Roles and the paint each one gives to an authored rule. */
export const GLASS_ROLES = {
  stage: () => "background:var(--glass-stage,var(--glass-shade),var(--glass-light) center/cover no-repeat)",
  clear: () => "background:none",
  pane: () => `background:rgb(var(--glass-tint)/var(--glass-density));${both("var(--glass-filter)")};box-shadow:var(--tw-ring-shadow,0 0 #0000),var(--glass-edge),var(--glass-shadow)`,
  // Panes that turn in space, or hold fixed children, cannot carry a filter.
  still: () => "background:rgb(var(--glass-tint)/calc(var(--glass-density) + .16));box-shadow:var(--tw-ring-shadow,0 0 #0000),var(--glass-edge),var(--glass-shadow)",
  band: () => `background:rgb(var(--glass-tint)/var(--glass-density));${both("var(--glass-filter)")}`,
  // A bar whose menus open past its own edge: the filter sits on a layer behind
  // it, so the menus can still see, and blur, the page.
  sheet: (v) => `background:none;${/placed/.test(v) ? "" : "position:relative;"}isolation:isolate`,
  // A pane laid behind a loose group: a heading and the cards under it.
  panel: (v) => `${/placed/.test(v) ? "" : "position:relative;"}isolation:isolate`,
  // Small type on a small pane, often over the brightest part: a firmer sheet.
  chip: () => `background:rgb(var(--glass-tint)/${FIRMER});${both("var(--glass-filter)")};box-shadow:var(--tw-ring-shadow,0 0 #0000),var(--glass-edge),0 8px 20px -10px rgb(0 0 0/.4)`,
  popover: () => `background:rgb(var(--glass-tint)/calc(var(--glass-density)*.4 + .56));${both("var(--glass-filter)")};box-shadow:var(--tw-ring-shadow,0 0 #0000),var(--glass-edge),var(--glass-lifted)`,
  cover: () => `background:rgb(var(--glass-tint)/var(--glass-cover,.42));${both("blur(22px) saturate(150%)")}`,
  solid: () => "background:rgb(var(--glass-tint))",
  hover: (v) => `background-image:linear-gradient(${ink(v)} 0 0)`,
  step: (v) => (Math.abs(v) < 0.012 ? "background:none" : `background:${ink(v)}`),
  line: (v) => `border-color:${ink(v)}`,
  stroke: (v) => `stroke:${ink(v)}`,
  fill: (v) => `fill:${ink(v)}`,
  tint: (v) => `background:${v}`,
  // A dissolve into the old surface becomes a dissolve into blur.
  fade: (v) => `background:none;${both("blur(9px)")};-webkit-mask-image:linear-gradient(${v});mask-image:linear-gradient(${v})`,
  // A short line standing on the light gets a capsule. Nothing moves: the box
  // only shrinks to its own text, and only where that was measured to be safe.
  caption: (v) => `${/placed/.test(v) ? "" : "position:relative;"}isolation:isolate${/fit/.test(v) ? ";width:fit-content" : ""}${/centre/.test(v) ? ";margin-inline:auto" : /end/.test(v) ? ";margin-left:auto" : ""}`,
  milk: () => flip("light"),
  smoke: () => flip("dark"),
};
const ink = (v) => `rgb(${+v >= 0 ? "255 255 255" : "0 0 0"}/${Math.abs(+v)})`.replace("/0.", "/.");
/** A pane whose own paper differs from the stage carries its own material. */
const flip = (tone) => tone === "light"
  ? "--glass-tint:255 255 255;--glass-density:var(--glass-milk,.84);--glass-filter:blur(28px) saturate(170%) brightness(1.5);--glass-edge:inset 0 1px 0 #fff,inset 0 0 0 1px rgb(255 255 255/.5)"
  : "--glass-tint:12 12 16;--glass-density:var(--glass-smoke,.7);--glass-filter:blur(28px) saturate(170%) brightness(.55);--glass-edge:inset 0 1px 0 rgb(255 255 255/.3),inset 0 0 0 1px rgb(255 255 255/.1)";

export function parseGlassKey(key) {
  const [head, media = null] = key.split("@");
  const m = head.match(/^(?:(light|dark)\/)?([a-z]+)(!)?(?::(.+))?$/);
  if (!m || !Object.hasOwn(GLASS_ROLES, m[2])) throw new Error("Unknown Glass rule: " + key);
  return { tone: m[1] ?? "", role: m[2], firm: Boolean(m[3]), value: m[4] ?? null, media };
}
/** Shade behind a centred column of text; the light still shows on either side. */
const column = (half, veil) => {
  const at = (a, x) => `rgb(var(--glass-tint)/${a}) calc(50% ${x < 0 ? "-" : "+"} ${Math.abs(x)}px)`, thin = (veil * 0.28).toFixed(2), mid = (veil * 0.72).toFixed(2);
  return `linear-gradient(90deg,${[at(thin, -half - 280), at(mid, -half - 110), at("var(--glass-veil)", -half - 20), at("var(--glass-veil)", half + 20), at(mid, half + 110), at(thin, half + 280)].join(",")})`;
};
const ORDER = Object.keys(GLASS_ROLES);

export function glassCss(entry, pack) {
  const light = pack.lights[entry.light], pale = pack.lights[entry.pale];
  if (light?.scene !== "dark" || pale?.scene !== "light") throw new Error("Glass map names an unknown light");
  const vars = (name, tuned) => `--glass-light:url("${name.image}");--glass-tint:${name.tint};` + Object.entries(tuned ?? {}).filter(([k]) => k !== "ground").map(([k, v]) => (k === "column" ? `--glass-shade:${column(v, tuned.veil)};` : `--glass-${k}:${v};`)).join("");
  // The default tone is the component's own; the other arrives with its theme prop.
  const isLight = entry.tone === "light";
  const lightScope = `:is(${SCOPE}${LIGHT},${LIGHT} ${SCOPE}:not([data-dfa-tone]))`;
  // A component with one theme carries one light.
  const out = [pack.css.trim(), entry.themed || !isLight ? `${SCOPE}{${vars(light, entry.dark)}}` : "", entry.themed || isLight ? `${lightScope}{${vars(pale, entry.lightTone)}}` : ""].filter(Boolean);
  // Some components keep one look whatever the theme prop says; so does their glass.
  if (entry.fixed && !isLight) out.push(`${lightScope}{${pack.css.match(/\{([^}]*)\}/)[1].trim()};${vars(light, entry.dark)}}`);
  const rules = Object.entries(entry.rules).map(([key, selectors]) => ({ ...parseGlassKey(key), selectors }));
  rules.sort((a, b) => Number(Boolean(a.tone)) - Number(Boolean(b.tone)) || ORDER.indexOf(a.role) - ORDER.indexOf(b.role));
  // Resting paint first, then hover and focus, whatever their role.
  for (const state of [false, true]) for (const { tone, role, firm, value, media, selectors } of rules) {
    const chosen = selectors.filter((s) => /:(hover|active|focus)/.test(s) === state);
    if (!chosen.length) continue;
    let body = GLASS_ROLES[role](value);
    if (firm) body = body.replace(/^([\w-]+:[^;]+)/, "$1!important");
    let css = `:where(${chosen.join(",")})${within}${toneTail[tone]}{${body}}`;
    // A demo shorter than its window still sits in the middle of the light.
    if (role === "stage") for (const x of chosen) { const h = x.match(/\.min-h-\\\[(\d+)px\\\]/); if (h && x.includes(".items-center")) css += `:where(${x})${within}{min-height:max(${h[1]}px,100dvh)}`; }
    if (role === "caption") css += `:where(${chosen.join(",")})${within}${toneTail[tone]}:where(:not(:empty))::before{content:"";position:absolute;inset:-5px -11px;z-index:-1;border-radius:12px;pointer-events:none;background:rgb(var(--glass-tint)/${FIRMER});${both("var(--glass-filter)")};box-shadow:var(--glass-edge)}`;
    if (role === "sheet") css += `:where(${chosen.join(",")})${within}${toneTail[tone]}::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;pointer-events:none;background:rgb(var(--glass-tint)/var(--glass-density));${both("var(--glass-filter)")};box-shadow:var(--glass-edge)}`;
    if (role === "panel") css += `:where(${chosen.join(",")})${within}${toneTail[tone]}::before{content:"";position:absolute;inset:clamp(-32px,-2.4vw,-12px);z-index:-1;border-radius:28px;pointer-events:none;background:rgb(var(--glass-tint)/var(--glass-density));${both("var(--glass-filter)")};box-shadow:var(--glass-edge),var(--glass-shadow)}`;
    out.push(media ? `@media ${media}{${css}}` : css);
  }
  for (const tone of ["dark", "light"]) if (entry.ink?.[tone]) out.push(...inkCss(entry.ink[tone], within, toneTail[entry.themed ? tone : ""]));
  if (entry.extra) out.push(entry.extra);
  // A theme switch with a System setting follows the visitor's machine.
  if (entry.system) out.push(`@media (prefers-color-scheme:light){${out.filter((css) => css.includes(LIGHT)).join("\n").replaceAll(LIGHT, '[data-dfa-tone="system"]')}}`);
  return { css: out.join("\n"), isLight };
}
