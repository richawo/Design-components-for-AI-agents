#!/usr/bin/env node
// Films a native app on a tablet with a phone beside it, doing the same thing at the same moment:
// the card's whole point is that one file suits both. Writes the dark edition to public/previews and
// the light one to public/previews/light, each with its poster.
//
//   node scripts/record-apps.mjs [slug...] [--base=http://localhost:3100] [--surface=light|dark] [--max-kb=1100]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { deviceStage } from "./lib/phone-stage.mjs";

const root = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const flag = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const base = flag("base", process.env.PREVIEW_BASE || "http://localhost:3100"), maxKb = Number(flag("max-kb", "1100"));
const surfaces = flag("surface") ? [flag("surface")] : ["dark", "light"];
const named = args.filter((a) => !a.startsWith("--"));
const apps = fs.readdirSync(path.join(root, "registry/pro")).filter((slug) => {
  const file = path.join(root, "registry/pro", slug, "meta.json");
  return fs.existsSync(file) && JSON.parse(fs.readFileSync(file, "utf8")).blockType === "app";
});
const slugs = named.length ? named : apps;
const W = 1280, H = 800;
const TABLET = { x: 56, y: 76, w: 932, h: 648, r: 26 }, PHONE = { x: 952, y: 128, w: 272, h: 588, r: 36 };
const ffmpeg = (...rest) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...rest]);
const seconds = (file) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim());

async function film(slug, surface) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `dfa-app-${slug}-`));
  try {
    for (const device of ["tablet", "phone"]) execFileSync(process.execPath, [path.join(root, "scripts/record-demos.mjs"), slug, `--device=${device}`, ...(surface === "light" ? ["--surface=light"] : []), `--base=${base}`, "--frame-stepped", "--frame-step-fps=30", "--crf=12", "--max-kb=90000", `--out=${path.join(tmp, device)}`], { cwd: root, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, DFA_NATIVE_GL: "1" } });
    const clips = ["tablet", "phone"].map((device) => path.join(tmp, device, `${slug}.mp4`)), length = Math.max(...clips.map(seconds));
    const layers = deviceStage({ width: W, height: H, tablet: TABLET, phone: PHONE, day: surface === "light" });
    const files = await Promise.all(Object.entries(layers).map(async ([name, svg]) => { const file = path.join(tmp, `${name}.png`); await sharp(Buffer.from(svg)).png().toFile(file); return file; }));
    const [ground, tabletShape, phoneShade, phoneShape] = files;
    // Each screen is scaled, cut to its rounded shape, and set on the stage; the phone's body and shadow go between them.
    const cut = (from, shape, box, name) => `[${from}:v]scale=${box.w}:${box.h}:flags=lanczos,tpad=stop_mode=clone:stop_duration=4,format=rgba[${name}s];[${shape}:v]format=gray[${name}m];[${name}s][${name}m]alphamerge[${name}]`;
    const graph = [
      cut(0, 3, TABLET, "t"), cut(1, 5, PHONE, "p"),
      `[2:v][t]overlay=${TABLET.x}:${TABLET.y}[a]`, "[a][4:v]overlay=0:0[b]", `[b][p]overlay=${PHONE.x}:${PHONE.y},fps=30,format=yuv420p`,
    ].join(";");
    const still = (file) => ["-loop", "1", "-framerate", "30", "-i", file];
    const out = path.join(tmp, "film.mp4");
    for (let crf = 21; ; crf += 2) {
      ffmpeg("-i", clips[0], "-i", clips[1], ...still(ground), ...still(tabletShape), ...still(phoneShade), ...still(phoneShape), "-filter_complex", graph, "-t", length.toFixed(3), "-an", "-c:v", "libx264", "-preset", "slow", "-tune", "animation", "-crf", String(crf), "-profile:v", "high", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out);
      if (fs.statSync(out).size <= maxKb * 1024 || crf >= 29) break;
    }
    const kb = Math.round(fs.statSync(out).size / 1024);
    if (kb > maxKb) throw new Error(`${slug} is ${kb} KB; shorten its demo`);
    const folder = path.join(root, "public/previews", surface === "light" ? "light" : "");
    fs.mkdirSync(folder, { recursive: true });
    ffmpeg("-i", out, "-frames:v", "1", path.join(tmp, "poster.png"));
    await sharp(path.join(tmp, "poster.png")).webp({ quality: 84 }).toFile(path.join(folder, `${slug}.webp`));
    fs.copyFileSync(out, path.join(folder, `${slug}.mp4`));
    console.log(`${slug} ${surface}: ${kb} KB, ${length.toFixed(1)}s`);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

let failed = 0;
for (const slug of slugs) for (const surface of surfaces) try { await film(slug, surface); } catch (error) { failed++; console.error(`FAIL ${slug} ${surface}: ${error.message.split("\n")[0]}`); }
process.exitCode = failed ? 1 : 0;
