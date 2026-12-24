#!/usr/bin/env node
// Rebuild the GitHub README artwork from the public component recordings.
// Requires npm install, ffmpeg and a Chromium supported by scripts/lib/browser.mjs.
// No Pro source, credentials, network requests or running app are needed.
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
function film(input, output, { width, fps = FPS, quality = 62 }) {
  ffmpeg([...input, "-t", String(SECONDS), "-vf", `fps=${fps},scale=${width}:-2:flags=lanczos`,
    "-c:v", "libwebp_anim", "-quality", String(quality), "-compression_level", "3", "-loop", "0", "-an", output]);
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
  await open("hero.html", 1600, 1000, `<div class="grid">${glass.map(clip).join("")}</div>`, ".grid{width:1600px;height:1000px}");
  await sharp(await frame(2)).resize(1200).png({ quality: 85, palette: true, colors: 256 }).toFile(path.join(assets, "showcase-still.png"));
  for (let i = 0; i < FPS * SECONDS; i++) {
    fs.writeFileSync(path.join(scratch, `hero-${String(i).padStart(3, "0")}.png`), await frame(i / FPS));
  }
  film(["-framerate", String(FPS), "-i", path.join(scratch, "hero-%03d.png")], path.join(assets, "showcase.webp"), { width: 1200 });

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
    film(["-i", input], path.join(assets, `${slug}.webp`), { width: 720, fps: 15 });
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
