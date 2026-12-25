// Opens a whole screen in the preview frame, the way the site shows it, and uses it as a person would.
//   PREVIEW_BASE=http://localhost:3000 node tests/browser/screens/<slug>.mjs [session ...]
import { launchChromium } from "../../../scripts/lib/browser.mjs";
const base = process.argv.find((one) => one.startsWith("--base="))?.slice(7) ?? process.env.PREVIEW_BASE ?? "http://localhost:3000";
/** A busy machine draws slowly, so waits are for motion to end and frames to come steadily, never for a fixed time. */
const settle = (frame) => frame.evaluate(() => new Promise((done) => {
  const began = performance.now(); let last = began, calm = 0;
  const tick = () => { const now = performance.now(), busy = document.getAnimations().some((one) => one.playState === "running" && one.effect?.getTiming().iterations !== Infinity); calm = !busy && now - last < 120 ? calm + 1 : 0; last = now; if (calm > 5 || now - began > 9000) done(); else requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}));
export async function use(slug, sessions) {
  const only = process.argv.slice(2).filter((one) => !one.startsWith("--")), browser = await launchChromium();
  let bad = 0, asked = 0;
  const check = (name, ok, more = "") => { asked++; if (!ok) { bad++; process.exitCode = 1; } console.log(ok ? "ok  " : "FAIL", name, ok ? "" : String(more).slice(0, 400)); };
  for (const [name, { width = 1440, height = 900, props = {}, reducedMotion = "no-preference", run }] of Object.entries(sessions)) {
    if (only.length && !only.includes(name)) continue;
    const touch = width < 500, context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion }), page = await context.newPage(), errors = [];
    page.on("pageerror", (error) => errors.push(String(error))); page.on("console", (message) => { if (message.type() === "error" && !/favicon/.test(message.text())) errors.push(message.text()); });
    await page.goto(`${base}/robots.txt`);
    await page.evaluate((src) => { document.head.innerHTML = '<meta name="viewport" content="width=device-width,initial-scale=1">'; document.body.style.margin = "0"; document.body.innerHTML = `<iframe src="${src}" style="border:0;width:100vw;height:100dvh;display:block"></iframe>`; }, `/preview/${slug}`);
    const frame = await (await page.waitForSelector("iframe")).contentFrame();
    await frame.waitForSelector('[role="region"][data-theme]', { timeout: 90_000 }); await page.waitForTimeout(500);
    const set = async (values) => { await page.evaluate((next) => document.querySelector("iframe").contentWindow.postMessage({ channel: "dfa-preview", type: "props", props: next }, location.origin), values); await page.waitForTimeout(500); };
    await set({ theme: "light", ...props });
    const still = async (ms = 120) => { await page.waitForTimeout(ms); await settle(frame); }, demo = (id) => frame.locator(`[data-demo="${id}"]`).first();
    const middle = async (id) => { const box = await (typeof id === "string" ? demo(id) : id).boundingBox(); return { ...box, cx: box.x + box.width / 2, cy: box.y + box.height / 2 }; };
    const ui = {
      page, frame, set, still, demo, middle, check,
      key: async (...keys) => { for (const key of keys) { await page.keyboard.press(key); await page.waitForTimeout(140); } await settle(frame); },
      said: async () => (await frame.locator("[role=status], [role=alert]").allInnerTexts()).join(" | "),
      /** Words that turn up in a message, given a few seconds to arrive. */
      hears: async (words) => { for (let n = 0; n < 40; n++) { if (words.test(await ui.said())) return true; await page.waitForTimeout(150); } return false; },
      shows: async (locator, count = 1) => { for (let n = 0; n < 40; n++) { if ((await locator.count()) === count) return true; await page.waitForTimeout(150); } return false; },
      at: () => frame.evaluate(() => { const one = document.activeElement; return one?.dataset.occ ?? one?.dataset.demo ?? one?.getAttribute("aria-label") ?? one?.tagName; }),
      pull: async (from, to, { drop = true, steps = 14 } = {}) => { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + 4, from.y + 5, { steps: 3 }); await page.mouse.move(to.x, to.y, { steps }); await settle(frame); if (drop) { await page.mouse.up(); await still(); } },
    };
    try { await run(ui); } catch (error) { check(`${name}: ran to the end`, false, error); }
    const over = await frame.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`${name}: nothing hangs over the side`, over <= 0, over);
    check(`${name}: no errors in the console`, !errors.length, errors.slice(0, 2).join(" "));
    await context.close();
  }
  await browser.close();
  console.log(bad ? `${bad} of ${asked} failed` : `all good, ${asked} checks`);
}
