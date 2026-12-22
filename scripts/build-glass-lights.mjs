#!/usr/bin/env node
/**
 * Draw the lights behind the Glass style and inline them as tiny images.
 *
 *   DFA_NATIVE_GL=1 node scripts/build-glass-lights.mjs [--preview=<dir>]
 *
 * The picture is the scene shader from lib/optics.tsx, so the style and the
 * Glass & light collection share one light. Output: lights.json in the private
 * style folder, one AVIF data URI under 4 KB per light.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { launchChromium } from "./lib/browser.mjs";

const root = path.resolve(import.meta.dirname, "..");
const preview = process.argv.find((a) => a.startsWith("--preview="))?.slice(10);
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
const target = path.join(root, "registry/pro/_styles/glass/lights.json");
const WIDTH = 640, HEIGHT = 400, BUDGET = 4096;

/** scene: dark lights sit behind smoked panes, pale ones behind milk. */
const LIGHTS = {
  dawn: { scene: "dark", seed: 0.4, deep: [18, 16, 34], body: [196, 84, 66], light: [236, 164, 118], glint: [255, 236, 214] },
  ember: { scene: "dark", seed: 2.3, deep: [22, 6, 8], body: [172, 48, 22], light: [240, 140, 84], glint: [255, 228, 196] },
  glacier: { scene: "dark", seed: 1.1, deep: [4, 12, 26], body: [20, 74, 122], light: [118, 184, 216], glint: [236, 250, 255] },
  meadow: { scene: "dark", seed: 3.6, deep: [6, 16, 14], body: [22, 78, 66], light: [142, 186, 138], glint: [240, 248, 220] },
  iris: { scene: "dark", seed: 5.2, deep: [12, 8, 34], body: [70, 52, 136], light: [160, 140, 226], glint: [246, 238, 255] },
  rose: { scene: "dark", seed: 4.4, deep: [26, 8, 26], body: [138, 44, 70], light: [230, 146, 148], glint: [255, 236, 236] },
  dusk: { scene: "dark", seed: 6.7, deep: [8, 12, 34], body: [70, 84, 168], light: [240, 162, 138], glint: [255, 234, 214] },
  graphite: { scene: "dark", seed: 7.9, deep: [7, 7, 10], body: [66, 68, 78], light: [168, 172, 186], glint: [250, 250, 255] },
  pearl: { scene: "light", lift: [150, 151, 158], seed: 1.8, deep: [186, 190, 206], body: [222, 224, 234], light: [246, 246, 250], glint: [255, 255, 255] },
  shell: { scene: "light", lift: [168, 146, 138], seed: 0.4, deep: [226, 184, 176], body: [244, 212, 196], light: [255, 238, 224], glint: [255, 255, 255] },
  lilac: { scene: "light", lift: [158, 148, 184], seed: 5.2, deep: [196, 184, 226], body: [220, 212, 242], light: [246, 240, 254], glint: [255, 255, 255] },
  sage: { scene: "light", lift: [146, 164, 150], seed: 3.6, deep: [182, 206, 188], body: [212, 230, 216], light: [242, 250, 240], glint: [255, 255, 255] },
  sky: { scene: "light", lift: [138, 156, 180], seed: 3.1, deep: [164, 194, 226], body: [200, 222, 242], light: [236, 246, 254], glint: [255, 255, 255] },
};

/**
 * Six ways to light the same colours. "ribbons" is the scene from lib/optics.tsx,
 * shared with the Glass & light collection; the others are drawn here. `u` runs
 * 0 to 1 from the top left, `q` is centred with square units, `v` picks one of
 * two arrangements. Each returns a level from 0 (deep) to 1 and a glint on top.
 */
