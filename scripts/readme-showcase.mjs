#!/usr/bin/env node
// Rebuild the GitHub README artwork from the public component recordings.
// Requires npm install, ffmpeg, img2webp (brew install webp) and a Chromium supported by scripts/lib/browser.mjs.
// No Pro source, credentials, network requests or running app are needed.
// Pass --only=showcase to rebuild just the band at the top of the README.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { launchChromium } from "./lib/browser.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assets = path.join(root, ".github", "assets");
const previews = path.join(root, "public", "previews");
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "design-readme-"));
const url = (file) => pathToFileURL(file).href;
const font = (pkg, file) => url(path.join(root, "node_modules", pkg, "files", file));
const sans = font("@fontsource-variable/geist", "geist-latin-wght-normal.woff2");
const mark = `<svg viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="8" fill="#ff7a45"/><rect x="6.5" y="6.5" width="6.5" height="6.5" rx="1.6" fill="#000"/><circle cx="18.25" cy="9.75" r="3.25" fill="#000"/><path d="M6.5 15h6.5v6.5A6.5 6.5 0 0 1 6.5 15Z" fill="#000"/><rect x="15" y="15" width="6.5" height="6.5" rx="3.25" fill="#000" opacity=".35"/></svg>`;
const fonts = `@font-face{font-family:Geist;src:url('${sans}');font-weight:100 900}`;
// Free components only: a visitor should be able to install whatever they see here.
const glass = ["glass-control-panel", "glass-now-playing", "glass-tab-bar", "glass-action-menu"];
const selections = ["hero-terminal-agent", "chart-portfolio", "agent-tool-call", "mobile-tab-bar"];
const FPS = 15;
const SECONDS = 6;
fs.mkdirSync(assets, { recursive: true });

function ffmpeg(args) {
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
}

// Animated WebP keeps the light behind the glass smooth, where a GIF palette bands it.
// Every frame is stored whole (-kmax 1): partial frames leave blocky patches in slow gradients.
function animate(prefix, output, { fps, quality }) {
  const frames = fs.readdirSync(scratch).filter((file) => file.startsWith(prefix)).sort().map((file) => path.join(scratch, file));
  execFileSync("img2webp", ["-loop", "0", "-kmin", "0", "-kmax", "1", "-d", String(Math.round(1000 / fps)), "-lossy", "-q", String(quality), "-m", "4", ...frames, "-o", output], { stdio: "ignore" });
}

function film(slug, output) {
  ffmpeg(["-i", path.join(previews, `${slug}.mp4`), "-t", String(SECONDS), "-vf", `fps=${FPS},scale=720:-2:flags=lanczos`, path.join(scratch, `${slug}-%03d.png`)]);
  animate(`${slug}-`, output, { fps: FPS, quality: 62 });
}

