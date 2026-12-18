import fs from "node:fs";
import path from "node:path";
import { launchChromium } from "../../scripts/lib/browser.mjs";

// A pending Next navigation leaves the catalogue connected until its route is
// ready. Its recordings must release their downloads during that interval.
const base = (process.env.TEST_BASE || "http://127.0.0.1:4189").replace(/\/$/, "");
const out = process.env.TEST_OUT || "test-results/site-performance/gallery-navigation-media.json";
const browser = await launchChromium({ args: [] });
const reports = [];
fs.mkdirSync(path.dirname(out), { recursive: true });
try {
  for (const keyboard of [false, true]) {
    const page = await browser.newPage({ viewport: { width: keyboard ? 390 : 1440, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route(url => url.pathname === "/components/three-globe-arcs" && url.searchParams.has("_rsc"), async route => {
      await gate;
      await route.continue().catch(() => {});
    });
    try {
      await page.goto(base + "/components?q=Globe", { waitUntil: "load" });
      await page.locator('[data-gallery-ready="true"]').waitFor();
      const link = page.locator('main a[href="/components/three-globe-arcs"]').first();
      await link.scrollIntoViewIfNeeded();
      await page.waitForFunction(() => [...document.querySelectorAll('main a[href="/components/three-globe-arcs"] video')].some(video => video.querySelector("source[src]") && video.readyState >= 2));
      await page.evaluate(() => { window.__leavingCard = document.querySelector('main a[href="/components/three-globe-arcs"]'); });
      if (keyboard) { await link.focus(); await link.press("Enter"); }
      else await link.click();
      await page.locator('[data-route-pending="true"]').waitFor();
      await page.waitForTimeout(250);
      const pending = await page.evaluate(() => ({
        connected: window.__leavingCard.isConnected,
        pathname: location.pathname,
        sources: window.__leavingCard.querySelectorAll("video source[src]").length,
        allStopped: [...window.__leavingCard.querySelectorAll("video")].every(video => video.paused && video.readyState === 0),
        poster: !!window.__leavingCard.querySelector("img")?.complete,
      }));
      await page.screenshot({ path: out.replace(/\.json$/, keyboard ? "-keyboard-phone.png" : "-pointer-desktop.png") });
      // Superseding the pending route must settle its feedback, then returning
      // to the catalogue must restore normal recordings without a page reload.
      if (keyboard) {
        await page.getByRole("button", { name: "Open menu" }).click();
        await page.locator('#mobile-nav a[href="/pricing"]').first().click();
      } else await page.locator('header nav a[href="/pricing"]').click();
      await page.waitForURL("**/pricing");
      release();
      await page.waitForTimeout(350);
      const superseded = await page.evaluate(() => ({ pathname: location.pathname, pending: document.querySelectorAll('[data-route-pending="true"]').length }));
      await page.goBack({ waitUntil: "domcontentloaded" });
      await page.locator('[data-gallery-ready="true"]').waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll('main a[href="/components/three-globe-arcs"] video')].some(video => video.querySelector("source[src]") && video.readyState >= 2));
      const restored = await page.evaluate(() => ({ pathname: location.pathname, sources: document.querySelectorAll('main a[href="/components/three-globe-arcs"] video source[src]').length }));
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.waitForFunction(() => !document.querySelector('main a[href="/components/three-globe-arcs"] video source[src]'));
      reports.push({ keyboard, pending, superseded, restored, errors, ok: pending.connected && pending.pathname === "/components" && pending.sources === 0 && pending.allStopped && pending.poster && superseded.pathname === "/pricing" && superseded.pending === 0 && restored.pathname === "/components" && restored.sources > 0 && errors.length === 0 });
    } finally { release(); await page.close(); }
  }
} finally { await browser.close(); }
const result = { summary: { ok: reports.length === 2 && reports.every(report => report.ok) }, reports };
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result));
if (!result.summary.ok) process.exitCode = 1;
