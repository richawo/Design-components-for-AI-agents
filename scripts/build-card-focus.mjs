#!/usr/bin/env node
/**
 * Finds where the interface sits in every gallery recording, so cards can show
 * it large instead of as a small thing in a big empty stage.
 *
 *   node scripts/build-card-focus.mjs            only media that changed
 *   node scripts/build-card-focus.mjs <slug>…    these components
 *   node scripts/build-card-focus.mjs --check    fails if a poster has no entry
 *
 * Writes content/card-focus.json: { slug: { s, x, y, lift?, v } }. `s` is the
 * zoom, `x` and `y` the shift in percent of the card, `lift` marks a near-black
 * stage the card may light, and `v` the size of the media it was measured from.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const previews = path.join(root, "public/previews");
const file = path.join(root, "content/card-focus.json");
const W = 160, H = 100;
/**
 * The interface may fill this much of the card's width and never grows past MAX.
 * A tall one may run off the bottom, as long as KEEP of its height stays in view.
 */
const FILL = 0.86, MAX = 1.8, KEEP = 0.6, FRAMES = 8;
/**
 * Where the interface sits when the light behind it moves too, so pixels can't
 * tell: left, top, right, bottom in percent of the recording.
 */
const FRAMED = JSON.parse(readFileSync(path.join(root, "content/card-frames.json"), "utf8"));
const args = process.argv.slice(2);
const known = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const slugs = readdirSync(previews).filter((name) => /^[a-z0-9-]+\.webp$/.test(name)).map((name) => name.slice(0, -5)).sort();
const version = (slug) => ["webp", "mp4"].map((ext) => { try { return statSync(path.join(previews, `${slug}.${ext}`)).size.toString(36); } catch { return "0"; } }).join("-");

if (args.includes("--check")) {
  const missing = slugs.filter((slug) => known[slug]?.v !== version(slug));
  if (missing.length) { console.error(`card focus: ${missing.length} out of date (${missing.slice(0, 5).join(", ")}). Run node scripts/build-card-focus.mjs`); process.exit(1); }
  console.log(`card focus: ${slugs.length} current`);
  process.exit(0);
}

/** Evenly spaced frames of the recording as raw RGB, cropped the way a card crops them. */
function frames(slug) {
  const video = path.join(previews, `${slug}.mp4`);
  if (!existsSync(video)) return Promise.resolve([]);
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", ["-v", "error", "-threads", "1", "-i", video, "-vf", `fps=2,scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}:0:0,format=rgb24`, "-frames:v", "24", "-f", "rawvideo", "-"]);
    const parts = [];
    child.stdout.on("data", (part) => parts.push(part));
    child.on("error", () => resolve([]));
    child.on("close", () => {
      const all = Buffer.concat(parts), size = W * H * 3, count = Math.floor(all.length / size);
      const step = Math.max(1, count / FRAMES);
      resolve(Array.from({ length: Math.min(FRAMES, count) }, (_, i) => all.subarray(Math.floor(i * step) * size, (Math.floor(i * step) + 1) * size)));
    });
  });
}

function fit(left, top, right, bottom) {
  const wide = right - left, tall = bottom - top;
  const s = Math.max(1, Math.min(MAX, (W * FILL) / wide, (H * FILL) / tall));
  const room = ((s - 1) / 2) * 100, place = (centre, size) => Number(Math.max(-room, Math.min(room, (0.5 - centre / size) * 100 * s)).toFixed(1));
  return { s: Number(s.toFixed(3)), x: place((left + right) / 2, W), y: place((top + bottom) / 2, H) };
}

