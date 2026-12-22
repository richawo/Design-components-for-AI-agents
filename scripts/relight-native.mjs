#!/usr/bin/env node
// Puts native recordings on a daylit stage for the light site. The phone's own pixels are untouched,
// so a new take is only needed when the component changes:
//
//   node scripts/relight-native.mjs [slug …]
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { phoneStage } from "./lib/phone-stage.mjs";

const root = path.resolve(import.meta.dirname, ".."), previews = path.join(root, "public/previews"), out = path.join(previews, "light");
const wanted = process.argv.slice(2);
const slugs = JSON.parse(fs.readFileSync(path.join(root, "registry/__generated__/index.json"), "utf8")).filter((entry) => entry.platform === "mobile" && (!wanted.length || wanted.includes(entry.slug))).map((entry) => entry.slug);
const width = 1280, height = 800, h = 700, w = Math.round((390 / 844) * h);
const stage = await sharp(Buffer.from(phoneStage({ width, height, w, h, day: true }))).png().toBuffer();
const overlay = path.join(root, "test-results/phone-stage.png");
fs.mkdirSync(path.dirname(overlay), { recursive: true });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(overlay, stage);
for (const slug of slugs) {
  const film = path.join(previews, `${slug}.mp4`), poster = path.join(previews, `${slug}.webp`);
  if (!fs.existsSync(film) || !fs.existsSync(poster)) { console.log(`${slug}: no recording yet`); continue; }
  const size = await sharp(poster).metadata();
  if (size.width !== width || size.height !== height) throw new Error(`${slug}: poster is ${size.width}x${size.height}, expected ${width}x${height}`);
  const temporary = path.join(out, `${slug}.tmp.mp4`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", film, "-i", overlay, "-filter_complex", "[0:v][1:v]overlay=0:0,format=yuv420p", "-an", "-c:v", "libx264", "-preset", "slow", "-tune", "animation", "-crf", "22", "-profile:v", "high", "-movflags", "+faststart", temporary]);
  fs.renameSync(temporary, path.join(out, `${slug}.mp4`));
  await sharp(poster).composite([{ input: stage }]).webp({ quality: 88 }).toFile(path.join(out, `${slug}.webp`));
  console.log(`${slug}: ${Math.round(fs.statSync(path.join(out, `${slug}.mp4`)).size / 1024)} KB`);
}
