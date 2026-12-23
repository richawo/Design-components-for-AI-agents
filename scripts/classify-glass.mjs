#!/usr/bin/env node
/**
 * Read how each component paints itself, in every state its demo reaches and in
 * both of its themes, for the Glass style.
 *
 *   DFA_NATIVE_GL=1 node scripts/classify-glass.mjs [slug ...] [--base=http://localhost:3100]
 *                                                   [--missing] [--pages=2] [--seconds=12]
 *     --inks           only the text colours, without playing the demo
 *
 * Writes one reading per component to test-results/glass/readings/. Turn the
 * readings into the reviewed map with scripts/build-glass-map.mjs.
 */
import fs from "node:fs";
import path from "node:path";
import { launchChromium } from "./lib/browser.mjs";
import { glassLibrary } from "./lib/glass/library.mjs";
import { readInks } from "./lib/glass/ink.mjs";
import { installGlassProbe } from "./lib/glass/probe.mjs";

const root = path.resolve(import.meta.dirname, "..");
const flag = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const base = flag("base", "http://localhost:3100").replace(/\/$/, ""), seconds = +flag("seconds", 12), pages = Math.min(2, +flag("pages", 2));
const out = path.join(root, "test-results/glass/readings"); fs.mkdirSync(out, { recursive: true });
const INKS = process.argv.includes("--inks"), inkDir = path.join(root, "test-results/glass/inks"); fs.mkdirSync(inkDir, { recursive: true });
const library = glassLibrary(root);
const named = process.argv.slice(2).filter((a) => !a.startsWith("--"));
let queue = [...library.values()].filter((c) => c.meta.platform === "web" && (!named.length || named.includes(c.slug)));
if (process.argv.includes("--missing")) queue = queue.filter((c) => !fs.existsSync(path.join(INKS ? inkDir : out, c.slug + ".json")));
const total = queue.length;
const TOKEN = /(?<![\w-])(?:[\w-]+(?:\[[^\]\s]*\])?:|\[[^\]\s]+\]:)*(?:bg|border(?:-[trblxyse])?|divide|from|to|via)-(?:\[[^\]\s"'`]+\]|\([^)\s"'`]+\)|black|white|(?:neutral|zinc|gray|slate|stone)-\d+)(?:\/(?:\d+|\[[\d.]+\]))?/g;

const browser = await launchChromium();
async function read(component) {
  const { slug, code } = component;
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  try {
    // The preview only plays its demo for a same-origin parent page, and opens light inside a light one.
    await page.route("**/__glass-reader", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><html data-theme=\"dark\"><style>*{margin:0}iframe{border:0;width:100vw;height:100vh;display:block}</style>" }));
    await page.goto(base + "/__glass-reader");
    await page.evaluate((src) => {
      window.said = [];
      addEventListener("message", (e) => window.said.push(e.data));
      const f = document.createElement("iframe"); f.src = src; document.body.append(f);
      window.tell = (m) => f.contentWindow.postMessage({ channel: "dfa-preview", ...m }, location.origin);
    }, `/preview/${slug}`);
    const frame = await (await page.waitForSelector("iframe")).contentFrame();
    await frame.waitForSelector('[data-preview-ready="true"]', { state: "attached", timeout: 60000 });
    await frame.waitForTimeout(1100);
    await frame.evaluate(installGlassProbe);
    const tokens = [...new Set(code.match(TOKEN) ?? [])];
    const themes = component.themed ? [component.theme, component.theme === "dark" ? "light" : "dark"] : [component.theme];
    const loose = {}, inks = {}; let twins = [];
    for (const theme of themes) {
      if (theme !== component.theme) {
        await page.evaluate((props) => window.tell({ type: "props", props, remount: true }), { [component.themeProp]: theme });
        await frame.waitForTimeout(1300);
      }
      inks[theme] = await frame.evaluate(readInks, code);
      if (INKS) continue;
      const take = (force) => frame.evaluate(([t, tone, force]) => window.__glass.sample(t, tone, force), [theme, theme, force]);
      await take(true);
      // The dev stylesheet carries every component's classes, so a rule must be this one's throughout.
      loose[theme] = (await frame.evaluate((t) => window.__glass.tokens(t), tokens)).filter(({ key }) => [...key.matchAll(/\.((?:\\.|[\w-])+)/g)].every((m) => code.includes(m[1].replace(/\\(.)/g, "$1"))));
      if (theme !== component.theme) { twins = await frame.evaluate((t) => window.__glass.twins(t), component.theme); continue; }
      if (component.meta.demo) {
        await page.evaluate(() => { window.said.length = 0; window.tell({ type: "demo", action: "play" }); });
        const until = Date.now() + seconds * 1000;
        while (Date.now() < until) {
          await frame.waitForTimeout(420); await take(false);
          if (await page.evaluate(() => window.said.some((m) => m?.type === "demo-state" && !m.playing))) break;
        }
        await take(true);
        await page.evaluate(() => window.tell({ type: "demo", action: "stop" }));
      } else { await frame.waitForTimeout(1500); await take(false); }
    }
    fs.writeFileSync(path.join(inkDir, slug + ".json"), JSON.stringify(inks));
    if (INKS) return Object.values(inks).map((i) => i.rules.length + "/" + Object.keys(i.vars).length).join(" ");
    const result = await frame.evaluate(() => window.__glass.result());
    fs.writeFileSync(path.join(out, slug + ".json"), JSON.stringify({ slug, themes, loose, twins, ...result }));
    return `${result.records.length} paints, ${result.texts.length} texts`;
  } finally { await context.close(); }
}
let done = 0; const failed = [];
await Promise.all(Array.from({ length: pages }, async () => {
  for (let c; (c = queue.shift()); ) {
    let said; for (let attempt = 0; attempt < 2; attempt++) { try { said = await read(c); break; } catch (e) { said = null; if (attempt) { failed.push(c.slug); console.log("FAILED", c.slug, String(e).slice(0, 160)); } } }
    if (said) console.log(`${++done}/${total} ${c.slug}: ${said}`);
  }
}));
await browser.close();
if (failed.length) { console.log("Failed:", failed.join(" ")); process.exitCode = 1; }
