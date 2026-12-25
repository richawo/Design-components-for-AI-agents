// Uses each whole screen the way its owner would. Run: PREVIEW_BASE=http://localhost:3000 node tests/browser/screens-probe.mjs [slug]
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { launchChromium } from "../../scripts/lib/browser.mjs";
import { mountFixture } from "../../scripts/lib/component-fixture.mjs";
const requested = new Set(process.argv.slice(2));
const cases = fs
  .readdirSync("tests/browser/screens")
  .filter((file) => file.endsWith(".mjs"))
  .map((file) => file.slice(0, -4))
  .filter((slug) => !requested.size || requested.has(slug));
const browser = await launchChromium();
let failed = 0;
try {
  for (const slug of cases) {
    if (!fs.existsSync(`registry/pro/${slug}`)) continue;
    // These open the preview frame themselves, so each one runs on its own.
    if (fs.readFileSync(`tests/browser/screens/${slug}.mjs`, "utf8").includes('"./session.mjs"')) {
      const { status, stdout, stderr } = spawnSync(process.execPath, [`tests/browser/screens/${slug}.mjs`], { encoding: "utf8" });
      if (status) { failed++; console.error(`${slug}: FAILED\n${stdout.split("\n").filter((line) => line.startsWith("FAIL")).join("\n")}\n${stderr}`); } else console.log(`${slug}: ${stdout.trim().split("\n").at(-1)}`);
      continue;
    }
    const { check, checkTouch } = await import(`./screens/${slug}.mjs`);
    for (const [kind, run, options] of [
      ["desktop", check, { viewport: { width: 1440, height: 900 } }],
      ["phone", checkTouch, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
    ]) {
      if (!run) continue;
      const page = await browser.newPage({ ...options, reducedMotion: "reduce" });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const mount = (code) => mountFixture(page, slug, "pro", code, { frameStyle: "margin:0" });
      try {
        await run({ page, mount, assert });
        assert.deepEqual(errors, []);
        console.log(`${slug} ${kind}: passed`);
      } catch (error) {
        failed++;
        console.error(`${slug} ${kind}: ${error.stack}${errors.length ? `\nPage errors: ${errors.join("; ")}` : ""}`);
      } finally {
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}
if (failed) process.exitCode = 1;