const SHAPES = {
  ribbons: null,
  // One soft horizon, seen from low down.
  horizon: `vec2 shape(vec2 u, vec2 q, float v){
    float bend = v < .5 ? .10*q.x*q.x + .03*sin(q.x*1.7) : -.16*q.x + .05*sin(q.x*2.1+1.);
    float y = q.y + (v < .5 ? .10 : -.04) - bend, above = exp(-max(-y,0.)*2.7), below = exp(-max(y,0.)*7.);
    float side = .55 + .45*exp(-pow(q.x*.9 - (v < .5 ? .35 : -.5), 2.));
    float l = y < 0. ? above*.86 : below*.86 + .10*exp(-y*1.6);
    return vec2(l*side, exp(-abs(y)*46.)*side*side*.95);
  }`,
  // Light falling through water from above.
  pool: `vec2 shape(vec2 u, vec2 q, float v){
    vec2 c = v < .5 ? vec2(-.26,-.52) : vec2(.44,-.46), e = v < .5 ? vec2(.62,.10) : vec2(-.55,.24), k = vec2(.62,1.);
    float r = length((q - c)*k), s = length((q - e)*k), fall = exp(-r*r*1.35);
    float wave = sin(r*17. - .6) + .55*sin(s*13. + 1.4) + .3*sin((r + s)*9.), w = clamp(.5 + .30*wave, 0., 1.);
    return vec2(fall*(.30 + .62*pow(w, 1.6)) + .06*pow(w, 2.), pow(w, 9.)*fall*fall*.85);
  }`,
  // Tall, slow curtains.
  curtains: `vec2 shape(vec2 u, vec2 q, float v){
    float side = v < .5 ? 1. : -1., x = q.x*side + .06*sin(q.y*1.5 + .6) + q.y*.07;
    float a = x*9.4 + 1.2*sin(x*2.3 + .9) + .45*sin(x*6.1 + 2.2 + q.y*.5), f = .5 + .5*sin(a), fold = pow(f, 1.25);
    float wide = .36 + .64*exp(-pow(x*.95 + .22, 2.)*1.7), fall = mix(1., .40, smoothstep(-.6, .58, v < .5 ? q.y : -q.y));
    return vec2((.13 + .80*fold)*wide*fall, pow(f, 16.)*wide*wide*fall*.6);
  }`,
  // The lit rim of something very large.
  arc: `vec2 shape(vec2 u, vec2 q, float v){
    vec2 c = v < .5 ? vec2(.30, 1.32) : vec2(-1.02, -.86); float R = v < .5 ? 1.36 : 1.30, r = length(q - c) - R;
    vec2 n = normalize(q - c), key = v < .5 ? normalize(vec2(-.42,-1.)) : normalize(vec2(.95,.75)); float k = pow(clamp(dot(n, key)*.5 + .5, 0., 1.), 5.);
    float air = r > 0. ? exp(-r*3.1) : exp(r*8.5)*.95;
    return vec2(air*k*.95 + (r < 0. ? .10*k : .0), exp(-abs(r)*58.)*k);
  }`,
  // Fine parallel ridges, raked by one wide beam.
  ridges: `vec2 shape(vec2 u, vec2 q, float v){
    float t = v < .5 ? .62 : -.42; vec2 d = vec2(cos(t), sin(t)); float along = dot(q, vec2(-d.y, d.x)), across = dot(q, d);
    float x = across*7.6 + .55*sin(along*1.9 + across), f = fract(x), lit = f*f*(1. - smoothstep(.86, 1., f));
    float beam = exp(-pow(across*1.15 + along*.7 - (v < .5 ? .05 : -.2), 2.)*2.4) + .12;
    return vec2(beam*(.26 + .80*lit), pow(lit, 4.)*pow(beam, 2.)*.7);
  }`,
};
const wrap = (shape) => `#version 300 es
precision highp float; uniform vec2 size; uniform float seed, floor_; uniform vec3 deep, body, light, glint; out vec4 color;
${shape}
void main(){
  vec2 u = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y)/size, q = (u - .5)*vec2(size.x/size.y, 1.);
  vec2 s = shape(u, q, seed); float l = clamp(s.x, 0., 1.2);
  // Mid-tones are the body and the light blended and dimmed, as in the ribbons,
  // never the body alone; the blend drifts across the frame for a slight change of hue.
  vec3 tone = mix(body, light, clamp(.20 + .62*l + .13*sin(q.x*2.1 + q.y*1.4 + seed*2.4), 0., 1.));
  vec3 c = mix(deep*floor_, tone, smoothstep(0., .80, l)); c = mix(c, glint, clamp(s.y, 0., 1.)*.9);
  color = vec4(c, 1.);
}`;

