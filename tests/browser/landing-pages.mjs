// The whole landing pages in a real browser: four widths, both lights, the phone
// menu, the billing switch, WebGL kept to one context, and a page that still
// works without WebGL and without motion.
// TEST_BASE=http://localhost:3000 node tests/browser/landing-pages.mjs [slug ...]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { launchChromium } from "../../scripts/lib/browser.mjs";
import { waitForPreview } from "../../scripts/lib/preview-ready.mjs";

const base = process.env.TEST_BASE || "http://localhost:3000";
const slugs = process.argv.slice(2).length ? process.argv.slice(2) : ["landing-glass-ai", "landing-developer-tool", "landing-mobile-app"];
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

/** What only this page does. */
const own = {
  async "landing-developer-tool"(browser) {
    const { page, close } = await open(browser, "landing-developer-tool");
    const charged = (lane) => page.getByText(/^Card charged/).nth(lane).innerText(), lit = () => page.locator("[data-power]").getAttribute("data-power");
    await page.waitForFunction(() => /Card charged once/.test(document.querySelector("#top").innerText));
    // Pulled out by hand, not by its button.
    const plug = await page.locator("[data-demo=plug]").boundingBox(), x = plug.x + plug.width / 2, y = plug.y + 50;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 60, y + 20, { steps: 6 });
    await page.mouse.move(x - 220, y + 60, { steps: 12 });
    assert.equal(await lit(), "off", "pulling the plug cuts the power");
    await page.mouse.up();
    await page.waitForTimeout(900);
    await page.locator("[data-demo=power]").click();
    await page.waitForFunction(() => document.querySelector("[data-power]").dataset.power === "on");
    await page.getByText("Card charged twice").waitFor({ timeout: 8000 });
    assert.equal(await charged(0), "Card charged once", "the kept lane never repeats a finished step");
    // The visitor's own numbers.
    await page.getByText("You pulled the plug once.").waitFor();
    // Mending the field lets the stopped run finish; the wrong value doesn't.
    await page.locator("[data-demo=replay]").click();
    await page.waitForTimeout(900);
    assert.equal(await page.getByText("Stopped at step 3 of 5").count(), 1, "a wrong value stops again");
    await page.locator("[data-demo=mend]").fill("2");
    await page.locator("[data-demo=replay]").click();
    await page.getByText("Finished", { exact: true }).last().waitFor({ timeout: 8000 });
    // Numbers in the code answer to the keyboard.
    const tries = page.getByRole("slider", { name: "Tries", exact: true });
    await tries.focus();
    await page.keyboard.press("Home");
    assert.equal(await tries.getAttribute("aria-valuetext"), "1");
    await page.getByText("The only try lands inside the outage").waitFor();
    await close();
  },
  async "landing-mobile-app"(browser) {
    const { page, close } = await open(browser, "landing-mobile-app");
    const meal = () => page.locator("[data-meal]").getAttribute("data-meal"), press = (name) => page.locator(`[data-demo=${name}]`).click();
    // A plate is rolled by hand and stops on the next one, however hard it's thrown.
    const plate = await page.locator("[data-demo=plate]").boundingBox(), y = plate.y + 150;
    await page.mouse.move(720, y);
    await page.mouse.down();
    await page.mouse.move(260, y, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(1500);
    assert.equal(await meal(), "eggs", "one throw, one plate");
    await press("skip");
    await page.waitForFunction(() => document.querySelector("[data-meal]").dataset.meal === "salmon");
    // The list belongs to that dish, and what's in the cupboard is ticked.
    const at = (part) => page.evaluate((f) => { const el = document.querySelector("#shop"); scrollTo({ top: el.getBoundingClientRect().top + scrollY + (el.offsetHeight - innerHeight) * f, behavior: "instant" }); }, part);
    await at(0.5);
    await page.waitForTimeout(500);
    await page.getByText("4 to go").waitFor();
    await press("tick-salmon");
    await page.getByText("3 to go").waitFor();
    await at(0.95);
    await page.waitForTimeout(500);
    await press("next-step");
    await page.getByText("Step 2 of 4").waitFor();
    // Sorting the week puts the fish first.
    await press("sort-week");
    await page.waitForTimeout(700);
    assert.match(await page.locator("#week li").first().innerText(), /Monday\s+Salmon rice bowl/);
    assert.equal(await page.locator("#week").getByText("keeps 2 days").count(), 0);
    // One tap completes a supper; people change every amount.
    await press("have-feta");
    await page.locator("#fridge ol li").first().getByText("You have everything").waitFor();
    await press("more");
    await page.locator("#serve dl").getByText("360 g").waitFor();
    await close();
  },
};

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
    await own[slug]?.(browser);
    console.log(`${slug}: fine`);
  }
} finally {
  await browser.close();
  await flat.close();
}
