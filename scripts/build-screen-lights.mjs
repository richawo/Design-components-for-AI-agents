#!/usr/bin/env node
/**
 * Draws the light behind each screen's glass look and writes it into the screen as two small pictures,
 * one for day and one for night. The picture is the scene shader from lib/optics.tsx, so a glass screen
 * and the Glass & light collection stand in the same light.
 *
 *   DFA_NATIVE_GL=1 node scripts/build-screen-lights.mjs [--preview=<dir>] [slug…]
 *
 * Every file that names the kit's `Screen` part has a line `const SCREEN_LIGHT = …;` under its
 * kit copy. Change a screen's hue or fold in SCREENS below, never in the file.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { launchChromium } from "./lib/browser.mjs";

const root = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2), preview = args.find((a) => a.startsWith("--preview="))?.slice(10), only = args.filter((a) => !a.startsWith("--"));
const WIDTH = 1120, HEIGHT = 700, BUDGET = 7168;

/** Shadow, body, light and glint, as in GLASS_PALETTES, for the day and the night of one hue. */
const HUES = {
  sky: { day: [[125, 185, 240], [174, 216, 251], [232, 245, 255]], night: [[3, 12, 30], [18, 82, 150], [126, 196, 240]] },
  peach: { day: [[243, 168, 139], [253, 206, 181], [255, 240, 229]], night: [[28, 8, 8], [176, 62, 34], [250, 160, 108]] },
  leaf: { day: [[150, 212, 178], [198, 236, 210], [243, 253, 232]], night: [[5, 18, 12], [32, 100, 62], [160, 214, 140]] },
  lilac: { day: [[182, 168, 243], [215, 204, 253], [245, 240, 255]], night: [[13, 9, 34], [78, 56, 160], [178, 158, 244]] },
  rose: { day: [[243, 157, 173], [251, 201, 209], [255, 238, 240]], night: [[28, 7, 20], [156, 42, 78], [244, 150, 162]] },
  sea: { day: [[120, 208, 208], [175, 233, 228], [232, 251, 248]], night: [[3, 18, 24], [14, 96, 108], [118, 212, 206]] },
  sand: { day: [[241, 200, 134], [251, 225, 180], [255, 246, 229]], night: [[26, 15, 5], [146, 88, 22], [244, 194, 112]] },
};
/** [hue, fold]: the fold is where the ribbons fall. Neighbours in the catalogue differ. */
const SCREENS = {
  "screen-agent-operations": ["sky", 1.1], "screen-shared-inbox": ["peach", 0.4], "screen-analytics": ["lilac", 5.2], "screen-calendar": ["leaf", 3.6],
  "screen-team-chat": ["rose", 4.4], "screen-accounts": ["sea", 10.8], "screen-project-tracker": ["sky", 12.1], "screen-knowledge-base": ["sand", 2.3],
  "screen-hiring": ["lilac", 14.9], "screen-invoicing": ["sea", 1.8], "screen-approvals": ["peach", 10.1], "screen-retention": ["sky", 6.7],
  "screen-admin-console": ["rose", 14.1], "screen-back-office": ["leaf", 13.3],
  "auth-sso-setup": ["sky", 3.1], "auth-two-factor-setup": ["lilac", 1.1], "billing-purchase-flow": ["peach", 12.1], "data-import-wizard": ["sea", 5.2], "devtools-api-keys": ["sand", 10.1],
};

const optics = fs.readFileSync(path.join(root, "lib/optics.tsx"), "utf8"), shader = (name) => optics.match(new RegExp("const " + name + " = `([\\s\\S]*?)`;"))?.[1];
const vertex = shader("VERTEX"), fragment = shader("SCENE");
if (!vertex || !fragment) throw new Error("The scene shader moved: check lib/optics.tsx");
if (preview) fs.mkdirSync(preview, { recursive: true });
const browser = await launchChromium(), page = await browser.newPage();

async function draw(colours, seed, day) {
  const png = await page.evaluate(({ vertex, fragment, colours, seed, day, w, h }) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h }), gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true }), program = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(program, s); }
    gl.linkProgram(program); gl.useProgram(program); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, "p"), at = (name) => gl.getUniformLocation(program, name); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(at("size"), w, h); gl.uniform1f(at("time"), 0); gl.uniform2f(at("pointer"), 0, 0); gl.uniform1f(at("seed"), seed);
    const [deep, body, light] = colours; for (const [name, value] of Object.entries({ deep, body, light, glint: [255, 255, 255], dusk: day ? deep : [0, 0, 0] })) if (at(name)) gl.uniform3fv(at(name), value.map((v) => v / 255));
    if (at("floor_")) gl.uniform1f(at("floor_"), 0.9);
    gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); return canvas.toDataURL("image/png");
  }, { vertex, fragment, colours, seed, day, w: WIDTH * 2, h: HEIGHT * 2 });
  const full = await sharp(Buffer.from(png.split(",")[1], "base64")).resize(WIDTH, HEIGHT).blur(1).png().toBuffer();
  let bytes;
  for (const scale of [1, 0.8, 0.64]) {
    const small = await sharp(full).resize(Math.round(WIDTH * scale)).png().toBuffer();
    for (let low = 34, high = 64; low <= high; ) { const q = (low + high) >> 1, tried = await sharp(small).avif({ quality: q, effort: 5, chromaSubsampling: "4:2:0" }).toBuffer(); if (Math.ceil(tried.length / 3) * 4 <= BUDGET) { bytes = tried; low = q + 1; } else high = q - 1; }
    if (bytes) break;
  }
  if (!bytes) throw new Error("No quality fits the budget");
  // What the page's glass averages to over this light: an opaque stand-in for anything that must hide what slides under it.
  const { channels } = await sharp(full).stats(), [glass, alpha] = day ? [[255, 255, 255], 0.66] : [[12, 12, 16], 0.68];
  const tint = "#" + channels.slice(0, 3).map(({ mean }, i) => Math.round(mean * (1 - alpha) + glass[i] * alpha).toString(16).padStart(2, "0")).join("");
  return { bytes, tint };
}
try {
  for (const [slug, [hue, seed]] of Object.entries(SCREENS)) {
    if (only.length && !only.includes(slug)) continue;
    const file = path.join(root, "registry/pro", slug, `${slug}.tsx`), code = fs.readFileSync(file, "utf8"), day = await draw(HUES[hue].day, seed, true), night = await draw(HUES[hue].night, seed, false);
    if (preview) for (const [tone, bytes] of [["day", day], ["night", night]]) await sharp(bytes.bytes).resize(1120, 700).jpeg({ quality: 88 }).toFile(path.join(preview, `${slug}-${tone}.jpg`));
    const side = ({ bytes, tint }) => `{ tint: "${tint}", image: "data:image/avif;base64,${bytes.toString("base64")}" }`, line = `/** The light behind the glass look, by day and by night. */\nconst SCREEN_LIGHT = { light: ${side(day)}, dark: ${side(night)} };`;
    const old = /\/\*\* The light behind the glass look, by day and by night\. \*\/\nconst SCREEN_LIGHT = .*;/;
    const next = old.test(code) ? code.replace(old, () => line) : code.replace(/\/\* @screen-kit end \*\/\n/, (end) => `${end}\n${line}\n`);
    if (next === code && !old.test(code)) throw new Error(`${slug}: no screen kit to put the light under`);
    if (next !== code) fs.writeFileSync(file, next);
    console.log(slug.padEnd(26), hue.padEnd(6), day.tint, night.tint);
  }
} finally { await browser.close(); }
