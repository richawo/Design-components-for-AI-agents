import assert from "node:assert/strict";
import fs from "node:fs";
import { webkit } from "playwright-core";
import { launchChromium } from "../../scripts/lib/browser.mjs";

const base = process.env.TEST_BASE || "http://localhost:3232";
const engine = process.env.TEST_BROWSER || "chromium";
const browser = engine === "webkit" ? await webkit.launch() : await launchChromium({ args: [] });
const out = "test-results/site-performance";
fs.mkdirSync(out, { recursive: true });
const results = [];
// The resized posters belong to the original recordings, which the dark site shows.
const darkPage = async (context) => { await context.addInitScript(() => localStorage.setItem("dfa-site-theme", "dark")); return context.newPage(); };
try {
  for (const [width, dpr] of [[1440, 1], [1100, 2], [390, 2], [390, 3]]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: dpr, reducedMotion: "reduce" });
    const page = await darkPage(context), requests = [], errors = [];
    page.on("request", r => { if (r.resourceType() === "image") requests.push(r.url()); });
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(`${base}/components`);
    await page.locator('[data-gallery-ready="true"]').waitFor();
    const first = page.locator(".component-grid .component-card img").first();
    await first.waitFor();
    await first.scrollIntoViewIfNeeded();
    await first.evaluate(i => i.decode());
    const url = await first.evaluate(i => i.currentSrc);
    // The smallest picture that is still sharp at the size it is drawn, which the card enlarges to bring its interface forward.
    const { drawn, chosen, candidates } = await first.evaluate((i) => {
      const list = i.srcset.split(", ").map((part) => { const [src, w] = part.trim().split(" "); return { src, w: parseInt(w) }; });
      return { drawn: i.getBoundingClientRect().width * devicePixelRatio, candidates: list.map((item) => item.w).sort((x, y) => x - y), chosen: list.find((item) => i.currentSrc.endsWith(item.src))?.w };
    });
    assert.ok(chosen >= drawn * 0.95 || chosen === candidates.at(-1), `${width}px DPR ${dpr}: ${chosen} is too small for ${drawn}`);
    assert.ok(!candidates.some((w) => w < chosen && w >= drawn * 1.05), `${width}px DPR ${dpr}: ${chosen} is larger than ${drawn} needs`);
    const original = await first.getAttribute("src");
    if (chosen !== candidates.at(-1)) assert.ok(!requests.some(r => r.endsWith(original)), "Unused full-size image downloaded");
    const card = page.locator(".component-grid .component-card").first();
    const before = await card.boundingBox();
    await page.screenshot({ path: `${out}/gallery-responsive-${width}-${dpr}-${engine}.png` });
    assert.deepEqual(await card.boundingBox(), before);
    assert.ok(await page.locator(".component-card").count() >= 12);
    assert.deepEqual(errors, []);
    results.push({ width, dpr, url, card: before });
    await context.close();
  }
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await darkPage(context);
  let failures = 0;
  await page.route("**/card-previews/*", route => { failures++; return route.fulfill({ status: 404, body: "Missing previous deployment asset" }); });
  await page.goto(`${base}/components`);
  await page.waitForFunction(() => {
    const images = [...document.querySelectorAll('.component-card img[loading="eager"]')];
    return images.length > 0 && images.every(i => i.complete && i.naturalWidth > 0 && !i.srcset);
  });
  assert.ok(failures > 0);
  assert.ok(await page.locator('.component-card img[loading="eager"]').first().evaluate(i => i.currentSrc.includes("/previews/")));
  await page.waitForTimeout(500);
  // WebKit's preload scanner can attempt the six eager images before hydration
  // and again on attachment. Require recovery to settle, not a Chromium count.
  const settledFailures = failures;
  await page.waitForTimeout(1000);
  assert.equal(failures, settledFailures, "Fallback kept requesting failed derivatives after recovery");
  await context.close();
  console.log(JSON.stringify({ ok: true, engine, results, missingDerivativeFallback: true }));
} finally { await browser.close(); }