function measure(images) {
  const [poster] = images;
  const at = (image, x, y) => [0, 1, 2].map((c) => image[(y * W + x) * 3 + c]);
  // The stage is flat when its border is one colour.
  const border = [];
  for (let x = 0; x < W; x += 3) border.push(at(poster, x, 1), at(poster, x, H - 2));
  for (let y = 0; y < H; y += 3) border.push(at(poster, 1, y), at(poster, W - 2, y));
  const stage = [0, 1, 2].map((c) => border.map((p) => p[c]).sort((a, b) => a - b)[border.length >> 1]);
  const far = (p, limit) => Math.max(...p.map((v, c) => Math.abs(v - stage[c]))) > limit;
  const flat = border.filter((p) => !far(p, 10)).length / border.length;
  const dark = Math.max(...stage) < 26;
  if (flat < 0.9) return { s: 1, x: 0, y: 0 };
  let left = W, right = 0, top = H, bottom = 0;
  for (const image of images) {
    // Ignore specks: a column or row counts once three of its pixels differ.
    const cols = new Uint16Array(W), rows = new Uint16Array(H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (far(at(image, x, y), 14)) { cols[x]++; rows[y]++; }
    for (let x = 0; x < W; x++) if (cols[x] > 2) { left = Math.min(left, x); right = Math.max(right, x + 1); }
    for (let y = 0; y < H; y++) if (rows[y] > 2) { top = Math.min(top, y); bottom = Math.max(bottom, y + 1); }
  }
  const lift = dark ? { lift: true } : {};
  if (right <= left || bottom <= top) return { s: 1, x: 0, y: 0, ...lift };
  const wide = right - left, tall = bottom - top;
  // A whole screen already fills the card. Moving it would cut off its header and bare the stage.
  if (wide > W * 0.9 && tall > H * 0.9) return { s: 1, x: 0, y: 0, ...lift };
  const s = Math.max(1, Math.min(MAX, (W * FILL) / wide, Math.max((H * FILL) / tall, H / (KEEP * tall))));
  const shift = (centre, size) => Number(((0.5 - centre / size) * 100 * s).toFixed(1));
  // When it runs off the card, frame the part that moves; otherwise centre it.
  let middle = (top + bottom) / 2;
  if (tall * s > H * FILL) {
    let sum = 0, weight = 0;
    for (const image of images.slice(2)) for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
      const i = (y * W + x) * 3, change = Math.abs(image[i] - images[1][i]);
      if (change > 12) { sum += y * change; weight += change; }
    }
    const view = H / s, margin = view * 0.07;
    const first = top - margin + view / 2, last = bottom + margin - view / 2;
    middle = Math.max(first, Math.min(last, weight ? sum / weight : first));
  }
  // Never pull the picture's own edge into view on a stage the card can't match.
  const room = ((s - 1) / 2) * 100, hold = (v) => (dark ? v : Math.max(-room, Math.min(room, v)));
  return { s: Number(s.toFixed(3)), x: hold(shift((left + right) / 2, W)), y: hold(shift(middle, H)), ...lift };
}

const only = args.filter((arg) => !arg.startsWith("--"));
const todo = (only.length ? only : slugs).filter((slug) => only.length || known[slug]?.v !== version(slug));
let next = 0;
await Promise.all(Array.from({ length: Math.max(2, Math.min(4, availableParallelism() >> 1)) }, async () => {
  while (next < todo.length) {
    const slug = todo[next++];
    const poster = await sharp(path.join(previews, `${slug}.webp`)).resize(W, H, { fit: "cover", position: "top" }).removeAlpha().raw().toBuffer();
    const frame = FRAMED[slug]?.map((value, i) => (value / 100) * (i % 2 ? H : W));
    known[slug] = { ...(frame ? fit(...frame) : measure([poster, ...(await frames(slug))])), v: version(slug) };
  }
}));
const sorted = Object.fromEntries(slugs.map((slug) => [slug, known[slug]]).filter(([, entry]) => entry));
writeFileSync(file, `{\n${Object.entries(sorted).map(([slug, entry]) => `  ${JSON.stringify(slug)}: ${JSON.stringify(entry)}`).join(",\n")}\n}\n`);
console.log(`card focus: ${todo.length} measured, ${Object.values(sorted).filter((entry) => entry.s > 1.05).length} of ${slugs.length} brought closer`);
