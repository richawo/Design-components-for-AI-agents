/**
 * Runs inside a preview frame. Reads how a component paints itself and reports
 * the authored rule behind every neutral surface, with the part it plays:
 *
 *   stage    the full-viewport ground the component stands on
 *   pane     an outer surface: card, panel, bar
 *   chip     a small control standing on the stage
 *   popover  a surface that opens over others
 *   step     a neutral surface inside a pane (v: how far it lifts or sinks)
 *   cover    an inner surface that hides content passing underneath
 *   fade     a gradient that dissolves content into the old surface colour
 *   line     a hairline drawn in a solid neutral
 *   tint     a dark coloured fill inside a pane
 *   keep     high-contrast or coloured paint, left exactly as authored
 *
 * Self-contained: Playwright serialises it, so it must not close over anything.
 */
export function installGlassProbe() {
  const cv = document.createElement("canvas"); cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  const cache = new Map();
  const parse = (c) => {
    if (cache.has(c)) return cache.get(c);
    let out = null;
    if (c && c !== "none" && CSS.supports("color", c)) {
      cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1);
      const d = cx.getImageData(0, 0, 1, 1).data;
      out = d[3] ? [d[0], d[1], d[2], +(d[3] / 255).toFixed(3)] : [0, 0, 0, 0];
    }
    cache.set(c, out); return out;
  };
  const lum = (c) => (c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722) / 255;
  const chroma = (c) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
  const over = (c, b) => [0, 1, 2].map((i) => c[i] * c[3] + b[i] * (1 - c[3]));
  const neutral = (c) => chroma(c) <= (lum(c) < 0.2 ? 14 : 22);

  /* ---- every authored rule that paints ---- */
  const PROPS = { bg: ["background-color", "background"], image: ["background-image", "--tw-gradient-from", "--tw-gradient-to", "--tw-gradient-via"], line: ["border-color", "border-top-color", "border-right-color", "border-bottom-color", "border-left-color", "border-inline-color", "border-block-color", "border", "border-top", "border-right", "border-bottom", "border-left"], fill: ["fill"], stroke: ["stroke"] };
  let byClass, loose, order;
  const specificity = (s) => {
    const t = s.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, "").replace(/\\./g, "x");
    return (t.match(/#/g)?.length ?? 0) * 100 + (t.match(/\.[\w-]|\[|:(?!:)[\w-]/g)?.length ?? 0) * 10 + (t.match(/(^|[\s>+~(])[a-z]/g)?.length ?? 0);
  };
  const unescape = (s) => s.replace(/\\([0-9a-f]{1,6}) ?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, "$1");
  const lastClasses = (sel) => {
    // Class names on the subject of the selector.
    let depth = 0, start = 0;
    for (let i = 0; i < sel.length; i++) { const ch = sel[i]; if (ch === "\\") { i++; continue; } if (ch === "(" || ch === "[") depth++; else if (ch === ")" || ch === "]") depth--; else if (!depth && /[\s>+~]/.test(ch)) start = i + 1; }
    return [...sel.slice(start).matchAll(/\.((?:\\.|[\w-])+)/g)].map((m) => unescape(m[1]));
  };
  const split = (s) => { const out = []; let d = 0, at = 0; for (let i = 0; i < s.length; i++) { if (s[i] === "\\") { i++; continue; } if ("([".includes(s[i])) d++; else if (")]".includes(s[i])) d--; else if (s[i] === "," && !d) { out.push(s.slice(at, i).trim()); at = i + 1; } } out.push(s.slice(at).trim()); return out; };
  const index = () => {
    byClass = new Map(); loose = []; order = 0;
    const visit = (rules, media, layered, parent) => {
      for (const rule of rules) {
        if (rule instanceof CSSMediaRule) visit(rule.cssRules, media ? media + " and " + rule.conditionText : rule.conditionText, layered, parent);
        else if (rule instanceof CSSStyleRule) {
          const sel = parent ? rule.selectorText.replaceAll("&", ":is(" + parent + ")") : rule.selectorText;
          const paints = {};
          for (const [kind, names] of Object.entries(PROPS)) for (const name of names) { const v = rule.style.getPropertyValue(name); if (v) (paints[kind] ??= {})[name] = v; }
          order++;
          if (Object.keys(paints).length && !/::|data-demo|data-dfa/.test(sel)) for (const one of split(sel)) {
            const record = { sel: one, base: one.replace(/:(?:hover|active|focus-visible|focus-within|focus)(?![\w-])/g, ""), media: media || null, layered, order, spec: specificity(one), paints };
            record.state = record.base !== one;
            const names = lastClasses(one);
            if (names.length) for (const n of names) { if (!byClass.has(n)) byClass.set(n, []); byClass.get(n).push(record); }
            else loose.push(record);
          }
          if (rule.cssRules?.length) visit(rule.cssRules, media, layered, sel);
        } else if (rule.cssRules) visit(rule.cssRules, media, layered || (typeof CSSLayerBlockRule !== "undefined" && rule instanceof CSSLayerBlockRule), parent);
      }
    };
    for (const sheet of document.styleSheets) { try { visit(sheet.cssRules, "", false, ""); } catch { /* cross-origin */ } }
  };
  const matches = (el, s) => { try { return el.matches(s); } catch { return false; } };
  const candidates = (el) => { const set = new Set(loose); for (const n of el.classList) for (const r of byClass.get(n) ?? []) set.add(r); return set; };
  const winner = (el, kind) => {
    let best = null;
    for (const r of candidates(el)) {
      if (!r.paints[kind] || r.media && !matchMedia(r.media).matches || !matches(el, r.sel)) continue;
      if (kind === "bg" && r.paints.bg.background && !r.paints.bg["background-color"] && /^(none|transparent)$/.test(r.paints.bg.background)) continue;
      if (!best || (best.layered && !r.layered) || (best.layered === r.layered && (r.spec > best.spec || (r.spec === best.spec && r.order > best.order)))) best = r;
    }
    return best;
  };
  const resolve = (value, cs, depth = 0) => {
    if (depth > 6 || !value.includes("var(")) return value;
    return resolve(value.replace(/var\(\s*(--[\w-]+)\s*(?:,((?:[^()]|\([^()]*\))*))?\)/g, (_, n, f) => cs.getPropertyValue(n).trim() || f || "transparent"), cs, depth + 1);
  };
  const esc = (s) => CSS.escape(s);
  const address = (el) => {
    // For paint that comes from an inline style, or has no class of its own.
    const own = [...el.classList].filter((c) => !/^(group|peer)(\/|$)/.test(c));
    if (own.length) return "." + own.map(esc).join(".");
    for (const a of ["role", "data-slot", "aria-label"]) if (el.hasAttribute(a)) return el.localName + "[" + a + "=" + JSON.stringify(el.getAttribute(a)) + "]";
    const parent = el.parentElement;
    if (!parent || parent.hasAttribute("data-preview-slug")) return "[data-preview-slug] > " + el.localName;
    const i = [...parent.children].indexOf(el) + 1;
    return address(parent) + " > " + el.localName + ":nth-child(" + i + ")";
  };

  const records = new Map(), texts = new Map(), seen = new Set();
  let run = "dark", moment = 0;
  const add = (o) => {
    const id = [run, o.prop, o.key, o.media ?? "", o.role, o.v ?? "", o.tone, o.sig].join("|");
    const had = records.get(id);
    if (had) { had.n++; had.area = Math.max(had.area, o.area); return; }
    records.set(id, { run, moment, n: 1, ...o });
  };

  /** Anything painted under this element that is not one of its ancestors. */
  const hides = (el, r) => {
    if (r.width < 8 || r.height < 8) return false;
    for (const [fx, fy] of [[0.5, 0.5], [0.12, 0.5], [0.88, 0.5], [0.5, 0.15], [0.5, 0.85]]) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const stack = document.elementsFromPoint(x, y), at = stack.findIndex((n) => n === el);
      if (at < 0) continue;
      for (const n of stack.slice(at + 1)) {
        if (n.contains(el)) { continue; }
        const cs = getComputedStyle(n);
        if (cs.visibility === "hidden" || cs.opacity === "0") continue;
        if ([...n.childNodes].some((c) => c.nodeType === 3 && c.data.trim()) || /^(img|video|canvas|svg|path|input)$/i.test(n.localName) || (parse(cs.backgroundColor)?.[3] ?? 0) > 0.3) return true;
      }
    }
    return false;
  };
  const stops = (image) => (image.match(/(?:rgba?|oklch|oklab|lab|lch|hsla?|color(?:-mix)?)\((?:[^()]|\([^()]*\))*\)|#[\da-f]{3,8}\b|\btransparent\b/gi) ?? []).map((c) => (c === "transparent" ? [0, 0, 0, 0] : parse(c))).filter(Boolean);

  const lift = (s, b) => { // Signed alpha: white over the ground, or black over it.
    const S = (s[0] + s[1] + s[2]) / 3, B = (b[0] + b[1] + b[2]) / 3;
    return +(S >= B ? (S - B) / Math.max(1, 255 - B) : -(B - S) / Math.max(1, B)).toFixed(3);
  };

  const walk = (el, ctx) => {
    if (el.nodeType !== 1 || /^(SCRIPT|STYLE|LINK|NEXTJS-PORTAL|TEMPLATE|NOSCRIPT)$/.test(el.tagName) || el.classList.contains("dfa-cursor")) return;
    const cs = getComputedStyle(el);
    if (cs.display === "none") return;
    if (cs.display === "contents") { for (const k of el.children) walk(k, ctx); return; }
    const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight, area = Math.round(r.width * r.height);
    const sig = [...el.classList].join(" ") || address(el);
    const isSvg = el.namespaceURI === "http://www.w3.org/2000/svg";
    const base = { sig, tag: el.localName, w: Math.round(r.width), h: Math.round(r.height), area, tone: ctx.tone, level: ctx.level, under: ctx.paneSig ?? "" };
    if (isSvg) {
      if (el.localName === "text" || el.localName === "tspan") { note(el, cs, r, ctx, true); }
      else if (el.localName !== "svg" && ctx.level !== "keep" && (el.ownerSVGElement?.getBoundingClientRect().width ?? 0) > 80) for (const prop of ["fill", "stroke"]) {
        const c = parse(cs[prop]); if (!c || c[3] < 0.55 || !neutral(c) || cs[prop + "Opacity"] < 0.3) continue;
        const d = Math.abs(lum(over(c, ctx.base)) - lum(ctx.base));
        if (d > 0.22 || prop === "stroke" && !(parseFloat(cs.strokeWidth) > 0)) continue;
        const attr = el.getAttribute(prop), w = winner(el, prop);
        const inline = el.style.getPropertyValue(prop);
        const key = inline ? "" : w ? w.sel : attr ? `[${prop}="${attr}"]` : "";
        if (key) add({ ...base, prop, key, media: w?.media ?? null, role: "line", v: lift(over(c, ctx.base), ctx.base), color: c });
      }
      for (const k of el.children) walk(k, ctx);
      return;
    }
    if (/^(IMG|VIDEO|CANVAS|PICTURE|IFRAME)$/.test(el.tagName)) { if (ctx.level === "stage" && r.width >= W * 0.9 && r.height >= H * 0.75) full.add(el.localName); return; }

    const c = parse(cs.backgroundColor) ?? [0, 0, 0, 0];
    const hasUrl = /url\(/.test(cs.backgroundImage), grad = !hasUrl && /gradient\(/.test(cs.backgroundImage) ? stops(cs.backgroundImage) : [];
    const fixed = /absolute|fixed|sticky/.test(cs.position);
    // The ground: edge to edge, square, and either tall or the only thing there.
    const square = !(parseFloat(cs.borderTopLeftRadius) > 0) && !(parseFloat(cs.borderLeftWidth) > 0 && parseFloat(cs.borderRightWidth) > 0);
    const full100 = square && r.width >= W * (ctx.ground ? 0.985 : 0.94) && (r.height >= H * 0.8 || Boolean(ctx.only) && r.height >= 260);
    const interactive = /^(button|a|input|select|textarea|summary|label)$/.test(el.localName) || /^(button|tab|switch|radio|checkbox|option|menuitem.*|slider|link)$/.test(el.getAttribute("role") ?? "");
    const popRole = /^(menu|listbox|dialog|alertdialog|tooltip)$/.test(el.getAttribute("role") ?? "") || el.localName === "dialog" || el.hasAttribute("popover");
    const sides = ["Top", "Right", "Bottom", "Left"].filter((s) => parseFloat(cs["border" + s + "Width"]) > 0 && cs["border" + s + "Style"] !== "none" && (parse(cs["border" + s + "Color"])?.[3] ?? 0) > 0.03);
    const shadow = cs.boxShadow !== "none" && stops(cs.boxShadow).some((s) => s[3] > 0.02);
    const radius = parseFloat(cs.borderTopLeftRadius) || 0;
    const inlineBg = el.style.backgroundColor || el.style.background;
    const where = (kind, inline) => { const w = winner(el, kind); return inline || !w ? { key: address(el), media: null, inline: Boolean(inline) } : { key: w.sel, media: w.media, inline: false }; };
    const flags = { pos: cs.position, r: radius, z: cs.zIndex, sides: sides.length, shadow, d3: cs.transformStyle === "preserve-3d", interactive, ring: /0px 0px 0px [1-9]/.test(cs.boxShadow), clip: cs.overflow !== "visible", trans: cs.transitionProperty };
    let next = ctx;
    // A colour in the middle of a transition belongs to no authored rule.
    const settled = (prop, at) => {
      if (at.inline || at.media === undefined || prop !== "bg") return true;
      const w = winner(el, "bg"); if (!w) return true;
      const want = parse(resolve(w.paints.bg["background-color"] || w.paints.bg.background, cs).trim());
      return !want || want.every((n, i) => Math.abs(n - c[i]) <= (i === 3 ? 0.03 : 4));
    };
    const emit = (role, v, prop = "bg", extra = {}) => settled(prop, where(prop, prop === "bg" ? inlineBg : false)) && add({ ...base, prop, role, v, color: c, ...where(prop, prop === "bg" ? inlineBg : el.style.backgroundImage || /gradient/.test(el.style.background)), ...flags, ...extra });

    // Opaque gradients count as a surface in their mean colour.
    const solidGrad = grad.length > 1 && grad.every((g) => g[3] > 0.9 && neutral(g));
    let paint = c;
    if (solidGrad && c[3] < 0.9) paint = [0, 1, 2].map((i) => grad.reduce((a, g) => a + g[i], 0) / grad.length).concat(1);
    const S = over(paint, ctx.base), dl = Math.abs(lum(S) - lum(ctx.base)), same = (lum(S) < 0.5) === (ctx.tone === "dark");
    const fadeTo = grad.length > 1 && grad.some((g) => g[3] < 0.1) && grad.some((g) => g[3] > 0.55) && grad.filter((g) => g[3] > 0.3).every((g) => neutral(g) && Math.abs(lum(g) - lum(ctx.base)) < 0.07);

    if (ctx.level === "keep") { if (paint[3] > 0.5 && neutral(paint)) emit("keep"); }
    else if (hasUrl) { next = { ...ctx, level: "keep", base: S }; if (full100 && ctx.level === "stage") full.add("photo"); }
    else if (fadeTo) {
      const strong = grad[0][3] > grad.at(-1)[3] ? "start" : "end";
      const m = cs.backgroundImage.match(/linear-gradient\(([^,]*?(?:deg|to [a-z ]+)),/);
      emit("fade", null, "image", { dir: (m?.[1] ?? "to bottom") + "|" + strong });
    }
    else if (paint[3] > 0.02) {
      const isNeutral = neutral(paint), hidden = paint[3] > 0.5 && (fixed || cs.zIndex !== "auto") && hides(el, r);
      if (ctx.level === "stage" && full100 && !hidden && isNeutral && !popRole) {
        if (paint[3] > 0.5) { emit("stage", null, solidGrad && c[3] < 0.9 ? "image" : "bg", { nested: Boolean(ctx.ground) }); next = { ...ctx, base: S, tone: lum(S) < 0.5 ? "dark" : "light", ground: true, only: false }; }
        else next = { ...ctx, base: S };
      }
      else if (full100 && hidden && paint[3] < 0.97 && !popRole) emit("keep", null, "bg", { scrim: true });
      else if (!isNeutral) {
        if (ctx.level === "pane" && same && paint[3] > 0.55 && lum(S) < 0.24 && ctx.tone === "dark") {
          // The same colour as a film: thin enough to keep the glass, identical over the old surface.
          const p = [0, 1, 2].map((i) => S[i]), g = ctx.base, a = Math.min(1, Math.max(0.1, ...p.map((n, i) => (n > g[i] ? (n - g[i]) / (255 - g[i]) : (g[i] - n) / Math.max(1, g[i])))) * 1.15);
          emit("tint", null, "bg", { tint: `rgb(${p.map((n, i) => Math.round(Math.min(255, Math.max(0, (n - g[i] * (1 - a)) / a)))).join(" ")}/${a.toFixed(2)})` }); next = { ...ctx, base: S }; }
        else if (paint[3] > 0.55) { next = { ...ctx, level: "keep", base: S }; }
        else next = { ...ctx, base: S };
      }
      else if (ctx.level === "stage") {
        const big = r.width > 90 && r.height > 40;
        const button = interactive && r.height <= 72 || r.height <= 40;
        if (!same && dl > 0.4 && (button || !el.querySelector("p,h1,h2,h3,span,div,button"))) { emit("keep"); next = { ...ctx, level: "keep", base: S }; }
        else if (paint[3] < 0.55 && dl < 0.012 && !sides.length && !shadow) next = { ...ctx, base: S };
        else {
          const role = hidden && (popRole || shadow || fixed) ? "popover" : big && !(interactive && r.height <= 60) ? "pane" : r.width < 10 || r.height < 10 ? "step" : "chip";
          const tone = lum(S) < 0.5 ? "dark" : "light";
          emit(role, role === "step" ? lift(S, ctx.base) : null, solidGrad && c[3] < 0.9 ? "image" : "bg", { flip: tone !== ctx.tone, wash: paint[3] < 0.55 });
          if (role !== "step") next = { ...ctx, level: "pane", base: S, tone, paneSig: sig, pane: el };
          else next = { ...ctx, base: S };
        }
      }
      else { // inside a pane
        if (paint[3] <= 0.55) next = { ...ctx, base: S };
        else if (!same || dl > 0.3) { emit("keep"); next = { ...ctx, level: "keep", base: S }; }
        else {
          const pop = (popRole || (fixed && (shadow || +cs.zIndex >= 10))) && r.width >= 90 && r.height >= 44 && (hidden || popRole);
          const v = lift(S, ctx.base);
          if (pop) { emit("popover"); next = { ...ctx, base: S, paneSig: sig }; }
          else if (hidden || cs.position === "sticky") { emit("cover", v); next = { ...ctx, base: S }; }
          else { emit("step", v, solidGrad && c[3] < 0.9 ? "image" : "bg"); next = { ...ctx, base: S }; }
        }
      }
    }
    else if (ctx.level === "stage" && !full100 && (sides.length >= 3 || shadow) && r.width > 90 && r.height > 40 && !/dashed|dotted/.test(cs.borderTopStyle)) {
      emit(interactive && r.height <= 60 ? "chip" : "pane", null, "bg", { hollow: true }); next = { ...ctx, level: "pane", paneSig: sig, pane: el };
    }

    if (sides.length && ctx.level !== "keep") {
      const b = parse(cs["border" + sides[0] + "Color"]);
      const B = over(b, next.base);
      if (b[3] > 0.55 && neutral(b) && Math.abs(lum(B) - lum(next.base)) < 0.3) {
        const inline = el.style.borderColor || el.style.border || el.style["border" + sides[0] + "Color"] || el.style["border" + sides[0]];
        add({ ...base, prop: "line", role: "line", v: lift(B, next.base), color: b, ...where("line", inline), ...flags });
      }
    }
    // Hover and focus paint, resolved against the same ground.
    if (ctx.level !== "keep") for (const rule of candidates(el)) {
      if (!rule.state || rule.media && /max-width|min-width/.test(rule.media) && !matchMedia(rule.media).matches || !matches(el, rule.base)) continue;
      for (const kind of ["bg", "line"]) {
        const d = rule.paints[kind]; if (!d) continue;
        const raw = Object.values(d)[0], col = parse(resolve(raw, cs).trim()); if (!col || col[3] <= 0.55 || !neutral(col)) continue;
        const surface = next.level === "pane" && ctx.level === "stage";
        const g = kind === "line" ? next.base : ctx.base, T = over(col, g), far = Math.abs(lum(T) - lum(g));
        const own = lum(S) < 0.5 === (ctx.tone === "dark");
        const role = !own && paint[3] > 0.5 || far > 0.3 ? "keep" : kind === "line" ? "line" : surface ? "paneState" : "step";
        add({ ...base, prop: kind, key: rule.sel, media: rule.media, role, v: lift(T, surface && kind === "bg" ? S : g), color: col, state: true });
      }
    }
    if ([...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || /^(INPUT|TEXTAREA)$/.test(el.tagName)) note(el, cs, r, next, false);
    if (next.only && [...el.children].filter((k) => !/^(STYLE|SCRIPT)$/.test(k.tagName)).length !== 1) next = { ...next, only: false };
    for (const k of el.children) walk(k, next);
  };

  /** Text on the open stage, and how quiet the text on each pane is. */
  const note = (el, cs, r, ctx, svg) => {
    if (r.width < 2 || r.height < 2 || cs.visibility === "hidden") return;
    const c = parse(svg ? cs.fill : cs.color); if (!c || c[3] < 0.05) return;
    let alpha = c[3]; for (let p = el; p && p !== document.body; p = p.parentElement) alpha *= +getComputedStyle(p).opacity;
    if (alpha < 0.08) return;
    const id = [run, ctx.level, ctx.paneSig ?? "", c.join(","), address(el)].join("|");
    if (texts.has(id)) return;
    texts.set(id, { run, moment, level: ctx.level, pane: ctx.paneSig ?? "", color: over(c, ctx.base).map(Math.round), base: ctx.base.map(Math.round), tone: ctx.tone, at: address(el), fs: parseFloat(cs.fontSize), fw: +cs.fontWeight, rect: [r.left, r.top, r.width, r.height].map(Math.round), text: (el.textContent || el.placeholder || "").trim().slice(0, 40) });
  };

  const full = new Set();
  let lastMark = "";
  window.__glass = {
    index,
    mark: () => { let h = 0; const s = document.body.innerHTML; for (let i = 0; i < s.length; i += 3) h = (h * 31 + s.charCodeAt(i)) | 0; return h + ":" + s.length; },
    sample(name, tone, force) {
      const m = name + this.mark(); if (m === lastMark && !force) return false; lastMark = m;
      if (run !== name) moment = 0; run = name; moment++;
      const root = document.querySelector("[data-preview-slug]");
      const device = root.querySelector("[data-preview-device]");
      const ground = tone === "dark" ? [0, 0, 0] : [255, 255, 255];
      const start = { level: "stage", base: ground, tone, only: true };
      for (const k of (device ?? root).children) walk(k, start);
      for (const k of document.body.children) if (!k.contains(root) && k !== root && !/^(SCRIPT|NEXTJS-PORTAL|STYLE)$/.test(k.tagName)) walk(k, start);
      return true;
    },
    tokens(list) {
      const cs = getComputedStyle(document.querySelector("[data-preview-slug] *") ?? document.body), out = [];
      for (const t of list) for (const rule of byClass.get(t) ?? []) for (const kind of ["bg", "line"]) {
        const d = rule.paints[kind]; if (!d) continue;
        const col = parse(resolve(Object.values(d)[0], cs).trim());
        if (col && col[3] > 0.55 && neutral(col)) out.push({ token: t, key: rule.sel, media: rule.media, prop: kind, color: col });
      }
      return out;
    },
    /** The other theme's colour for every rule already met, without replaying the demo. */
    twins(name) {
      const cs = getComputedStyle(document.querySelector("[data-preview-slug] [style*='--']") ?? document.querySelector("[data-preview-slug] *")), out = [], done = new Set();
      const rules = new Map(); for (const list of [loose, ...byClass.values()]) for (const r of list) rules.set(r.sel + "|" + (r.media ?? ""), r);
      for (const r of records.values()) {
        const id = r.prop + "|" + r.key + "|" + (r.media ?? ""); if (r.run !== name || done.has(id)) continue; done.add(id);
        const rule = rules.get(r.key + "|" + (r.media ?? "")), d = rule?.paints[r.prop]; if (!d) continue;
        const col = parse(resolve(Object.values(d)[0], cs).trim()); if (col) out.push({ prop: r.prop, key: r.key, media: r.media ?? null, color: col });
      }
      return out;
    },
    result: () => ({ records: [...records.values()], texts: [...texts.values()], full: [...full] }),
  };
  index();
}
