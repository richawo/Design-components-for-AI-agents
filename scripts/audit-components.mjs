#!/usr/bin/env node
/** Browser quality gate. Run with a preview server: npm run audit:components -- --since=2026-10-10 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { launchChromium } from "./lib/browser.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name, fallback) =>
  args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ??
  fallback;
const base = option(
  "base",
  process.env.PREVIEW_BASE ?? "http://localhost:3100",
).replace(/\/$/, "");
const out = path.resolve(root, option("out", "test-results/quality"));
const since = option("since", "");
const requested = args.filter((a) => !a.startsWith("--"));
const workers = Math.max(1, Math.min(4, Number(option("workers", "2")) || 2));
const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const entries = ["free", "pro"].flatMap((tier) => {
  const dir = path.join(root, "registry", tier);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => !name.startsWith("_") && !name.startsWith("."))
    .flatMap((name) => {
      const file = path.join(dir, name, "meta.json");
      if (
        !fs.existsSync(file) ||
        !fs.existsSync(path.join(dir, name, `${name}.tsx`))
      )
        return [];
      const meta = JSON.parse(fs.readFileSync(file, "utf8"));
      return (!since || meta.added >= since) &&
        (!requested.length || requested.includes(meta.slug))
        ? [meta]
        : [];
    });
});
for (const slug of requested)
  if (!entries.some((m) => m.slug === slug))
    throw new Error(`No local component matched ${slug}`);
if (!entries.length) throw new Error("No components matched the selection.");
fs.mkdirSync(out, { recursive: true });

/** A fixed delay can finish before a queued iframe resize or theme update paints. */
async function paint(frame) {
  let timer;
  try {
    await Promise.race([
      frame.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("The preview did not paint within 10 seconds.")), 10000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function settle(frame, delay) {
  await paint(frame);
  await frame.waitForTimeout(delay);
  await paint(frame);
}

async function previewReady(frame, slug) {
  await frame
    .locator(`[data-preview-slug=${JSON.stringify(slug)}][data-preview-ready="true"]`)
    .waitFor({ state: "attached", timeout: 45000 });
  await frame.evaluate(() => document.fonts.ready);
}

async function geometry(frame) {
  return frame.evaluate(() => {
    const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
    return {
      viewportWidth: innerWidth,
      overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      duplicateIds: ids.filter((id, i) => ids.indexOf(id) !== i),
      brokenImages: [...document.images].filter((i) => i.complete && !i.naturalWidth && i.currentSrc).map((i) => i.currentSrc.slice(0, 200)),
      // Text wider or taller than the box that hides the rest of it, with no ellipsis to say so. A hint to look, not a failure.
      cutText: [...document.querySelectorAll("body *")].flatMap((e) => {
        const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (!own || !e.clientWidth || e.clientWidth < 4 || e.closest("[aria-hidden=true],[inert]")) return [];
        const c = getComputedStyle(e);
        if (c.visibility === "hidden" || c.textOverflow === "ellipsis" || c.webkitLineClamp !== "none") return [];
        const wide = c.overflowX !== "visible" && c.overflowX !== "auto" && c.overflowX !== "scroll" && e.scrollWidth > e.clientWidth + 2;
        const tall = c.overflowY !== "visible" && c.overflowY !== "auto" && c.overflowY !== "scroll" && e.scrollHeight > e.clientHeight + 4;
        return wide || tall ? [e.textContent.trim().slice(0, 80)] : [];
      }).slice(0, 12),
    };
  });
}
async function accessibility(frame) {
  if (!(await frame.evaluate(() => !!window.axe)))
    await frame.addScriptTag({ path: axePath });
  return frame.evaluate(async () => {
    const result = await window.axe.run(document.body, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      },
    });
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.map((n) => ({
        target: n.target,
        html: n.html,
        summary: n.failureSummary,
      })),
    }));
  });
}
async function stableAccessibility(frame) {
  const first = await accessibility(frame);
  if (!first.length) return { violations: [], transient: [] };
  // An entrance or streamed word can be halfway through a fade. Keep both observations as evidence.
  await settle(frame, 2400);
  return { violations: await accessibility(frame), transient: first };
}

