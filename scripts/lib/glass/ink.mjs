/**
 * Text on glass. The panes let the light through, so quiet text has to be a
 * little stronger than it was on flat black or white. Each colour is moved just
 * far enough towards white (or black) to read on its pane, and stays below the
 * colours that were stronger to begin with. Primary text and accents that
 * already read are left as authored.
 */
import { contrast, luminance } from "./tune.mjs";

/** Runs in the preview. Every authored text colour, resolved in the current theme. */
export function readInks(code) {
  const cv = document.createElement("canvas"); cv.width = cv.height = 1; const cx = cv.getContext("2d", { willReadFrequently: true });
  const parse = (c) => { if (!c || !CSS.supports("color", c) || /^(inherit|currentcolor|unset|initial)$/i.test(c)) return null; cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return d[3] ? [d[0], d[1], d[2], +(d[3] / 255).toFixed(3)] : null; };
  const root = document.querySelector("[data-preview-slug]"), all = [...root.querySelectorAll("*")];
  const unescape = (s) => s.replace(/\\([0-9a-f]{1,6}) ?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, "$1");
  const split = (s) => { const out = []; let d = 0, at = 0; for (let i = 0; i < s.length; i++) { if (s[i] === "\\") { i++; continue; } if ("([".includes(s[i])) d++; else if (")]".includes(s[i])) d--; else if (s[i] === "," && !d) { out.push(s.slice(at, i).trim()); at = i + 1; } } out.push(s.slice(at).trim()); return out; };
  const homes = new Map(), home = (name) => { if (!homes.has(name)) homes.set(name, all.find((el) => getComputedStyle(el).getPropertyValue(name).trim()) ?? null); return homes.get(name); };
  const resolve = (value, depth = 0) => (depth > 6 || !value.includes("var(") ? value : resolve(value.replace(/var\(\s*(--[\w-]+)\s*(?:,((?:[^()]|\([^()]*\))*))?\)/g, (_, n, f) => { const h = home(n); return h && getComputedStyle(h).getPropertyValue(n).trim() || f || "transparent"; }), depth + 1));
  const rules = [], defs = {}; let order = 0;
  const visit = (list, media, parent) => {
    for (const rule of list) {
      if (rule instanceof CSSMediaRule) visit(rule.cssRules, media ? media + " and " + rule.conditionText : rule.conditionText, parent);
      else if (rule instanceof CSSStyleRule) {
        const text = parent ? rule.selectorText.replaceAll("&", ":is(" + parent + ")") : rule.selectorText; order++;
        for (const prop of ["color", "fill"]) {
          const raw = rule.style.getPropertyValue(prop); if (!raw || /data-demo|data-dfa|data-preview/.test(text)) continue;
          for (const sel of split(text)) {
            const names = [...sel.matchAll(/\.((?:\\.|[\w-])+)/g)].map((m) => unescape(m[1]));
            if (!names.length || !names.some((n) => code.includes(n))) continue;
            rules.push({ sel, media: media || null, prop, raw, firm: rule.style.getPropertyPriority(prop) === "important", color: parse(resolve(raw).trim()), order, container: false });
          }
        }
        for (const name of rule.style) if (name.startsWith("--") && !name.startsWith("--tw") && code.includes(name)) (defs[name] ??= []).push(text);
        if (rule.cssRules?.length) visit(rule.cssRules, media, text);
      } else if (rule.cssRules) { const container = typeof CSSContainerRule !== "undefined" && rule instanceof CSSContainerRule, from = rules.length; visit(rule.cssRules, media, parent); if (container) for (const r of rules.slice(from)) r.container = rule.conditionText; }
    }
  };
  for (const sheet of document.styleSheets) { try { visit(sheet.cssRules, "", ""); } catch { /* cross-origin */ } }
  const vars = {};
  for (const el of all) for (const name of el.style) if (name.startsWith("--") && !(name in vars)) { const c = parse(resolve(el.style.getPropertyValue(name)).trim()); if (c) vars[name] = { color: c, inline: true }; }
  for (const [name, where] of Object.entries(defs)) if (!(name in vars) && home(name)) { const c = parse(resolve(`var(${name})`).trim()); if (c) vars[name] = { color: c, where: [...new Set(where)] }; }
  // Variables that also paint surfaces must keep their value.
  const painted = new Set(); for (const m of code.matchAll(/(?:\bbg|\bfrom|\bto|\bvia)-(?:\[var\(|\()(--[\w-]+)|(?:background(?:Color)?|background-color):\s*["'`]?[^;,}\n]*?var\((--[\w-]+)/g)) painted.add(m[1] ?? m[2]);
  return { rules, vars, painted: [...painted] };
}

const mix = (c, end, t) => c.map((v) => v + (end - v) * t);
const chroma = (c) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
/** The colour that reads on this ground, or null when the authored one already does. */
export function readable(color, tone, ground, plain, solid) {
  const dark = tone === "dark", a = color[3] ?? 1, flat = color.slice(0, 3).map((v, i) => v * a + plain[i] * (1 - a)), L = luminance(flat);
  // Text of the opposite polarity belongs to a white button or a dark chip.
  if (dark ? L < 0.06 : L > 0.5) return null;
  const was = contrast(flat, plain), at = (c) => { const x = luminance(c); return (Math.max(x, ground) + 0.05) / (Math.min(x, ground) + 0.05); };
  // The strongest text is as strong as it gets: the pane makes room for it.
  if (dark ? L > 0.8 : L < 0.03) return a < 0.999 && !solid ? flat.map(Math.round) : null;
  const want = chroma(color) > 40 ? 5 : Math.max(5, Math.min(was * 0.72, 6.4));
  if (at(flat) >= want) return a < 0.999 && !solid ? flat.map(Math.round) : null;
  // A faded variable is only faded less, so it still follows a tile that swaps it.
  if (solid) { for (let n = Math.ceil(a * 100); n <= 100; n++) if (at(solid.slice(0, 3).map((v, i) => (v * n) / 100 + plain[i] * (1 - n / 100))) >= want) return n; if (at(solid) >= 4.5) return 100; }
  for (let t = 0.02; t <= 1; t += 0.02) { const c = mix(flat, dark ? 255 : 0, t); if (at(c) >= want) return c.map(Math.round); }
  return dark ? [255, 255, 255] : [0, 0, 0];
}
const LITERAL = /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b|rgba?\([^()]*\)/gi;
const parseLiteral = (s) => {
  if (s[0] === "#") { const h = s.slice(1), f = h.length < 6 ? [...h].map((x) => x + x).join("") : h; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)).concat(f.length === 8 ? +(parseInt(f.slice(6), 16) / 255).toFixed(3) : 1); }
  const n = s.match(/[\d.]+%?/g)?.map((x) => (x.endsWith("%") ? parseFloat(x) / 100 : +x)); return n?.length >= 3 && n.every(Number.isFinite) ? [n[0], n[1], n[2], n[3] ?? 1] : null;
};
const css = (c) => "#" + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const dom = (c) => (c[3] < 1 ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${c[3]})` : `rgb(${c[0]}, ${c[1]}, ${c[2]})`);

/**
 * Declarations for one theme. `islands` are colours met on a surface of the
 * other polarity (a white card on a dark page), which must not move. `marks`
 * are colours that were measured on a brighter or darker ground than the pane's.
 */
export function inksFor({ inks, code, tone, ground, islands = [], marks = [] }) {
  const plain = tone === "dark" ? [12, 12, 15] : [255, 255, 255], out = { vars: {}, rules: [], text: {} };
  const near = (a, b) => [0, 1, 2].every((i) => Math.abs(a[i] - b[i]) <= 4);
  const flat = (c) => c.slice(0, 3).map((v, i) => v * c[3] + plain[i] * (1 - c[3]));
  const held = (c) => islands.some((i) => near(i, flat(c)));
  const under = (c) => marks.find((m) => near(m.color, flat(c)))?.ground ?? ground;
  const moved = (c, solid) => (c && !held(c) ? readable(c, tone, under(c), plain, solid) : null);
  const usedAsText = new Set(inks.rules.map((r) => r.raw.match(/^var\((--[\w-]+)\)$/)?.[1]).filter(Boolean));
  for (const m of code.matchAll(/\b(?:color|fill)\s*[:=]\s*\{?["'`]var\((--[\w-]+)\)/g)) usedAsText.add(m[1]);
  for (const m of code.matchAll(/["'`]var\((--[\w-]*(?:muted|faint|quiet|sub|dim|soft|ink\d?|text)[\w-]*)\)["'`]/g)) usedAsText.add(m[1]);
  const byVar = new Set();
  for (const name of usedAsText) {
    // A variable that was measured short on the pane moves, even if a paper island happens to share its colour.
    const v = inks.vars[name], short = v && marks.some((m) => near(m.color, flat(v.color))), c = v && (short ? readable(v.color, tone, under(v.color), plain) : moved(v.color)); if (!c) continue;
    // An accent also paints dots and bars, so only its use as text changes.
    if (chroma(v.color) > 40 || inks.painted.includes(name)) { out.text[`var(${name})`] = [`var(${name})`, css(c)]; continue; }
    out.vars[name] = { value: css(c), ...(v.inline ? {} : { where: v.where }) }; byVar.add(name);
  }
  // Everything else is restated class by class. Restating one colour outranks the
  // utilities, so its hover and state variants have to come along in order.
  const mine = (r) => r.color && [...r.sel.matchAll(/\.((?:\\.|[\w-])+)/g)].map((m) => m[1].replace(/\\([0-9a-f]{1,6}) ?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, "$1")).filter((n) => !/^(group|peer)(\/|$)/.test(n)).every((n) => code.includes(n));
  const last = new Map(); for (const r of inks.rules) last.set(r.prop + r.sel + r.media, r);
  const rows = [...last.values()].filter((r) => mine(r) && !r.container && (r.prop === "color" || /text|tspan/.test(r.sel) || /fill-/.test(r.sel))).map((r) => {
    const pure = r.raw.match(/^var\((--[\w-]+)\)$/)?.[1], faded = r.raw.match(/^color-mix\(in oklab, var\((--[\w-]+)\) [\d.]+%, transparent\)$/)?.[1], base = faded && inks.vars[faded]?.color;
    const c = pure && byVar.has(pure) ? null : moved(r.color, base && base[3] === 1 ? base : undefined), mixed = (n) => `color-mix(in oklab,var(${faded}) ${n}%,transparent)`;
    return { ...r, to: typeof c === "number" ? mixed(c) : c ? css(c) : null, ...(faded && { raw: r.raw.replace(/, /g, ",") }) };
  });
  // A part drawn in Tailwind's white can be turned to ink by a parent that swaps the token.
  const follows = (raw) => [...raw.matchAll(/var\((--[\w-]+)/g)].some(([, name]) => !name.startsWith("--color-") || code.includes(`[${name}:`));
  for (const prop of ["color", "fill"]) if (rows.some((r) => r.prop === prop && r.to)) for (const r of rows) if (r.prop === prop && (r.to || prop === "color")) out.rules.push([r.sel, prop + ":" + (r.to ?? (follows(r.raw) ? r.raw : r.color[3] < 1 ? `rgb(${r.color.slice(0, 3).join(" ")}/${r.color[3]})` : css(r.color))) + (r.firm ? "!important" : ""), r.media]);
  // Colours handed to style attributes and drawn labels.
  if (/\b(?:color|fill)\s*[:=]/.test(code)) for (const literal of new Set(code.replace(/\[[^\]\s]*\]/g, "").match(LITERAL) ?? [])) {
    const c = parseLiteral(literal); if (!c || chroma(c) > 40) continue;
    const to = moved(c); if (to) out.text[literal] = [dom(c), css(to)];
  }
  // Status colours reach the page by many routes. One that was measured short is
  // lifted wherever it is written as a colour: by variable, or as it was computed.
  for (const m of marks) {
    const to = readable([...m.color, 1], tone, m.ground, plain); if (!to || held([...m.color, 1])) continue;
    for (const [name, v] of Object.entries(inks.vars)) if (!byVar.has(name) && near(m.color, flat(v.color))) out.text[`var(${name})`] ??= [`var(${name})`, css(to)];
    if (chroma(m.color) > 40) out.text[css(m.color)] ??= [dom([...m.color, 1]), css(to)];
  }
  return out;
}

/** The stylesheet for one theme's inks; `within` and `tail` scope it like every other rule. */
export function inkCss(inks, within, tail) {
  const out = [];
  for (const [name, { value, where }] of Object.entries(inks.vars ?? {})) out.push(`:where(${where ? where.join(",") : `[style*="${name}:"]`})${within}${tail}{${name}:${value}!important}`);
  for (const [sel, body, media] of inks.rules ?? []) {
    const m = sel.match(/^(.*?)(::[\w-]+(?:\([^)]*\))?)$/), rule = `:where(${m ? m[1] : sel})${within}${tail}${m ? m[2] : ""}{${body}}`;
    out.push(media ? `@media ${media}{${rule}}` : rule);
  }
  for (const [literal, [seen, to]] of Object.entries(inks.text ?? {})) {
    const at = (prop) => [`${prop}: ${seen}`, `${prop}:${literal}`].flatMap((v) => [`[style^="${v}"]`, `[style*="; ${v}"]`, `[style*=";${v}"]`]).join(",");
    out.push(`:where(${at("color")})${within}${tail}{color:${to}!important}:where(text,tspan):where([fill="${literal}"],${at("fill")})${within}${tail}{fill:${to}!important}`);
  }
  return out;
}
