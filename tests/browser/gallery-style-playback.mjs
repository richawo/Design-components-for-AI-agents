// The gallery plays the recording of whichever style is shown, without mounting
// live components: Glass on Pro cards and Original on free ones until someone
// chooses, then the choice wherever a component has it.
// Needs published Glass recordings.
// TEST_BASE=<local Worker> TEST_STYLE_LICENSE=<existing fixture> node tests/browser/gallery-style-playback.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import { launchChromium } from "../../scripts/lib/browser.mjs";

const base = process.env.TEST_BASE || "http://127.0.0.1:4189";
const license = process.env.TEST_STYLE_LICENSE;
if (!license) throw new Error("Set TEST_STYLE_LICENSE to an existing Pro key scoped to TEST_BASE.");
const out = process.env.TEST_OUT || "test-results/glass-gallery";
fs.mkdirSync(out, { recursive: true });
const browser = await launchChromium({ args: [] });
const { previewVersion = 1 } = JSON.parse(fs.readFileSync(new URL("../../registry/style-source.json", import.meta.url), "utf8"));
const GLASS = `/style-previews/glass/v${previewVersion}/`, KEY = "dfa-component-style-v2";
const report = {};
async function context(options = {}, paid = true) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "no-preference", ...options });
  if (paid) await ctx.addCookies([{ name: "dfa_license", value: license, url: base, httpOnly: true, sameSite: "Lax", secure: new URL(base).protocol === "https:" }]);
  return ctx;
}
async function choose(page, name) {
  // The choice is made on a component page and kept; the gallery wears it from the next visit.
  await page.evaluate(([key, style]) => localStorage.setItem(key, style), [KEY, name.toLowerCase()]);
  // A fresh visit: a style named in the address would win over the one that was kept.
  await page.goto(`${base}/components`);
}
const readCards = (page) => page.locator(".component-card").evaluateAll((cards, glass) => cards.map((card) => ({
  href: card.getAttribute("href"),
  pro: [...card.querySelectorAll("span")].some((node) => node.textContent === "Pro"),
  glass: card.querySelector("img")?.getAttribute("src")?.startsWith(glass) ?? false,
  responsive: Boolean(card.querySelector("img[srcset]")),
  sources: [...card.querySelectorAll("video source")].map((source) => source.getAttribute("src")),
})), GLASS);
/** A card's poster and film always belong to the same style. */
async function matched(page, expected) {
  await page.waitForFunction(([glass, expected]) => {
    const cards = [...document.querySelectorAll(".component-card")], worn = cards.filter((card) => card.querySelector("img")?.getAttribute("src")?.startsWith(glass));
    return cards.length > 0 && (expected === "original" ? !worn.length : worn.length > 0);
  }, [GLASS, expected]);
  const cards = await readCards(page);
  for (const card of cards) {
    assert(card.sources.every((source) => source.startsWith(GLASS) === card.glass), `${card.href}: poster and film show different styles`);
    if (card.glass) assert.equal(card.responsive, false, `${card.href}: an Original responsive poster survived`);
  }
  if (expected === "default") assert(cards.filter((card) => !card.pro).every((card) => !card.glass), "a free card opened in Glass before anyone chose it");
  return cards;
}
async function movingCard(page, prefix) {
  // The Glass & light family keeps its own recordings, so the first card may not wear the chosen style.
  const href = await page.locator(".component-card").filter({ has: page.locator(prefix === GLASS ? `img[src^="${GLASS}"]` : "img") }).first().getAttribute("href");
  const card = page.locator(`.component-card[href="${href}"]`).first(), clip = card.locator("video");
  await card.scrollIntoViewIfNeeded();
  await card.hover();
  await page.waitForFunction(([href, prefix]) => [...document.querySelectorAll(".component-card video")].some((video) => video.closest(".component-card").getAttribute("href") === href && !video.paused && video.readyState >= 2 && video.currentSrc.includes(prefix)), [href, prefix]);
  // Timestamp progress alone can pass for an encoded still. Sample decoded pixels too.
  const frames = await clip.evaluate(async video => {
    const canvas = document.createElement("canvas"); canvas.width = 128; canvas.height = 80;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const samples = []; let first;
    for (let i = 0; i < 12; i++) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      first ??= pixels;
      let changedPixels = 0, absolute = 0;
      for (let p = 0; p < pixels.length; p += 4) {
        let peak = 0;
        for (let channel = 0; channel < 3; channel++) {
          const delta = Math.abs(pixels[p + channel] - first[p + channel]);
          absolute += delta; peak = Math.max(peak, delta);
        }
        if (peak >= 16) changedPixels++;
      }
      samples.push({ time: video.currentTime, changedPixels, meanDelta: absolute / (canvas.width * canvas.height * 3) });
      await new Promise(resolve => setTimeout(resolve, 400));
    }
    return { source: video.currentSrc, width: video.videoWidth, height: video.videoHeight, samples };
  });
  assert.ok(new Set(frames.samples.map(f => f.time)).size > 2, "video time did not advance");
  assert.ok(frames.samples.some(f => f.changedPixels >= 5 || f.meanDelta >= .25), "decoded preview has no movement above compression noise");
  return frames;
}
try {
  // The server already knows the default, so nothing changes when scripts arrive.
  const plain = await context({ javaScriptEnabled: false }, false), served = await plain.newPage();
  await served.goto(`${base}/components`);
  const first = (await readCards(served)).map(({ href, glass }) => ({ href, glass }));
  await plain.close();
  const ctx = await context(), page = await ctx.newPage(), requests = [], errors = [];
  page.on("request", (request) => requests.push(request.url().replace(base, "")));
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${base}/components`);
  const shown = await matched(page, "default");
  for (const card of first) assert.equal(shown.find((other) => other.href === card.href)?.glass, card.glass, `${card.href} changed style after hydration`);
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), null, "the default was saved as a choice");
  assert.equal(new URL(page.url()).searchParams.has("visualStyle"), false);
  report.default = { cards: shown.length, glass: shown.filter((card) => card.glass).length };

  await choose(page, "Glass");
  await matched(page, "glass");
  report.glass = await movingCard(page, GLASS);
  const active = await page.locator(".component-card video").evaluateAll((videos) => videos.filter((video) => !video.paused).length);
  assert.ok(active > 0 && active <= 6, `unbounded decoder count: ${active}`);
  assert.ok(!requests.some((url) => /^\/preview\/|^\/api\/styles\//.test(url)), "gallery initialized a live component or fetched licensed source");
  await page.screenshot({ path: `${out}/glass-playing.png` });

  const old = await page.locator(".component-card video").first().elementHandle();
  await page.mouse.move(8, 8);
  await page.evaluate(() => scrollBy(0, 1800));
  // The scheduler lets go about two seconds after a card leaves; a busy machine takes longer.
  await page.waitForFunction((video) => !video.querySelectorAll("source").length, old, { timeout: 10000 }).catch(() => assert.fail("offscreen recording kept its source"));
  await page.locator(".component-card").first().scrollIntoViewIfNeeded();
  await choose(page, "Original");
  await matched(page, "original");
  report.original = await movingCard(page, "/previews/");
  await page.reload();
  await matched(page, "original");
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), "original", "an explicit Original was not remembered");

  await choose(page, "Glass");
  const worn = (await matched(page, "glass")).find((card) => card.glass);
  await page.locator(`.component-card[href="${worn.href}"]`).first().click();
  await page.waitForURL((url) => url.pathname === worn.href);
  await page.frameLocator("#preview iframe").locator("[data-licensed-visual-style]").waitFor({ state: "attached", timeout: 30000 });
  assert.equal(new URL(page.url()).searchParams.get("visualStyle"), "glass");
  // Made by hand on the component page, worn by the gallery, and undone there in one press.
  await page.getByRole("group", { name: "Component style" }).getByRole("button", { name: /^Original/ }).click();
  await page.waitForFunction((key) => localStorage.getItem(key) === "original", KEY);
  await page.goBack();
  await matched(page, "original");
  await page.locator("[data-style-choice]").click();
  await matched(page, "default");
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), null, "letting go of a choice kept it");
  assert.equal(await page.locator("[data-style-choice]").count(), 0);
  await choose(page, "Glass");
  await matched(page, "glass");

  await page.goto(base);
  await page.mouse.move(8, 8);
  await page.locator('[data-conveyor-row="0"]').scrollIntoViewIfNeeded();
  await page.waitForFunction((prefix) => [...document.querySelectorAll("[data-conveyor-row] video")].some((video) => !video.paused && video.readyState >= 2 && video.videoWidth === 960 && video.currentSrc.includes(prefix + "conveyor/")), GLASS);
  report.conveyor = await page.locator("[data-conveyor-row] video").evaluateAll((videos) => { const live = videos.filter((video) => !video.paused && video.readyState >= 2); return { active: live.length, decoderCost: live.reduce((sum, video) => sum + (video.currentSrc.includes("/conveyor/") ? 0.5 : 1), 0) }; });
  assert.ok(report.conveyor.active > 0 && report.conveyor.active <= 12);
  assert.ok(report.conveyor.decoderCost <= 6);
  await page.getByRole("button", { name: "Pause conveyor", exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll("[data-conveyor-row] video").length === 0);
  await page.getByRole("button", { name: "Resume conveyor", exact: true }).click();
  await page.waitForFunction(() => [...document.querySelectorAll("[data-conveyor-row] video")].some((video) => !video.paused && video.readyState >= 2));
  assert.deepEqual(errors, []);
  await ctx.close();

  // Links and saved choices from Crayon open Glass.
  const retired = await context();
  await retired.addInitScript(() => { localStorage.setItem("dfa-component-style-v1", "crayon"); localStorage.setItem("dfa-component-theme-v1", "dark"); });
  const retiredPage = await retired.newPage();
  for (const query of ["", "?visualStyle=crayon&theme=dark"]) {
    assert.equal((await retiredPage.goto(`${base}/components${query}`)).status(), 200);
    await matched(retiredPage, "glass");
    // Pro cards arrive in Glass from the server, so the cards alone don't show that the old choice was read.
    await retiredPage.waitForFunction((key) => localStorage.getItem(key) === "glass", KEY);
  }
  await retired.close();

  for (const preference of ["reduced-motion", "save-data"]) {
    const ctx = await context(preference === "reduced-motion" ? { reducedMotion: "reduce" } : {});
    if (preference === "save-data") await ctx.addInitScript(() => { if (navigator.connection) Object.defineProperty(navigator.connection, "saveData", { configurable: true, get: () => true }); });
    const page = await ctx.newPage(), media = [];
    page.on("request", (request) => { if (request.resourceType() === "media") media.push(request.url()); });
    await page.goto(`${base}/components`);
    await choose(page, "Glass");
    await matched(page, "glass");
    await page.waitForTimeout(1200);
    assert.equal(await page.locator(".component-card source").count(), 0);
    assert.deepEqual(media, [], `${preference} still downloaded recordings`);
    report[preference] = { posterOnly: true };
    await ctx.close();
  }

  // Without a licence the films are public; the live material and source are not.
  const guest = await context({}, false), guestPage = await guest.newPage(), asked = [];
  guestPage.on("response", async (response) => { if (response.url().includes("/api/styles/")) asked.push(await response.text().catch(() => "")); });
  await guestPage.goto(`${base}${worn.href}?visualStyle=glass`);
  await guestPage.getByText("Recorded in Glass, which comes with Pro.", { exact: true }).waitFor();
  assert.equal(await guestPage.frameLocator("#preview iframe").locator("[data-licensed-visual-style]").count(), 0);
  assert(asked.length > 0 && asked.every((body) => !/--glass-|data:image/.test(body)), "licensed material reached a visitor without a licence");
  await guestPage.getByRole("button", { name: "Try it live in Original", exact: true }).click();
  await guestPage.locator("#preview video").waitFor({ state: "detached" });
  const slug = worn.href.split("/").pop();
  for (const path of [`/api/registry/${slug}?visualStyle=glass`, `/api/pro/source/${slug}?visualStyle=glass`, `/r/styles/glass/${slug}.json`]) {
    const response = await guest.request.get(base + path);
    const body = await response.text();
    // The site's own source panel answers 200 with a locked flag.
    assert([401, 403].includes(response.status()) || JSON.parse(body).locked === true, `${path} answered ${response.status()}`);
    assert(response.headers()["cache-control"].includes("no-store"));
    assert(!body.includes("DFA_GLASS_CSS"));
  }
  report.guestStillLocked = true;
  await guest.close();
  fs.writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
  console.log("Defaults, choices, matched films and posters, unloading, reduced motion and guest access passed.");
} catch (error) {
  fs.writeFileSync(`${out}/report.json`, JSON.stringify({ ...report, error: error.message }, null, 2));
  throw error;
} finally { await browser.close(); }
