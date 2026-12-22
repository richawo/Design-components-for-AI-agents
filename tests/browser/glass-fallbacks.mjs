// Glass must stay readable for people who ask for less transparency or more
// contrast. Needs the private material; the CSS is compiled here and laid over
// the public preview, as an authorised preview does.
// TEST_BASE=http://localhost:3100 node tests/browser/glass-fallbacks.mjs [slug ...]
import assert from "node:assert/strict";
import fs from "node:fs";
import { launchChromium } from "../../scripts/lib/browser.mjs";
import { glassCss } from "../../scripts/lib/glass/css.mjs";

const base = process.env.TEST_BASE || "http://localhost:3100", dir = new URL("../../registry/pro/_styles/glass/", import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, dir), "utf8");
const pack = { css: read("style.css"), lights: JSON.parse(read("lights.json")) }, map = JSON.parse(read("map.json"));
const slugs = process.argv.slice(2).length ? process.argv.slice(2) : ["chart-revenue-trend", "command-palette", "hero-terminal-agent", "saas-notification-inbox"].filter((slug) => map[slug]);
assert(slugs.length > 1);
const browser = await launchChromium({ args: [] });
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage(), cdp = await page.context().newCDPSession(page);
  const alphas = () => page.evaluate(() => [...document.querySelectorAll("[data-preview-slug] *")].filter((el) => { const own = getComputedStyle(el).backdropFilter; return own !== "none" && own !== el.dataset.ownBlur; }).map((el) => {
    const found = getComputedStyle(el).backgroundColor.match(/[\d.]+/g).map(Number);
    return found.length === 4 ? found[3] : 1;
  }));
  const veil = () => page.evaluate(() => +getComputedStyle(document.querySelector("[data-preview-slug]")).getPropertyValue("--glass-veil"));
  for (const slug of slugs) {
    await cdp.send("Emulation.setEmulatedMedia", { features: [] });
    await page.goto(`${base}/preview/${slug}`);
    await page.locator('[data-preview-ready="true"]').waitFor({ state: "attached", timeout: 60000 });
    await page.waitForTimeout(1500);
    // A dialog's own scrim is not Glass.
    await page.evaluate(() => { for (const el of document.querySelectorAll("[data-preview-slug] *")) { const own = getComputedStyle(el).backdropFilter; if (own !== "none") el.dataset.ownBlur = own; } });
    await page.addStyleTag({ content: glassCss(map[slug], pack).css });
    await page.evaluate((tone) => Object.assign(document.querySelector("[data-preview-slug]").dataset, { dfaStyle: "glass", dfaStage: "", dfaTone: tone }), map[slug].tone);
    await page.waitForTimeout(300);
    const clear = await alphas();
    assert(clear.length > 0, `${slug}: no pane found`);
    for (const [name, value] of [["prefers-reduced-transparency", "reduce"], ["prefers-contrast", "more"]]) {
      await cdp.send("Emulation.setEmulatedMedia", { features: [{ name, value }] });
      await page.waitForTimeout(400);
      const solid = await alphas();
      assert(solid.every((alpha) => alpha >= 0.9), `${slug}: ${name} left a pane at ${Math.min(...solid)}`);
      assert(solid.some((alpha) => alpha >= 0.95), `${slug}: ${name} changed nothing`);
      assert((await veil()) >= 0.9, `${slug}: ${name} left the light bright behind text`);
    }
    console.log(`${slug}: ${clear.length} panes, ${Math.min(...clear).toFixed(2)} clear`);
  }
} finally { await browser.close(); }