async function screenshotTouch(page, frame, file) {
  // A body screenshot inside an 844px iframe clips everything below that frame.
  // Expand only for the capture, then restore the measured viewport for checks.
  const height = await frame.evaluate(() =>
    Math.max(
      844,
      document.documentElement.scrollHeight,
      document.body.scrollHeight,
    ),
  );
  await page.evaluate((height) => {
    document.querySelector("iframe").style.height = `${height}px`;
  }, height);
  await settle(frame, 100);
  await page.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 82 });
  await page.evaluate(() => {
    document.querySelector("iframe").style.height = "844px";
  });
  await paint(frame);
}

/** Light and dark are called theme, tone or surface depending on the component. */
function themesOf(meta) {
  for (const name of ["theme", "tone", "surface"]) {
    const prop = meta.props?.find((p) => p.name === name);
    if (!prop) continue;
    const values = (prop.options ?? []).map((o) => (typeof o === "string" ? o : o?.value));
    if (name === "theme" || (values.includes("light") && values.includes("dark")))
      return { name, values: ["dark", "light"] };
  }
  return { name: null, values: ["default"] };
}

/** Puts a preview inside a page of the same site, the way the component page does. */
async function embed(page, slug, height) {
  await page.goto(`${base}/robots.txt`);
  await page.evaluate(
    ({ slug, height }) => {
      document.body.innerHTML = "";
      const viewport = document.createElement("meta");
      viewport.name = "viewport";
      viewport.content = "width=device-width, initial-scale=1";
      document.head.appendChild(viewport);
      document.body.style.margin = "0";
      const iframe = document.createElement("iframe");
      iframe.style = `width:100vw;height:${height}px;border:0;display:block`;
      iframe.src = `/preview/${slug}`;
      document.body.appendChild(iframe);
    },
    { slug, height },
  );
  await page
    .frameLocator("iframe")
    .locator("body button, body section, body input, body svg, body canvas")
    .first()
    .waitFor({ timeout: 30000 });
  const content = page.frames().find((f) => f.url().includes(`/preview/${slug}`));
  if (!content) throw new Error("No preview frame");
  await previewReady(content, slug);
  return content;
}
async function sendProps(page, props) {
  await page.evaluate(
    (props) =>
      document
        .querySelector("iframe")
        .contentWindow.postMessage(
          { channel: "dfa-preview", type: "props", props, remount: true },
          location.origin,
        ),
    props,
  );
}

