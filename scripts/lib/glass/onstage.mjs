/**
 * Runs inside a preview wearing Glass. Finds text that stands on the light with
 * no pane under it, and works out which short lines can take a small capsule
 * without moving a pixel of layout. Self-contained: Playwright serialises it.
 */
export function readOnStage() {
  const cv = document.createElement("canvas"); cv.width = cv.height = 1; const cx = cv.getContext("2d", { willReadFrequently: true });
  const parse = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const esc = (s) => CSS.escape(s), root = document.querySelector("[data-preview-slug]");
  const paints = (el) => { const cs = getComputedStyle(el); return cs.backdropFilter !== "none" || parse(cs.backgroundColor)[3] > 0.4 || /gradient|url/.test(cs.backgroundImage) || /^(IMG|VIDEO|CANVAS|PICTURE)$/.test(el.tagName); };
  const direct = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || /^(INPUT|TEXTAREA)$/.test(el.tagName);
  const shown = (el) => { for (let p = el; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < 0.05) return false; } const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 4; };
  const bare = (el) => {
    for (let p = el; p && p !== root; p = p.parentElement) if (paints(p)) return false;
    const r = el.getBoundingClientRect(), x = r.left + Math.min(r.width / 2, 30), y = r.top + r.height / 2;
    if (x > 0 && y > 0 && x < innerWidth && y < innerHeight) for (const n of document.elementsFromPoint(x, y)) if (root.contains(n) && n !== el && !el.contains(n) && !n.contains(el) && paints(n)) return false;
    return true;
  };
  const address = (el) => {
    const own = [...el.classList].filter((c) => !/^(group|peer)(\/|$)/.test(c));
    if (own.length) return "." + own.map(esc).join(".");
    const parent = el.parentElement;
    if (!parent || parent === root) return "[data-preview-slug] > " + el.localName;
    return address(parent) + " > " + el.localName + ":nth-child(" + ([...parent.children].indexOf(el) + 1) + ")";
  };
  const rects = () => { const range = document.createRange(), out = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = walk.nextNode()); ) if (n.data.trim()) { range.selectNodeContents(n); const r = range.getBoundingClientRect(); out.push(r.left, r.top, r.right, r.bottom); } return out; };
  const texts = [...root.querySelectorAll("*")].filter((el) => direct(el) && !el.closest("svg,style,script,.dfa-cursor") && shown(el) && bare(el));
  const loud = [], groups = new Map();
  for (const el of texts) {
    const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize), color = parse(cs.color);
    let a = color[3]; for (let p = el; p && p !== root; p = p.parentElement) a *= +getComputedStyle(p).opacity;
    const info = { fs, fw: +cs.fontWeight, color: color.slice(0, 3), alpha: +a.toFixed(2), text: (el.textContent || el.placeholder || "").trim().slice(0, 40), rect: [el.getBoundingClientRect()].map((r) => [r.left, r.top, r.width, r.height].map(Math.round))[0] };
    let g = null;
    for (let p = el; p && p !== root; p = p.parentElement) {
      const r = p.getBoundingClientRect();
      if (r.height > 88 || r.width > 760 && p !== el || [...p.querySelectorAll("*")].some((n) => paints(n) && n.getBoundingClientRect().height > 26) || p.querySelector("h1,h2,h3") || getComputedStyle(p).display === "contents") break;
      g = p;
    }
    if (!g || fs > 17 || /^H[1-3]$/.test(el.tagName)) { loud.push(info); continue; }
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(info);
  }
  const out = [];
  for (const [el, infos] of groups) {
    const cs = getComputedStyle(el), key = address(el);
    const pseudo = getComputedStyle(el, "::before").content !== "none";
    const same = [...root.querySelectorAll(key.replace("[data-preview-slug]", "[data-preview-slug]"))];
    const range = document.createRange(); range.selectNodeContents(el);
    const inner = [...range.getClientRects()].filter((r) => r.width > 1), left = Math.min(...inner.map((r) => r.left)), right = Math.max(...inner.map((r) => r.right)), box = el.getBoundingClientRect();
    const flags = [];
    let ok = !pseudo && cs.overflowX === "visible" && cs.display !== "inline" && same.every((n) => n === el || !shown(n) || bare(n));
    const slack = box.width - (right - left);
    if (ok && slack > 28) {
      const before = rects(), was = el.getAttribute("style"), try_ = (css) => { el.setAttribute("style", (was ?? "") + ";" + css); const now = rects(); const moved = now.some((v, i) => Math.abs(v - before[i]) > 0.6); if (was === null) el.removeAttribute("style"); else el.setAttribute("style", was); return !moved; };
      if (try_("width:fit-content")) flags.push("fit");
      else if (try_("width:fit-content;margin-inline:auto")) flags.push("fit", "centre");
      else if (try_("width:fit-content;margin-left:auto")) flags.push("fit", "end");
      else ok = false;
    }
    if (cs.position !== "static") flags.push("placed");
    out.push({ key, ok, flags: flags.join(" "), box: [box.left, box.top, right - left, box.height].map(Math.round), infos });
  }
  return { loud, groups: out };
}
