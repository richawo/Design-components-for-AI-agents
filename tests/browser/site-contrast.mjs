/**
 * Reads every piece of site text against the pixels actually behind it, in the
 * light and dark shells. Panes are translucent over a coloured wash, so the
 * computed background alone would say nothing.
 *
 *   node tests/browser/site-contrast.mjs [--base=http://localhost:3100] [path…]
 */
import sharp from "sharp";
import { launchChromium } from "../../scripts/lib/browser.mjs";

const args = process.argv.slice(2), base = args.find((a) => a.startsWith("--base="))?.slice(7) ?? "http://localhost:3100";
const only = args.filter((a) => a.startsWith("/"));
const pages = only.length ? only : ["/", "/components", "/components/date-booking-slots", "/components/command-palette", "/blocks", "/pricing", "/docs", "/docs/agents", "/blog", "/account", "/categories/glass"];
const luminance = (rgb) => rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

const browser = await launchChromium();
let short = 0;
try {
  for (const theme of ["light", "dark"]) for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    await context.addInitScript((value) => localStorage.setItem("dfa-site-theme", value), theme);
    const page = await context.newPage();
    for (const path of pages) {
      await page.goto(base + path, { waitUntil: "load", timeout: 90_000 });
      await page.waitForTimeout(1500);
      const steps = Math.min(5, Math.ceil((await page.evaluate(() => document.documentElement.scrollHeight)) / 900)), seen = new Set();
      for (let step = 0; step < steps; step++) {
        await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), step * 900);
        await page.waitForTimeout(500);
        const texts = await page.evaluate(() => {
          const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), found = [];
          const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          while (walk.nextNode()) {
            const text = walk.currentNode.textContent.trim(), el = walk.currentNode.parentElement;
            if (!text || !el || el.closest(".sr-only,[aria-hidden=true],[inert],:disabled,.shiki,nextjs-portal,script,style")) continue;
            const range = document.createRange(); range.selectNodeContents(walk.currentNode);
            const r = range.getBoundingClientRect(), lineRects = [...range.getClientRects()], style = getComputedStyle(el);
            if (r.width < 3 || r.height < 6 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth || style.visibility === "hidden" || style.color === "rgba(0, 0, 0, 0)") continue;
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            if (!top || !(top === el || el.contains(top) || top.contains(el))) continue;
            let opacity = 1; for (let up = el; up; up = up.parentElement) opacity *= Number(getComputedStyle(up).opacity);
            if (opacity < 0.9) continue;
            canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = style.color; canvas.fillRect(0, 0, 1, 1);
            const size = parseFloat(style.fontSize), large = size >= 24 || (size >= 18.6 && Number(style.fontWeight) >= 700);
            // A floating panel can cover one part of a text range while its centre
            // remains visible. Sample only the pixels still painted by this
            // element, so that panel's background is tested with its own text.
            const samples = [];
            for (let y = Math.floor(r.top); y < r.bottom; y += 3) for (let x = Math.floor(r.left); x < r.right; x += 4) {
              // A wrapped text node's bounding box also covers sibling links.
              // Their visible underlines are not this text's background.
              if (!lineRects.some((line) => x >= line.left && x < line.right && y >= Math.floor(line.top) && y < line.bottom)) continue;
              const painted = document.elementFromPoint(x, y);
              if (painted && (painted === el || el.contains(painted) || painted.contains(el))) samples.push({ x, y });
            }
            found.push({ text: text.slice(0, 40), color: [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3), need: large ? 3 : 4.5, samples });
          }
          return found;
        });
        const hide = await page.addStyleTag({ content: "*{color:transparent!important;text-shadow:none!important;caret-color:transparent!important;transition:none!important}.site-silver-text{background:none!important}" });
        const { data, info } = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        await hide.evaluate((node) => node.remove());
        for (const t of texts) {
          let worst = 99;
          const ink = luminance(t.color), values = [];
          for (const { x, y } of t.samples) { const i = (y * info.width + x) * 3; if (i >= 0 && i + 2 < data.length) values.push(ratio(ink, luminance([data[i], data[i + 1], data[i + 2]]))); }
          values.sort((a, b) => a - b); worst = values[Math.floor(values.length * 0.05)] ?? 99;
          if (worst >= t.need || seen.has(t.text)) continue;
          seen.add(t.text); short++;
          console.log(`${theme} ${width} ${path}  ${worst.toFixed(2)} < ${t.need}  "${t.text}"`);
        }
      }
    }
    await context.close();
  }
} finally { await browser.close(); }
console.log(short ? `${short} pieces of text fall short` : "Every piece of text reads clearly in both themes");
process.exitCode = short ? 1 : 0;
