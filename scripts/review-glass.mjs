#!/usr/bin/env node
/**
 * Look at the Glass style over the live previews, and measure it.
 *
 *   DFA_NATIVE_GL=1 node scripts/review-glass.mjs [slug ...]
 *     --fit            find capsules, veils and densities, and save them for build-glass-map
 *     --contrast       measure text against the rendered pixels; writes contrast.json
 *     --tone=light     one theme only (default: every theme the component has)
 *     --moments=3      extra frames while the demo plays
 *     --click=a>>>b    click through selectors first; --hover=selector
 *     --sheet=20       contact sheets of that many cells
 *     --original       no style, for comparison
 *
 * The private map is compiled here and laid over the original preview, which is
 * exactly what an authorised preview does. Nothing is written to public files.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { launchChromium } from "./lib/browser.mjs";
import { glassCss } from "./lib/glass/css.mjs";
import { glassDir, glassLibrary } from "./lib/glass/library.mjs";
import { applyFit, contrast, luminance, OPEN, required, veilFor } from "./lib/glass/tune.mjs";
import { readOnStage } from "./lib/glass/onstage.mjs";

const root = path.resolve(import.meta.dirname, ".."), dir = glassDir(root);
const flag = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d, has = (n) => process.argv.includes(`--${n}`);
const base = flag("base", "http://localhost:3100").replace(/\/$/, ""), out = path.resolve(root, flag("out", "test-results/glass/review"));
const fits = path.join(root, "test-results/glass/fit"), FIT = has("fit"), MEASURE = FIT || has("contrast");
const { withInk } = await import("./lib/glass/library.mjs");
const map = JSON.parse(fs.readFileSync(path.join(dir, "map.json"), "utf8"));
const hand = JSON.parse(fs.readFileSync(path.join(dir, "hand.json"), "utf8"));
const pack = { css: fs.readFileSync(path.join(dir, "style.css"), "utf8"), lights: JSON.parse(fs.readFileSync(path.join(dir, "lights.json"), "utf8")) };
const library = glassLibrary(root), named = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const wantTone = flag("tone", ""), moments = +flag("moments", 1), wait = +flag("wait", 1700);
let slugs = (named.length ? named : Object.keys(map)).filter((s) => map[s] && (!wantTone || library.get(s)?.theme === wantTone || library.get(s)?.themed));
if (has("missing")) slugs = slugs.filter((s) => !fs.existsSync(path.join(fits, s + ".json")));
fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(fits, { recursive: true });
const [vw, vh] = flag("viewport", "1280x800").split("x").map(Number);

/** Text and the pixels around it. Colour is hidden for the second shot, so only the ground is read. */
const readTexts = () => {
  const cv = document.createElement("canvas"); cv.width = cv.height = 1; const cx = cv.getContext("2d", { willReadFrequently: true });
  const parse = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const list = [], glassed = document.querySelector("[data-preview-slug]").dataset.dfaStyle === "glass";
  const veils = [...document.querySelectorAll("[data-preview-slug] *")].filter((e) => { const cs = getComputedStyle(e); return cs.pointerEvents === "none" && /absolute|sticky/.test(cs.position) && !e.textContent.trim() && (cs.maskImage !== "none" || /gradient/.test(cs.backgroundImage)) && e.offsetHeight > 8 && e.offsetHeight < 140 && e.offsetWidth > 120; }).map((e) => e.getBoundingClientRect());
  const visit = (el, pane) => {
    const cs = getComputedStyle(el); if (cs.display === "none" || /^(SCRIPT|STYLE|IMG|VIDEO|CANVAS|NEXTJS-PORTAL)$/.test(el.tagName) || el.classList.contains("dfa-cursor")) return;
    if (glassed && (cs.backdropFilter !== "none" || getComputedStyle(el, "::before").backdropFilter !== "none")) pane = true;
    const words = [...el.childNodes].filter((n) => n.nodeType === 3 && n.data.trim()), field = /^(INPUT|TEXTAREA)$/.test(el.tagName) && (el.value || el.placeholder) && !/checkbox|radio|range|color|file/.test(el.type);
    if ((words.length || field) && cs.visibility !== "hidden" && cs.webkitBackgroundClip !== "text" && cs.mixBlendMode === "normal") {
      const range = document.createRange();
      const rects = field ? [el.getBoundingClientRect()] : words.flatMap((w) => { range.selectNodeContents(w); return [...range.getClientRects()]; });
      let o = 1, off = false, edges = null; for (let p = el; p && p.nodeType === 1; p = p.parentElement) { o *= +getComputedStyle(p).opacity; if (p.matches(":disabled,[aria-disabled=true],[inert],[aria-hidden=true]") || p.offsetWidth === 1 && p.offsetHeight === 1) off = true; if (!edges && getComputedStyle(p).maskImage !== "none") edges = p.getBoundingClientRect(); }
      const c = parse(el instanceof SVGElement ? cs.fill : field && !el.value ? getComputedStyle(el, "::placeholder").color : cs.color);
      const box = rects.filter((r) => r.width > 3 && r.height > 5)[0];
      if (box && o * c[3] > 0.15) {
        // Lines dissolving at the edge of a list are meant to go: by a mask, or under a fade laid over it.
        const fading = (r) => Math.min(box.top - r.top, r.bottom - box.bottom) < Math.min(56, r.height * 0.2) || Math.min(box.left - r.left, r.right - box.right) < Math.min(40, r.width * 0.12);
        if (edges && fading(edges) || veils.some((r) => box.top + box.height / 2 > r.top && box.top + box.height / 2 < r.bottom && box.left < r.right && box.right > r.left)) off = true;
        const x = box.left + Math.min(box.width / 2, 40), y = box.top + box.height / 2, top = document.elementFromPoint(x, y);
        if (top && (top === el || el.contains(top) || top.contains(el))) list.push({ x: box.left, y: box.top, w: field ? Math.min(box.width, 120) : box.width, h: box.height, color: c.slice(0, 3), alpha: c[3] * o, own: c[3], off, pane, fs: parseFloat(cs.fontSize), fw: +cs.fontWeight, text: (field ? el.value || el.placeholder : words[0].data).trim().slice(0, 32), at: (el.getAttribute("class") || el.localName).slice(0, 80) });
      }
    }
    for (const k of el.children) visit(k, pane);
  };
  visit(document.body, false); return list;
};
async function measure(page, frame) {
  const texts = await frame.evaluate(readTexts);
  const hide = await frame.addStyleTag({ content: "*,*::before,*::after{color:transparent!important;-webkit-text-fill-color:transparent!important;caret-color:transparent!important;transition:none!important;text-shadow:none!important}::placeholder{color:transparent!important}svg text{fill:transparent!important}" });
  const { data, info } = await sharp(await page.screenshot({ type: "png" })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  await hide.evaluate((n) => n.remove());
  const rows = [];
  for (const t of texts) {
    const px = [], x0 = Math.max(0, Math.floor(t.x)), x1 = Math.min(info.width - 1, Math.ceil(t.x + t.w)), y0 = Math.max(0, Math.floor(t.y)), y1 = Math.min(info.height - 1, Math.ceil(t.y + t.h));
    if (x1 - x0 < 3 || y1 - y0 < 4) continue;
    const sx = Math.max(1, Math.floor((x1 - x0) / 24)), sy = Math.max(1, Math.floor((y1 - y0) / 6));
    for (let y = y0; y <= y1; y += sy) for (let x = x0; x <= x1; x += sx) { const i = (y * info.width + x) * 3; px.push([data[i], data[i + 1], data[i + 2]]); }
    const ratios = px.map((b) => contrast(t.color.map((v, i) => v * t.alpha + b[i] * (1 - t.alpha)), b)).sort((a, b) => a - b);
    // The ground at the text's worst tenth: brightest under light text, darkest under dark.
    const pale = luminance(t.color) > 0.18, grounds = px.map(luminance).sort((a, b) => (pale ? b - a : a - b));
    rows.push({ ...t, ratio: +ratios[Math.floor(ratios.length * 0.1)].toFixed(2), need: required(t), ground: grounds[Math.floor(grounds.length * 0.1)] });
  }
  return rows;
}
/** What a pointer meets, and where each line of text sits. */
const skeleton = () => {
  const hits = [], lines = [], range = document.createRange(), walk = document.createTreeWalker(document.querySelector("[data-preview-slug]"), NodeFilter.SHOW_TEXT);
  for (let y = 20; y < innerHeight; y += 40) for (let x = 20; x < innerWidth; x += 40) { const e = document.elementFromPoint(x, y); hits.push(e ? e.localName + "." + (e.getAttribute("class") ?? "").slice(0, 60) : ""); }
  for (let n; (n = walk.nextNode()); ) if (n.data.trim() && !/^(STYLE|SCRIPT)$/.test(n.parentElement.tagName)) { range.selectNodeContents(n); const r = range.getBoundingClientRect(); if (r.width) lines.push([n.data.trim().slice(0, 24), Math.round(r.left), Math.round(r.top)]); }
  return { hits, lines };
};
const dress = ([css, tone]) => {
  let s = document.getElementById("glass-review"); if (!s) document.head.append(s = Object.assign(document.createElement("style"), { id: "glass-review" }));
  s.textContent = css ?? ""; const b = document.querySelector("[data-preview-slug]");
  if (css) { b.dataset.dfaStyle = "glass"; b.dataset.dfaTone = tone; b.dataset.dfaStage = ""; } else for (const k of ["dfaStyle", "dfaTone", "dfaStage"]) delete b.dataset[k];
};

const browser = await launchChromium(), shots = [], report = {}, order = [];
async function review(context, slug) {
  const page = await context.newPage(), component = library.get(slug), log = [];
  try {
    await page.route("**/__glass-reader", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><html data-theme=\"dark\"><style>*{margin:0}iframe{border:0;width:100vw;height:100vh;display:block}</style>" }));
    await page.goto(base + "/__glass-reader");
    await page.evaluate((src) => { const f = document.createElement("iframe"); f.src = src; document.body.append(f); window.tell = (m) => f.contentWindow.postMessage({ channel: "dfa-preview", ...m }, location.origin); }, `/preview/${slug}`);
    const frame = await (await page.waitForSelector("iframe")).contentFrame();
    await frame.waitForSelector('[data-preview-ready="true"]', { state: "attached", timeout: 60000 });
    await frame.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    const other = component.theme === "dark" ? "light" : "dark", shown = map[slug].prefer ?? component.theme;
    const reading = path.join(root, "test-results/glass/readings", slug + ".json"), known = fs.existsSync(reading) ? JSON.parse(fs.readFileSync(reading, "utf8")) : null;
    const tones = wantTone ? [wantTone] : component.themed ? [component.theme, other] : [component.theme], fit = {};
    for (const tone of tones) {
      if (tone !== component.theme) { await frame.evaluate(dress, [null, tone]); await page.evaluate((props) => window.tell({ type: "props", props, remount: true }), { [component.themeProp]: tone }); }
      await frame.waitForTimeout(wait);
      const name = slug + (tone === shown ? "" : "." + tone);
      let entry = map[slug]; const wear = async () => { await frame.evaluate(dress, has("original") ? [null, tone] : [glassCss(entry, pack).css, tone]); await frame.waitForTimeout(260); };
      const bones = MEASURE ? await frame.evaluate(skeleton) : null;
      if (FIT) {
        const vars = tone === "dark" ? "dark" : "lightTone", light = pack.lights[tone === "dark" ? entry.light : entry.pale];
        let first = applyFit(entry, {}); first.rules = Object.fromEntries(Object.entries(first.rules).filter(([k]) => !/caption/.test(k)));
        entry = first; const mine = (fit[tone] = { density: map[slug][vars].density });
        const reink = () => withInk(root, { ...first, dark: { ...first.dark, ...(tone === "dark" && { density: mine.density, ground: mine.ground, marks: mine.marks }) }, lightTone: { ...first.lightTone, ...(tone === "light" && { density: mine.density, ground: mine.ground, marks: mine.marks }) } }, component, pack.lights, known);
        await wear();
        const stage = await frame.evaluate(readOnStage), loose = stage.groups.filter((g) => !g.ok);
        const all = [...stage.loud, ...stage.groups.flatMap((g) => g.infos)];
        // A veil settled by eye stands; behind a panel laid by hand, loose text is pane text.
        const settled = hand[slug]?.[vars]?.veil, laid = Object.keys(entry.rules).some((k) => /(^|\/)panel/.test(k));
        if (settled !== undefined) mine.veil = settled;
        else if (all.length) {
          if (!stage.loud.length && !loose.length && stage.groups.length <= 4) { mine.captions = {}; for (const g of stage.groups) (mine.captions[g.flags] ??= []).push(g.key); }
          else mine.veil = await veilFor(tone, light);
          if (mine.veil) {
            // Text in one centred column needs no veil out at the sides.
            const span = [Math.min(...all.map((t) => t.rect[0])), Math.max(...all.map((t) => t.rect[0] + t.rect[2]))], half = Math.max(vw / 2 - span[0], span[1] - vw / 2);
            if (half <= 400) mine.column = Math.max(120, Math.ceil(half / 10) * 10);
          }
          mine.stage = { loud: stage.loud.length, loose: loose.length, groups: stage.groups.length, quiet: all.reduce((a, t) => (Math.abs(contrast(t.color, tone === "dark" ? [10, 10, 13] : [255, 255, 255])) < Math.abs(contrast(a.color, tone === "dark" ? [10, 10, 13] : [255, 255, 255])) ? t : a)) };
        }
        // Text on the open light needs inks strong enough for it, not a darker room.
        if (mine.veil !== undefined && !laid) mine.ground = OPEN[tone];
        first = await reink();
        entry = applyFit(first, { [tone]: mine }); await wear();
        for (let i = 0; i < 5; i++) {
          const rows = await measure(page, frame), short = rows.filter((r) => !r.off && r.ratio < r.need);
          if (!short.length) break;
          // Quiet text the inks can carry, or text the original kept readable.
          await frame.evaluate(dress, [null, tone]); await frame.waitForTimeout(80);
          const was = new Map((await measure(page, frame)).map((r) => [r.at + r.text, r.ratio]));
          const mineToo = (r) => (tone === "dark") === luminance(r.color) > 0.18 && Math.max(...r.color) - Math.min(...r.color) < 40 && (was.get(r.at + r.text) ?? 0) > 2;
          const blamed = short.filter((r) => (was.get(r.at + r.text) ?? 0) >= r.need || mineToo(r));
          if (!blamed.length) { await wear(); break; }
          // A label over a bar or a bright mark says nothing about the pane.
          const onPane = (r) => (tone === "dark" ? r.ground < 0.2 : r.ground > 0.36), inPane = blamed.filter((r) => (r.pane || laid) && onPane(r)), onLight = !laid && blamed.some((r) => !r.pane);
          if (!inPane.length && !onLight) { await wear(); break; }
          if (inPane.length) {
            // Strengthen the text first; only thicken the pane once that is spent.
            const under = inPane.map((r) => r.ground).sort((a, b) => a - b), want = tone === "dark" ? under[Math.floor(under.length * 0.9)] : under[Math.floor(under.length * 0.1)], limit = tone === "dark" ? 0.1 : 0.5;
            const before = mine.ground ?? (tone === "dark" ? 0.05 : 0.72), next = tone === "dark" ? Math.min(limit, Math.max(before + 0.004, want * 1.05)) : Math.max(limit, Math.min(before - 0.02, want * 0.97));
            if (Math.abs(next - before) > 0.002 && i < 3) mine.ground = +next.toFixed(3);
            if (tone === "dark" ? want > limit : want < limit) mine.density = Math.min(0.84, +((mine.density ?? 0.5) + 0.06).toFixed(2));
          }
          if (onLight && mine.veil !== undefined) mine.veil = Math.min(0.92, +(mine.veil + 0.07).toFixed(2));
first = await reink();
          entry = applyFit(first, { [tone]: mine }); await wear();
        }
        // Status colours sit on their own tinted chips and rows: lift just those colours.
        for (let i = 0; i < 4; i++) {
          const short = (await measure(page, frame)).filter((r) => !r.off && r.ratio < r.need && (tone === "dark" ? r.ground < 0.18 : r.ground > 0.17)); if (!short.length) break;
          await frame.evaluate(dress, [null, tone]); await frame.waitForTimeout(80);
          const plain = tone === "dark" ? [12, 12, 15] : [255, 255, 255], was = new Map((await measure(page, frame)).map((r) => [r.at + r.text, r])), before = JSON.stringify(mine.marks ?? []);
          for (const r of short) {
            const w = was.get(r.at + r.text); if (!w || w.ratio < 2 || (luminance(w.color) > 0.18) !== (tone === "dark")) continue;
            const color = w.color.map((v, k) => Math.round(v * w.own + plain[k] * (1 - w.own))), old = (mine.marks ??= []).find((m) => m.color.every((v, k) => Math.abs(v - color[k]) <= 4)), ground = +(tone === "dark" ? Math.max(old?.ground ?? 0, r.ground * 1.04 + 0.002) : Math.min(old?.ground ?? 1, r.ground * 0.97)).toFixed(3);
            if (old) old.ground = ground; else mine.marks.push({ color, ground });
          }
          if (JSON.stringify(mine.marks ?? []) === before) { await wear(); break; }
          first = await reink(); entry = applyFit(first, { [tone]: mine }); await wear();
        }
        log.push(`${tone} density ${mine.density}${mine.ground ? " ground " + mine.ground : ""}${mine.veil !== undefined ? " veil " + mine.veil : ""}${mine.captions ? " capsules " + Object.values(mine.captions).flat().length : ""}`);
      } else await wear();
      if (flag("hover")) { await frame.locator(flag("hover")).first().hover(); await frame.waitForTimeout(500); }
      if (flag("click")) for (const s of flag("click").split(">>>")) { await frame.locator(s).first().click(); await frame.waitForTimeout(700); }
      const shoot = async (n) => { const f = path.join(out, n + ".jpg"); await page.screenshot({ path: f, type: "jpeg", quality: 90 }); shots.push(f); };
      if (moments === 1) await frame.waitForTimeout(250);
      await shoot(name);
      if (MEASURE) {
        const rows = await measure(page, frame), after = await frame.evaluate(skeleton);
        await frame.evaluate(dress, [null, tone]); await frame.waitForTimeout(80);
        const was = new Map((await measure(page, frame)).map((r) => [r.at + r.text, r.ratio]));
        await wear();
        const short = rows.filter((r) => !r.off && r.ratio < r.need).map((r) => ({ ratio: r.ratio, need: r.need, was: was.get(r.at + r.text) ?? null, pane: r.pane, text: r.text, fs: r.fs, x: Math.round(r.x), y: Math.round(r.y), color: r.color, at: r.at }));
        const moved = after.lines.filter((l) => { const b = bones.lines.filter((o) => o[0] === l[0]); return b.length && !b.some((o) => Math.abs(o[1] - l[1]) <= 1 && Math.abs(o[2] - l[2]) <= 1); }).length;
        const hits = after.hits.filter((h, i) => h !== bones.hits[i]).length;
        report[name] = { texts: rows.filter((r) => !r.off).length, moved, hits, short };
        const fresh = short.filter((r) => r.was !== null && r.was >= r.need);
        if (fresh.length) log.push(`${tone} SHORT ${fresh.length}: ` + fresh.slice(0, 3).map((b) => `${b.ratio}<${b.need} "${b.text}"${b.pane ? "" : " on light"}`).join(" | "));
        if (moved) log.push(`${tone} MOVED ${moved}`); if (hits > 6) log.push(`${tone} HITS ${hits}`);
      }
      if (moments > 1 && component.meta.demo && tone === shown) {
        await page.evaluate(() => window.tell({ type: "demo", action: "play" }));
        for (let i = 1; i < moments; i++) { await frame.waitForTimeout((+flag("seconds", 9) * 1000) / (moments - 1)); await shoot(name + "-" + i); }
        await page.evaluate(() => window.tell({ type: "demo", action: "stop" }));
      }
    }
    if (FIT) fs.writeFileSync(path.join(fits, slug + ".json"), JSON.stringify(fit));
    console.log(slug, log.join("; "));
  } catch (e) { console.log("FAILED", slug, String(e).slice(0, 200)); } finally { await page.close(); }
}
try {
  const queue = [...slugs]; order.push(...slugs);
  await Promise.all(Array.from({ length: Math.min(2, +flag("pages", 1)) }, async () => {
    const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: +flag("scale", 1) });
    for (let s; (s = queue.shift()); ) await review(context, s);
  }));
} finally { await browser.close(); }
if (MEASURE) {
  const file = path.join(out, "contrast.json"), old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  fs.writeFileSync(file, JSON.stringify({ ...old, ...report }, null, 1));
}
const per = +flag("sheet", 0);
if (per) {
  shots.sort((a, b) => order.findIndex((s) => path.basename(a, ".jpg").split(".")[0].replace(/-\d$/, "") === s) - order.findIndex((s) => path.basename(b, ".jpg").split(".")[0].replace(/-\d$/, "") === s) || a.localeCompare(b));
  const columns = +flag("columns", 4), width = +flag("cell", 480);
  for (let at = 0, n = 1; at < shots.length; at += per, n++) {
    const cells = await Promise.all(shots.slice(at, at + per).map(async (f) => ({ label: path.basename(f, ".jpg"), ...(await sharp(f).resize({ width }).toBuffer({ resolveWithObject: true })) })));
    const height = Math.max(...cells.map((c) => c.info.height)) + 18, file = path.join(out, `${flag("name", "sheet")}-${String(n).padStart(2, "0")}.jpg`);
    await sharp({ create: { width: columns * (width + 6), height: Math.ceil(cells.length / columns) * (height + 6), channels: 3, background: "#444" } })
      .composite(cells.flatMap((c, i) => { const left = (i % columns) * (width + 6), top = Math.floor(i / columns) * (height + 6); return [{ input: Buffer.from(`<svg width="${width}" height="18"><text x="4" y="13" font-size="13" font-family="Helvetica" fill="#fff">${c.label}</text></svg>`), left, top }, { input: c.data, left, top: top + 18 }]; }))
      .jpeg({ quality: 86 }).toFile(file);
    console.log(file);
  }
}