/** The colour of the glass itself: each light's own hue, very dark or very pale. */
const TINT = {
  dawn: "49 21 23", ember: "47 20 12", glacier: "9 32 52", meadow: "12 37 31", iris: "33 25 66", rose: "51 19 35", dusk: "27 30 66", graphite: "31 34 44",
  pearl: "250 250 254", shell: "255 249 246", lilac: "250 247 255", sage: "248 253 249", sky: "246 251 255",
};

const source = fs.readFileSync(path.join(root, "lib/optics.tsx"), "utf8");
const shader = (name) => source.match(new RegExp("const " + name + " = `([\\s\\S]*?)`;"))?.[1];
const vertex = shader("VERTEX"), ribbons = shader("SCENE");
if (!vertex || !ribbons) throw new Error("The scene shader moved: check lib/optics.tsx");

const browser = await launchChromium();
const page = await browser.newPage();
const result = {};
try {
  for (const [hue, base] of Object.entries(LIGHTS).filter(([h]) => !only || only.split(",").includes(h))) for (const shape of Object.keys(SHAPES)) for (const turn of [0, 1]) {
    const name = `${hue}-${shape}${turn ? "-2" : ""}`, light = { ...base, seed: shape === "ribbons" ? base.seed + turn * 9.7 : turn }, fragment = shape === "ribbons" ? ribbons : wrap(SHAPES[shape]);
    const png = await page.evaluate(({ vertex, fragment, light, w, h }) => {
      const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
      const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true });
      const program = gl.createProgram();
      for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(program, s);
      }
      gl.linkProgram(program); gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const p = gl.getAttribLocation(program, "p"); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
      const at = (n) => gl.getUniformLocation(program, n);
      gl.uniform2f(at("size"), w, h); gl.uniform1f(at("time"), 0); gl.uniform2f(at("pointer"), 0, 0); gl.uniform1f(at("seed"), light.seed); gl.uniform1f(at("floor_"), light.scene === "light" ? 0.52 : 0.9);
      for (const k of ["deep", "body", "light", "glint"]) gl.uniform3fv(at(k), light[k].map((v) => v / 255));
      gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3);
      return canvas.toDataURL("image/png");
    }, { vertex, fragment, light, w: WIDTH * 2, h: HEIGHT * 2 });
    // Drawn at twice the size, then reduced: the crests stay smooth and the
    // shader's dither, which would cost most of the budget, averages away.
    const reduced = sharp(Buffer.from(png.split(",")[1], "base64")).resize(WIDTH, HEIGHT).blur(0.8);
    // Pale lights keep their folds but lose the black in them.
    if (light.scene === "light") reduced.linear(light.lift.map((v) => 1 - v / 255), light.lift);
    const full = await reduced.png().toBuffer();
    // The best quality that fits the budget; busy pictures give up size first.
    let bytes, small, quality = 0;
    for (const scale of [1, 0.8, 0.6]) {
      small = await sharp(full).resize(WIDTH * scale).png().toBuffer();
      for (let low = scale === 1 ? 36 : 30, high = 70; low <= high; ) { const q = (low + high) >> 1, tried = await sharp(small).avif({ quality: q, effort: 5, chromaSubsampling: "4:2:0" }).toBuffer(); if (Math.ceil(tried.length / 3) * 4 <= BUDGET - 32) { bytes = tried; quality = q; low = q + 1; } else high = q - 1; }
      if (bytes) break;
    }
    result[name] = { scene: light.scene, tint: TINT[hue], image: "data:image/avif;base64," + bytes.toString("base64") };
    console.log(name.padEnd(20), result[name].image.length + " B", "q" + quality);
    if (preview) await sharp(bytes).resize(1280, 800).jpeg({ quality: 90 }).toFile(path.join(preview, name + ".jpg"));
  }
} finally { await browser.close(); }
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(only ? { ...JSON.parse(fs.readFileSync(target, "utf8")), ...result } : result, null, 1) + "\n");