const browser = await launchChromium();
let cursor = 0;
const results = [];
try {
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (cursor < entries.length) {
        const meta = entries[cursor++];
        const dir = path.join(out, meta.slug);
        fs.mkdirSync(dir, { recursive: true });
        const result = {
          slug: meta.slug,
          tier: meta.tier,
          platform: meta.platform,
          errors: [],
          viewports: [],
          themes: [],
          reducedMotion: [],
        };
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
        });
        page.on("pageerror", (error) => result.errors.push(error.message));
        try {
          const response = await page.goto(`${base}/preview/${meta.slug}`, {
            waitUntil: "domcontentloaded",
            timeout: 120000,
          });
          if (!response?.ok())
            throw new Error(`Preview returned ${response?.status()}`);
          await previewReady(page, meta.slug);
          await settle(page, 2400);
          for (const width of meta.platform === "mobile"
            ? [360, 390, 430]
            : [320, 390, 768, 1024, 1440, 1920]) {
            await page.setViewportSize({ width, height: 900 });
            await settle(page, 350);
            const measurement = await geometry(page);
            result.viewports.push({ width, ...measurement });
            if (width === 1440)
              result.themes.push({
                theme: "default-desktop",
                ...measurement,
                ...(await stableAccessibility(page)),
              });
            await page.screenshot({
              path: path.join(dir, `${width}.jpg`),
              type: "jpeg",
              quality: 82,
              fullPage: meta.platform !== "mobile",
            });
          }
          await page.emulateMedia({ reducedMotion: "reduce" });
          await page.reload({ waitUntil: "domcontentloaded" });
          await previewReady(page, meta.slug);
          await settle(page, 2000);
          result.reducedMotion = await page.evaluate(() =>
            document
              .getAnimations()
              .filter((a) => a.playState === "running")
              .map((a) => ({
                target: a.effect?.target?.outerHTML?.slice(0, 240),
                timing: a.effect?.getTiming(),
              })),
          );
        } catch (error) {
          result.errors.push(String(error));
        } finally {
          await page.close();
        }

        // A component that offers light and dark has two desktop looks to stand behind.
        const themes = themesOf(meta);
        if (themes.name && meta.platform !== "mobile") {
          const desk = await browser.newPage({ viewport: { width: 1440, height: 900 } });
          desk.on("pageerror", (error) => result.errors.push(error.message));
          try {
            const content = await embed(desk, meta.slug, 900);
            for (const theme of themes.values) {
              await sendProps(desk, { [themes.name]: theme });
              await settle(content, 2400);
              result.themes.push({
                theme: `${theme}-desktop`,
                ...(await geometry(content)),
                ...(await stableAccessibility(content)),
              });
              await desk.screenshot({ path: path.join(dir, `${theme}-desktop.jpg`), type: "jpeg", quality: 82 });
            }
          } catch (error) {
            result.errors.push(String(error));
          } finally {
            await desk.close();
          }
        }

        // Coarse-pointer layouts are distinct from simply shrinking a desktop browser.
        const touch = await browser.newPage({
          viewport: { width: 390, height: 844 },
          hasTouch: true,
          isMobile: true,
        });
        touch.on("pageerror", (error) => result.errors.push(error.message));
        try {
          const content = await embed(touch, meta.slug, 844);
          await settle(content, 2400);
          for (const theme of themes.values) {
            if (themes.name) {
              await sendProps(touch, { [themes.name]: theme });
              await settle(content, 2000);
            }
            const scan = await stableAccessibility(content);
            const measurement = await geometry(content);
            result.themes.push({ theme, ...measurement, ...scan });
            await screenshotTouch(touch, content, path.join(dir, `${theme}-touch.jpg`));
            await touch.setViewportSize({ width: 320, height: 844 });
            await settle(content, 350);
            result.viewports.push({
              width: 320,
              touch: true,
              theme,
              ...(await geometry(content)),
            });
            await screenshotTouch(touch, content, path.join(dir, `${theme}-touch-320.jpg`));
            await touch.setViewportSize({ width: 390, height: 844 });
            await paint(content);
          }
        } catch (error) {
          result.errors.push(String(error));
        } finally {
          await touch.close();
        }
        result.passed =
          !result.errors.length &&
          result.viewports.every(
            (v) =>
              v.viewportWidth === v.width &&
              v.overflow <= 1 &&
              !v.brokenImages.length &&
              !v.duplicateIds.length,
          ) &&
          result.themes.every(
            (t) =>
              !t.violations.length &&
              t.viewportWidth ===
                (t.theme.endsWith("-desktop") ? 1440 : 390) &&
              t.overflow <= 1 &&
              !t.duplicateIds.length,
          ) &&
          !result.reducedMotion.length;
        fs.writeFileSync(
          path.join(dir, "audit.json"),
          JSON.stringify(result, null, 2) + "\n",
        );
        results.push(result);
        console.log(
          `${result.passed ? "PASS" : "FAIL"} ${meta.slug}: ${result.errors.length} runtime errors, ${result.themes.reduce((n, t) => n + t.violations.length, 0)} accessibility rules, ${result.reducedMotion.length} reduced-motion animations`,
        );
      }
    }),
  );
} finally {
  await browser.close();
}
results.sort((a, b) => a.slug.localeCompare(b.slug));
fs.writeFileSync(
  path.join(out, "audit.json"),
  JSON.stringify(results, null, 2) + "\n",
);
console.log(
  `${results.filter((r) => r.passed).length}/${results.length} passed. Review the screenshots in ${out}.`,
);
if (results.some((r) => !r.passed)) process.exitCode = 1;