// The band at the top of the README: four recordings edge to edge, with no gaps.
// GitHub never autoplays a video in a README, so this is one looping image.
const BAND = { fps: 30, frames: 138, blend: 15, width: 440, height: 528, radius: 24 };
async function band() {
  const { fps, frames, blend, width, height, radius } = BAND;
  const taken = frames + blend;
  const clips = ["glass-action-menu", "glass-control-panel", "glass-now-playing", "glass-tab-bar"].map((slug, column) => {
    const input = path.join(previews, `${slug}.mp4`);
    const seconds = Number(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=duration", "-of", "csv=p=0", input], { encoding: "utf8" }).trim().replace(/,$/, ""));
    // Every recording is paced to the same length so the whole band shares one loop.
    ffmpeg(["-i", input, "-vf", `setpts=PTS*${taken / fps / seconds},fps=${fps},tpad=stop=-1:stop_mode=clone,crop=640:768,scale=${width}:${height}:flags=lanczos`,
      "-frames:v", String(taken), path.join(scratch, `clip-${column}-%03d.png`)]);
    return (index) => path.join(scratch, `clip-${column}-${String(index + 1).padStart(3, "0")}.png`);
  });
  const total = width * clips.length;
  const corners = Buffer.from(`<svg width="${total}" height="${height}"><rect width="${total}" height="${height}" rx="${radius}" fill="#fff"/></svg>`);
  for (let i = 0; i < frames; i++) {
    const layers = await Promise.all(clips.map(async (file, column) => {
      // Each column restarts at its own moment, so no restart is seen across the band.
      const at = (i + Math.round((column * frames) / clips.length)) % frames;
      let input = await sharp(file(at)).ensureAlpha().png().toBuffer();
      if (at < blend) {
        const t = (at + 1) / (blend + 1);
        const faded = await sharp(input).composite([{ input: Buffer.from([255, 255, 255, Math.round(255 * t * t * (3 - 2 * t))]), raw: { width: 1, height: 1, channels: 4 }, tile: true, blend: "dest-in" }]).png().toBuffer();
        input = await sharp(file(frames + at)).composite([{ input: faded }]).png().toBuffer();
      }
      return { input, left: column * width, top: 0 };
    }));
    const flat = await sharp({ create: { width: total, height, channels: 4, background: "#000" } }).composite(layers).png().toBuffer();
    await sharp(flat).composite([{ input: corners, blend: "dest-in" }]).png({ compressionLevel: 2 }).toFile(path.join(scratch, `band-${String(i).padStart(3, "0")}.png`));
  }
  await sharp(path.join(scratch, "band-040.png")).png({ quality: 90, palette: true, colors: 256 }).toFile(path.join(assets, "showcase-still.png"));
  animate("band-", path.join(assets, "showcase.webp"), { fps, quality: 66 });
}

await band();
if (process.argv.includes("--only=showcase")) {
  fs.rmSync(scratch, { recursive: true, force: true });
  process.exit(0);
}

const browser = await launchChromium();
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  const clip = (slug) => `<div><video src="${url(path.join(previews, `${slug}.mp4`))}" preload="auto" muted playsinline></video></div>`;
  const grid = `.grid{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:12px}.grid div{overflow:hidden;border-radius:22px}.grid video{display:block;width:100%;height:100%;object-fit:cover;transform:scale(1.3)}`;
  async function open(name, width, height, body, css) {
    await page.setViewportSize({ width, height });
    const source = path.join(scratch, name);
    fs.writeFileSync(source, `<!doctype html><html><head><meta charset="utf-8"><style>${fonts}*{box-sizing:border-box}html,body{margin:0;background:transparent;font-family:Geist,sans-serif}${grid}${css}</style></head><body>${body}</body></html>`);
    await page.goto(url(source), { waitUntil: "load" });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll("video")].map((video) => video.readyState >= 2
        ? Promise.resolve() : new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = reject; })));
    });
  }
  async function frame(t) {
    await page.evaluate(async (time) => {
      await Promise.all([...document.querySelectorAll("video")].map((video) => {
        video.pause();
        const next = Math.min(time, video.duration - 0.05);
        if (Math.abs(video.currentTime - next) < 0.001) return;
        return new Promise((resolve) => { video.addEventListener("seeked", resolve, { once: true }); video.currentTime = next; });
      }));
    }, t);
    return page.screenshot({ type: "png", omitBackground: true });
  }
  await open("social.html", 1280, 640, `<main><section>${mark}<h1>Design for AI</h1><p>React components for AI coding agents. Free and MIT to start.</p></section><div class="grid">${glass.map(clip).join("")}</div></main>`,
    `main{width:1280px;height:640px;background:#fff;color:#171719;display:grid;grid-template-columns:430px 1fr;gap:44px;padding:44px 44px 44px 60px}section{display:flex;flex-direction:column;justify-content:center}section svg{width:64px;height:64px}h1{margin:30px 0 0;font-size:60px;line-height:1.02;font-weight:600;letter-spacing:-3px}p{margin:20px 0 0;font-size:28px;line-height:1.35;letter-spacing:-.6px;color:#5c5c63}.grid video{transform:scale(1.5)}`);
  await sharp(await frame(2)).flatten({ background: "#fff" }).png({ palette: true, colors: 256, quality: 90 }).toFile(path.join(assets, "social-preview.png"));

  for (const theme of ["dark", "light"]) {
    await page.setViewportSize({ width: 620, height: 104 });
    await page.setContent(`<html><head><style>${fonts}html,body{margin:0;background:transparent}body{display:flex;align-items:center;justify-content:center;gap:19px;width:620px;height:104px;color:${theme === "dark" ? "#f4f4f2" : "#191919"};font:570 56px Geist;letter-spacing:-2px}svg{width:67px;height:67px}</style></head><body>${mark}<span>Design for AI</span></body></html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(assets, `wordmark-${theme}.png`), omitBackground: true });
  }
  await page.close();

  for (const slug of selections) {
    const input = path.join(previews, `${slug}.mp4`);
    if (!fs.existsSync(input)) throw new Error(`Missing public recording: ${slug}`);
    film(slug, path.join(assets, `${slug}.webp`));
    await sharp(path.join(previews, `${slug}.webp`)).resize(960).png().toFile(path.join(assets, `${slug}.png`));
  }
  for (const file of fs.readdirSync(assets).filter((file) => /\.(webp|png)$/.test(file))) {
    const bytes = fs.statSync(path.join(assets, file)).size;
    console.log(`${file}: ${(bytes / 1024).toFixed(0)} KB`);
  }
} finally {
  await browser.close();
  fs.rmSync(scratch, { recursive: true, force: true });
}
