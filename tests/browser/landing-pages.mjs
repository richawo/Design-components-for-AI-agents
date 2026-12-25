// The whole landing pages in a real browser: four widths, both lights, the phone
// menu, the billing switch, WebGL kept to one context, and a page that still
// works without WebGL and without motion.
// TEST_BASE=http://localhost:3000 node tests/browser/landing-pages.mjs [slug ...]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { launchChromium } from "../../scripts/lib/browser.mjs";
import { waitForPreview } from "../../scripts/lib/preview-ready.mjs";

const base = process.env.TEST_BASE || "http://localhost:3000";
const slugs = process.argv.slice(2).length ? process.argv.slice(2) : ["landing-glass-ai"];
const axe = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

const open = async (browser, slug, { width = 1440, light = true, ...options } = {}) => {
  const touch = width < 700;
  const context = await browser.newContext({ viewport: { width, height: touch ? 844 : 900 }, hasTouch: touch, isMobile: touch, ...options });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await page.goto(`${base}/preview/${slug}${light ? "?surface=light" : ""}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await waitForPreview(page, slug);
  await page.waitForTimeout(900);
  return { page, errors, close: () => context.close() };
};
/** Down the whole page, so everything that waits to be seen has been. */
const walk = async (page, each = async () => {}) => {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 400) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
    await page.waitForTimeout(120);
    await each();
  }
  await page.waitForTimeout(700);
};
const contexts = (page) => page.evaluate(() => [...document.querySelectorAll("canvas")].filter((canvas) => { const gl = canvas.getContext("webgl2"); return gl && !gl.isContextLost(); }).length);

const browser = await launchChromium({ args: [] }), flat = await launchChromium({ args: ["--disable-gpu", "--disable-3d-apis"] });
try {
  for (const slug of slugs) {
    for (const light of [true, false]) for (const width of [1440, 1100, 820, 390]) {
      const { page, errors, close } = await open(browser, slug, { width, light });
      let most = 0;
      await walk(page, async () => { most = Math.max(most, await contexts(page)); });
      assert(most <= 1, `${slug} ${width}: ${most} WebGL contexts at once`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${slug} ${width}: scrolls sideways`);
      assert.deepEqual(errors, [], `${slug} ${width}`);
      await close();
    }

    // Read by eye and by screen reader. Text drawn on a canvas is measured in its plain form.
    for (const light of [true, false]) for (const width of [1440, 390]) {
      const { page, close } = await open(flat, slug, { width, light, reducedMotion: "reduce" });
      await walk(page);
      await page.addScriptTag({ path: axe });
      const { violations } = await page.evaluate(() => window.axe.run(document.body, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }));
      assert.deepEqual(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => `${n.target} ${n.any[0]?.message ?? ""}`).join(" / ")}`), [], `${slug} ${width} ${light ? "light" : "dark"}`);
      await close();
    }

    // The phone menu opens, keeps the keyboard, closes with Escape, and gives focus back.
    const phone = await open(browser, slug, { width: 390 });
    const menu = phone.page.locator("[data-demo=menu]");
    await menu.click();
    await phone.page.locator("dialog[open]").waitFor();
    assert(await phone.page.evaluate(() => document.querySelector("dialog[open]").contains(document.activeElement)), `${slug}: the menu takes focus`);
    await phone.page.keyboard.press("Escape");
    await phone.page.waitForTimeout(500);
    assert.equal(await phone.page.locator("dialog[open]").count(), 0, `${slug}: Escape closes the menu`);
    assert(await menu.evaluate((el) => el === document.activeElement), `${slug}: focus returns to the menu button`);
    await phone.close();

    // The billing switch changes a price.
    const desk = await open(browser, slug, {});
    const pricing = desk.page.locator("#pricing");
    await pricing.scrollIntoViewIfNeeded();
    const before = await pricing.innerText();
    await desk.page.locator("[data-demo=billing-yearly]").click();
    await desk.page.waitForTimeout(900);
    assert.notEqual(await pricing.innerText(), before, `${slug}: yearly prices`);
    await desk.close();
    console.log(`${slug}: fine`);
  }
} finally {
  await browser.close();
  await flat.close();
}
