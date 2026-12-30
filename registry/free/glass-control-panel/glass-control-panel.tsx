"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { Lamp, LampCeiling, LampDesk, LampFloor, Minus, Plus, Sun, ThermometerSun } from "lucide-react";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type GlassRoom = {
  on: boolean;
  /** Brightness, 0–100. */
  light: number;
  /** 0 is cool daylight, 100 is candlelight. */
  warmth: number;
  /** Target temperature in degrees. */
  target: number;
  /** Ids of the lamps that are switched on. */
  lamps: string[];
};

export type GlassLamp = { id: string; label: string; icon: ReactNode };

export type GlassControlPanelProps = {
  name?: string;
  /** Four lamps fill the grid. */
  lamps?: GlassLamp[];
  /** Controlled state of the room. */
  value?: GlassRoom;
  defaultValue?: GlassRoom;
  onChange?: (room: GlassRoom) => void;
  /** Measured temperature, shown beside the target. */
  indoor?: number;
  tone?: "dark" | "light";
  /** 0 is clear glass, 1 is fully frosted. */
  frost?: number;
  /** Your own media behind the glass. Without it, the scene is lit by the lamps. */
  backdrop?: GlassSource | null;
  className?: string;
};

/* ------------------------------------------------------------------ */
/* Tokens                                                              */
/* ------------------------------------------------------------------ */

const EASE = [0.22, 1, 0.36, 1] as const;
const PRESS = { type: "spring", stiffness: 480, damping: 24 } as const;
const SNAP = { type: "spring", stiffness: 380, damping: 22 } as const;
const MAX_UNIT = 116;
const GAP = 14;
/** Smaller than the gap, so tiles only touch when one swells under a finger. */
const FUSE = 13;
/** Space between a slider's edge and the light inside it. */
const WELL = 9;
/** Columns narrower than this close the gaps up, so the names still fit. */
const SMALL = 74;
const STEP = 5;
const HALF_DEGREE = 0.5;
const RANGE = [12, 28] as const;

const INK = {
  dark: { text: "#ffffff", muted: "rgb(255 255 255 / .74)", mark: [255, 255, 255] as Rgb, on: "#141416", hover: "rgb(255 255 255 / .12)" },
  light: { text: "#141416", muted: "rgb(20 20 22 / .74)", mark: [20, 20, 22] as Rgb, on: "#ffffff", hover: "rgb(0 0 0 / .07)" },
};

const DEFAULT_LAMPS: GlassLamp[] = [
  { id: "ceiling", label: "Ceiling", icon: <LampCeiling /> },
  { id: "floor", label: "Floor", icon: <LampFloor /> },
  { id: "desk", label: "Desk", icon: <LampDesk /> },
  { id: "table", label: "Table", icon: <Lamp /> },
];
const DEFAULT_ROOM: GlassRoom = { on: true, light: 42, warmth: 94, target: 20.5, lamps: ["ceiling", "floor", "table"] };

/* @optics start */
/* ------------------------------------------------------------------ */
/* Optics: real glass for DOM elements, in every browser with WebGL2.   */
/*                                                                      */
/* `GlassStage` paints a scene (its own folded light, or your image,    */
/* video or canvas) and every element registered with `useGlass` on top */
/* of it as a curved slab: Snell refraction through a convex bezel,     */
/* dispersion, frost, a lit rim and a soft shadow. Neighbouring slabs   */
/* fuse like water when they come within `fuse` pixels. The elements    */
/* stay ordinary DOM, so text, focus and layout are untouched. Without  */
/* WebGL2 they fall back to backdrop-filter.                            */
/* ------------------------------------------------------------------ */

type Rgb = readonly [number, number, number];

/** Shadow, body, light and glint of a scene, as 0–255 sRGB. */
type GlassPalette = { deep: Rgb; body: Rgb; light: Rgb; glint: Rgb };

const GLASS_PALETTES = {
  ember: { deep: [30, 7, 6], body: [204, 58, 22], light: [255, 158, 92], glint: [255, 236, 208] },
  glacier: { deep: [4, 16, 30], body: [22, 92, 140], light: [138, 206, 232], glint: [240, 252, 255] },
  meadow: { deep: [8, 20, 12], body: [58, 112, 48], light: [196, 216, 120], glint: [252, 250, 222] },
  dawn: { deep: [22, 26, 52], body: [214, 92, 84], light: [250, 190, 146], glint: [255, 244, 226] },
  graphite: { deep: [6, 6, 8], body: [52, 52, 58], light: [164, 164, 174], glint: [255, 255, 255] },
} satisfies Record<string, GlassPalette>;

type GlassPaletteName = keyof typeof GLASS_PALETTES;
/** The same light by day: each hue at full strength, thinned with white, so the shadows keep their colour. */
const daylight = ({ body, light }: GlassPalette): GlassPalette => {
  const thin = ([r, g, b]: Rgb, white: number, level = 1): Rgb => {
    const peak = Math.max(r, g, b, 1), at = (value: number) => Math.round(((value / peak) * (1 - white) + white) * 255 * level);
    return [at(r), at(g), at(b)];
  };
  const middle: Rgb = [body[0] + light[0], body[1] + light[1], body[2] + light[2]];
  return { deep: thin(body, 0.5, 0.94), body: thin(middle, 0.6), light: thin(light, 0.84), glint: [255, 255, 255] };
};
/** What a shadow falls to: black at night, the scene's own deep colour by day. */
const duskOf = ([r, g, b]: number[]) => {
  const day = Math.min(Math.max((r * 0.21 + g * 0.72 + b * 0.07 - 0.3) / 0.3, 0), 1);
  return [r * day, g * day, b * day] as const;
};
type GlassTone = "dark" | "light" | "clear";
type GlassSource = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;

type GlassOptions = {
  /** Corner radius in px. */
  radius?: number;
  /** Width of the curved edge in px. Wider bends more of the scene. */
  bezel?: number;
  /** Thickness of the slab in px: how far the bezel throws the light. */
  depth?: number;
  /** 0 is clear, 1 is fully frosted. */
  frost?: number;
  tone?: GlassTone;
  /** Strength of the tone, 0–1. Keep text panels at 0.4 or more. */
  tint?: number;
  /** Draw above the slabs as a clear lens: slider thumbs, selections, loupes. */
  lens?: boolean;
  /**
   * Paint this element as a flat mark inside the glass instead of a slab: a
   * slider's track, a meter's fill. Lenses above it magnify and bend it.
   */
  ink?: { rgb: Rgb; alpha?: number };
  /** 0–1. The slab gathers from its centre; animate it to materialise. */
  presence?: number | { get(): number; on?(event: "change", heard: () => void): () => void };
};

type Panel = { el: HTMLElement; options: GlassOptions };

const TONES: Record<GlassTone, { rgb: Rgb; tint: number }> = {
  dark: { rgb: [14, 14, 17], tint: 0.46 },
  light: { rgb: [255, 255, 255], tint: 0.58 },
  clear: { rgb: [255, 255, 255], tint: 0.06 },
};
const MAX_PANELS = 24;
/** Drawing-buffer ceiling, so a 5K window costs no more than a laptop. */
const MAX_PIXELS = 2_400_000;
/** The folded light is soft, so high-density screens can draw it smaller. */
const SCENE_RATIO = 1;

const VERTEX = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

/** Folded light: overlapping sheets, each lit along its crest and shading the one beneath. */
const SCENE = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform vec2 size; uniform float time; uniform vec2 pointer; uniform vec3 deep, body, light, glint, dusk; uniform float seed;
float hash(vec2 v){ return fract(sin(dot(v, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  float aspect = size.x / size.y;
  vec2 q = (uv - .5) * vec2(aspect, 1.);
  float fit = clamp(aspect, .6, 1.7);
  q /= mix(1., fit, .55);
  q += pointer * .025;
  float c = cos(-.5), s = sin(-.5);
  q = mat2(c, -s, s, c) * q;
  vec3 col = mix(body, light, smoothstep(-.2, 1.1, q.y + .25 * q.x));
  for (int i = 0; i < 9; i++) {
    float f = float(i), h = f * 1.713 + seed;
    float drift = time * (.04 + .007 * f);
    float crest = .7 - f * .168
      + .17 * sin(q.x * (1.3 + .16 * f) + h * 2.1 + drift)
      + .07 * sin(q.x * (3.1 - .2 * f) - h * 1.3 - drift * 1.6)
      + .016 * sin(q.x * 6.4 + h * 4. + drift * 2.);
    float below = crest - q.y;
    float soft = .0025 + .008 * abs(sin(h * 1.9 + q.x * .9));
    float sheet = smoothstep(-soft, soft, below);
    float turn = .5 + .5 * sin(q.x * 2.1 + h * 2.7 + drift * 1.3);
    float reach = .17 + .15 * turn;
    float fall = clamp(below / reach, 0., 1.);
    vec3 lit = mix(mix(light, glint, .16 * turn), body, pow(fall, .55));
    lit = mix(lit, deep, smoothstep(.45, 1.5, fall + (1. - turn) * .5) * .88);
    lit += glint * exp(-below * 52.) * (.1 + .42 * turn * turn);
    float shade = exp(-max(-below, 0.) * 11.) * .62;
    col *= mix(vec3(1.), dusk, shade * (1. - sheet));
    col = mix(col, lit, sheet);
  }
  col += (hash(gl_FragCoord.xy + time) - .5) / 90.;
  o = vec4(col, 1.);
}`;

const COPY = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D source; uniform vec2 cover;
void main(){ vec2 st = (uv - .5) * cover + .5; o = vec4(texture(source, vec2(st.x, 1. - st.y)).rgb, 1.); }`;

const GLASS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D scene; uniform vec2 size; uniform float ratio, fuse, dispersion; uniform vec3 dusk; uniform int count; uniform vec2 lamp;
uniform vec4 box[${MAX_PANELS}]; uniform vec4 shape[${MAX_PANELS}]; uniform vec4 tone[${MAX_PANELS}]; uniform vec4 extra[${MAX_PANELS}];
float slab(vec2 p, int i){
  vec2 b = box[i].zw * extra[i].x; float r = min(shape[i].x, min(b.x, b.y));
  vec2 q = abs(p - box[i].xy) - b + r;
  vec2 m = max(q, 0.);
  // Continuous corners on panes; true circles on pills and droplets.
  float n = mix(2.5, 2., smoothstep(.7, 1., r / max(min(b.x, b.y), 1.)));
  float corner = pow(pow(m.x, n) + pow(m.y, n), 1. / n);
  return min(max(q.x, q.y), 0.) + corner - r;
}
float join(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float field(vec2 p, float layer){
  float d = 1e4;
  for (int i = 0; i < count; i++) if (extra[i].y == layer) d = join(d, slab(p, i), max(fuse, .5));
  return d;
}
void material(vec2 p, float layer, out vec4 sh, out vec4 tn){
  float total = 1e-5; sh = vec4(0.); tn = vec4(0.);
  for (int i = 0; i < count; i++) if (extra[i].y == layer) {
    float w = exp(-max(slab(p, i) + 6., 0.) * .22) + 1e-6;
    total += w; sh += shape[i] * w; tn += tone[i] * w;
  }
  sh /= total; tn /= total;
}
float noise(vec2 v){ return fract(52.9829189 * fract(dot(v, vec2(.06711056, .00583715)))); }
vec3 frosted(vec2 st, float frost){
  if (frost < .02) return textureLod(scene, st, 0.).rgb;
  float lod = frost * 4.6, spread = exp2(lod) * 1.15, turn = noise(gl_FragCoord.xy) * 6.2832;
  vec2 texel = 1. / vec2(textureSize(scene, 0)); vec3 sum = vec3(0.);
  for (int i = 0; i < 10; i++) {
    float r = sqrt((float(i) + .5) / 10.), a = float(i) * 2.39996 + turn;
    sum += textureLod(scene, st + vec2(cos(a), sin(a)) * r * spread * texel, max(lod - 1., 0.)).rgb;
  }
  return sum / 10.;
}
/* Snell's law for a ray falling straight onto the bezel, in px of sideways travel. */
vec2 bend(vec2 slope, float inside, float bezel, float depth, float index){
  float t = clamp(inside / max(bezel, 1.), 0., 1.), e = 1. - t;
  float body = pow(max(1. - e * e * e * e, 1e-4), .25);
  float tilt = min(e * e * e / pow(max(body, .12), 3.), 3.2);
  vec3 ray = refract(vec3(0., 0., -1.), normalize(vec3(slope * tilt, 1.)), 1. / index);
  return ray.xy / max(-ray.z, .2) * depth * (.35 + body);
}
vec3 vivid(vec3 c, float amount){ float l = dot(c, vec3(.2126, .7152, .0722)); return max(mix(vec3(l), c, amount), 0.); }
/* Flat marks sit between the slabs and the lenses. */
vec3 inked(vec3 c, vec2 p){
  for (int i = 0; i < count; i++) if (extra[i].y == 2.) c = mix(c, tone[i].rgb, tone[i].a * smoothstep(.6, -.6, slab(p, i)));
  return c;
}
/* What a lens sees when it looks at the slab, with its edge and shadow, the marks and the bare scene below. */
vec3 beneath(vec2 p){
  float d = field(p, 0.);
  vec3 c = textureLod(scene, p / size, 0.).rgb * mix(vec3(1.), dusk, smoothstep(34., -10., d) * .28 * step(0., d));
  if (d < 1.5) {
    vec4 sh, tn; material(p, 0., sh, tn);
    vec3 pane = mix(vivid(frosted(p / size, sh.w), 1.22), tn.rgb, tn.a);
    pane += (smoothstep(3.2, .8, -d) * .34 + exp(min(d, 0.) / 7.) * .1) * (.45 + pane);
    c = mix(c, pane, smoothstep(1.5, -1.5, d));
  }
  return inked(c, p);
}
vec3 lensColour(vec2 p, float d, vec2 slope, vec4 sh, vec4 tn){
  float inside = max(-d, 0.);
  vec2 mid = bend(slope, inside, sh.y, sh.z, 1.5), wide = bend(slope, inside, sh.y, sh.z, 1.5 + .16 * dispersion);
  vec3 a = beneath(p + mid), b = beneath(p + wide);
  return mix(vec3(a.r, mix(a.g, b.g, .5), b.b), tn.rgb, tn.a);
}
vec3 slabColour(vec2 p, float d, vec2 slope, vec4 sh, vec4 tn){
  float inside = max(-d, 0.);
  vec3 c;
  if (dispersion > .001) {
    vec2 r = bend(slope, inside, sh.y, sh.z, 1.5 - .07 * dispersion), g = bend(slope, inside, sh.y, sh.z, 1.5), b = bend(slope, inside, sh.y, sh.z, 1.5 + .09 * dispersion);
    c = vec3(frosted((p + r) / size, sh.w).r, frosted((p + g) / size, sh.w).g, frosted((p + b) / size, sh.w).b);
  } else c = frosted((p + bend(slope, inside, sh.y, sh.z, 1.5)) / size, sh.w);
  return mix(vivid(c, 1.22), tn.rgb, tn.a);
}
vec3 rim(vec3 c, vec2 p, float d, vec2 slope, float strength){
  float inside = max(-d, 0.);
  float facing = dot(slope, normalize(lamp + vec2(.0001)));
  float lit = pow(max(facing, 0.), 1.6) + .55 * pow(max(-facing, 0.), 2.4) + .1;
  float line = smoothstep(1.7, .55, abs(inside - .8));
  float glow = exp(-inside / 5.) * .3 + exp(-inside / 18.) * .1;
  vec3 env = textureLod(scene, clamp((p + slope * 60.) / size, 0., 1.), 5.).rgb;
  vec3 lightColour = mix(vec3(1.), vivid(env, 1.3) * 1.7 + .25, .42);
  return c + lightColour * (line * lit * .85 + glow * lit) * strength;
}
void main(){
  vec2 p = uv * size; vec3 col = texture(scene, uv).rgb;
  float d = field(p, 0.);
  if (count > 0 && d < 90.) {
    float under = field(p + vec2(0., 12.), 0.);
    float contact = exp(-max(d, 0.) / 7.) * .16;
    col *= mix(vec3(1.), dusk, (smoothstep(46., -16., under) * .34 + contact) * smoothstep(-1., 1., d));
    if (d < 1.) {
      vec2 slope = vec2(field(p + vec2(1., 0.), 0.) - field(p - vec2(1., 0.), 0.), field(p + vec2(0., 1.), 0.) - field(p - vec2(0., 1.), 0.));
      slope /= max(length(slope), .001);
      vec4 sh, tn; material(p, 0., sh, tn);
      vec3 glass = rim(slabColour(p, d, slope, sh, tn), p, d, slope, 1.);
      col = mix(col, glass, smoothstep(.6, -.6, d));
    }
  }
  col = inked(col, p);
  float l = field(p, 1.);
  if (l < 24.) {
    float under = field(p + vec2(0., 4.), 1.);
    col *= mix(vec3(1.), dusk, smoothstep(16., -8., under) * .22 * smoothstep(-1., 1., l));
    if (l < 1.) {
      vec2 slope = vec2(field(p + vec2(1., 0.), 1.) - field(p - vec2(1., 0.), 1.), field(p + vec2(0., 1.), 1.) - field(p - vec2(0., 1.), 1.));
      slope /= max(length(slope), .001);
      vec4 sh, tn; material(p, 1., sh, tn);
      vec3 glass = rim(lensColour(p, l, slope, sh, tn), p, l, slope, 1.15);
      col = mix(col, glass, smoothstep(.6, -.6, l));
    }
  }
  col += (noise(gl_FragCoord.xy + 17.) - .5) / 255.;
  o = vec4(col, 1.);
}`;

type Program = { use(): void; at(name: string): WebGLUniformLocation | null };

function compile(gl: WebGL2RenderingContext, fragment: string): Program {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("Optics: could not create a shader");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.bindAttribLocation(program, 0, "p");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Optics: ${gl.getProgramInfoLog(program)}`);
  const known = new Map<string, WebGLUniformLocation | null>();
  return {
    use: () => gl.useProgram(program),
    at(name) {
      if (!known.has(name)) known.set(name, gl.getUniformLocation(program, name));
      return known.get(name) ?? null;
    },
  };
}

type SceneSettings = { palette: GlassPalette; seed: number; fuse: number; dispersion: number; speed: number; source: GlassSource | null; still: boolean };

class OpticsRenderer {
  readonly panels = new Set<Panel>();
  settings: SceneSettings;
  private gl: WebGL2RenderingContext;
  private scene!: Program;
  private copy!: Program;
  private glass!: Program;
  private target!: WebGLTexture;
  private upload!: WebGLTexture;
  private buffer!: WebGLFramebuffer;
  private frame = 0;
  /** Set while a frame is wanted but not yet requested. */
  private queued = false;
  private turn = new MessageChannel();
  private clock = 0;
  private last = 0;
  private awakeUntil = 0;
  private visible = true;
  private retired = false;
  /** Share of full resolution, lowered on graphics chips that can't keep up. */
  private quality = 1;
  private warned = false;
  private pace = { sum: 0, frames: 0, before: 0, settled: false };
  private sceneSize = [0, 0];
  private uploaded: GlassSource | null = null;
  private pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  private colours: number[] | null = null;
  private observers: { disconnect(): void }[] = [];
  private box = new Float32Array(MAX_PANELS * 4);
  private shape = new Float32Array(MAX_PANELS * 4);
  private tone = new Float32Array(MAX_PANELS * 4);
  private extra = new Float32Array(MAX_PANELS * 4);

  private canvas: HTMLCanvasElement;
  private onReady: (ready: boolean) => void;

  constructor(canvas: HTMLCanvasElement, settings: SceneSettings, onReady: (ready: boolean) => void) {
    this.canvas = canvas;
    this.onReady = onReady;
    // Without a graphics chip the browser would paint this on the processor, a few
    // frames a second. It refuses instead, and the CSS glass stays.
    const gl = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true, alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("Optics: WebGL2 is unavailable");
    const named = gl.getExtension("WEBGL_debug_renderer_info");
    if (/swiftshader|llvmpipe|softpipe|basic render/i.test(String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      throw new Error("Optics: WebGL2 is drawn in software");
    }
    this.gl = gl;
    this.settings = settings;
    this.build();
    // Asking for the next frame from inside this one would run ahead of motion's
    // own callback and read every slab before it had moved. Asking a moment later
    // puts the glass behind motion in the queue, so both show the same frame.
    this.turn.port1.onmessage = () => {
      if (!this.queued) return;
      this.queued = false;
      if (!this.frame) this.frame = requestAnimationFrame(this.draw);
    };
    const resize = new ResizeObserver(() => this.wake());
    resize.observe(canvas);
    const seen = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      if (this.visible) this.wake();
    });
    seen.observe(canvas);
    const listeners = new AbortController();
    const { signal } = listeners;
    addEventListener("pointermove", (event) => {
      const r = canvas.getBoundingClientRect();
      if (!this.visible || event.pointerType === "touch" || this.settings.still) return;
      this.pointer.tx = Math.max(-1, Math.min(1, ((event.clientX - r.left) / Math.max(r.width, 1)) * 2 - 1));
      this.pointer.ty = Math.max(-1, Math.min(1, 1 - ((event.clientY - r.top) / Math.max(r.height, 1)) * 2));
    }, { passive: true, signal });
    // A still stage only draws when something could have moved a slab.
    for (const type of ["pointerdown", "pointerup", "keydown", "scroll", "focusin"]) addEventListener(type, () => this.wake(), { passive: true, capture: true, signal });
    document.addEventListener("visibilitychange", () => this.wake(), { signal });
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      this.halt();
      onReady(false);
    }, { signal });
    canvas.addEventListener("webglcontextrestored", () => { this.build(); this.wake(); }, { signal });
    this.observers = [resize, seen, { disconnect: () => listeners.abort() }];
    this.wake();
  }

  private build() {
    const { gl } = this;
    this.scene = compile(gl, SCENE);
    this.copy = compile(gl, COPY);
    this.glass = compile(gl, GLASS);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const texture = (filter: number) => {
      const made = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, made);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
      return made;
    };
    this.target = texture(gl.LINEAR_MIPMAP_LINEAR);
    this.upload = texture(gl.LINEAR);
    this.buffer = gl.createFramebuffer();
    this.sceneSize = [0, 0];
    this.uploaded = null;
  }

  /** Draw now, and keep drawing long enough for any transition this caused. */
  wake(ms = 900) {
    this.awakeUntil = Math.max(this.awakeUntil, performance.now() + ms);
    if (this.visible && !document.hidden) this.request();
  }

  private request() {
    if (this.frame || this.queued || this.retired) return;
    this.queued = true;
    this.turn.port2.postMessage(null);
  }

  private halt() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.queued = false;
  }

  /** Trades sharpness for speed under 25 frames a second, then steps aside for the CSS glass. */
  private keepPace(elapsed: number) {
    const { pace } = this;
    if (pace.settled || !elapsed) return;
    pace.sum += elapsed;
    if (++pace.frames < 24 && pace.sum < 1000) return;
    const average = pace.sum / pace.frames;
    pace.sum = pace.frames = 0;
    if (average < 40) return;
    if (pace.before && average > pace.before * 0.85) {
      // Fewer pixels didn't help, so the page is what's slow. Give them back.
      this.quality = 1;
      pace.settled = true;
    } else if (this.quality > 0.4) {
      pace.before = average;
      this.quality *= 0.7;
    } else {
      this.retired = true;
      this.halt();
      this.onReady(false);
    }
  }

  private draw = (now: number) => {
    this.frame = 0;
    if (!this.visible || document.hidden || this.gl.isContextLost()) { this.last = 0; return; }
    const { canvas, settings, pointer } = this;
    const step = this.last ? Math.min(now - this.last, 50) / 1000 : 0;
    if (this.last) this.keepPace(now - this.last);
    if (this.retired) return;
    this.last = now;
    if (!settings.still) this.clock += step * settings.speed;
    const ease = 1 - Math.exp(-step * 5);
    pointer.x += (pointer.tx - pointer.x) * ease;
    pointer.y += (pointer.ty - pointer.y) * ease;

    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (width && height) {
      const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (width * height))) * this.quality;
      const w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      this.paintScene(width, height, w, h);
      this.paintGlass(width, height, w, h, ratio);
      this.onReady(true);
    }
    if (!settings.still || now < this.awakeUntil) this.request();
    else this.last = 0;
  };

  private paintScene(width: number, height: number, w: number, h: number) {
    const { gl, settings } = this;
    const scale = settings.source ? 1 : Math.min(1, (SCENE_RATIO * width) / w);
    const sw = Math.max(2, Math.round(w * scale)), sh = Math.max(2, Math.round(h * scale));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.target);
    if (this.sceneSize[0] !== sw || this.sceneSize[1] !== sh) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.sceneSize = [sw, sh];
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.target, 0);
    gl.viewport(0, 0, sw, sh);
    const { source } = settings;
    if (source && this.sync(source)) {
      const natural = source instanceof HTMLVideoElement ? source.videoWidth / source.videoHeight : source instanceof HTMLImageElement ? source.naturalWidth / source.naturalHeight : source.width / source.height;
      const fit = width / height / natural;
      this.copy.use();
      gl.bindTexture(gl.TEXTURE_2D, this.upload);
      gl.uniform1i(this.copy.at("source"), 0);
      gl.uniform2f(this.copy.at("cover"), Math.min(fit, 1), Math.min(1 / fit, 1));
    } else {
      this.scene.use();
      const goal = [settings.palette.deep, settings.palette.body, settings.palette.light, settings.palette.glint].flat();
      // A new palette washes over the old one rather than cutting.
      this.colours = this.colours && !settings.still ? this.colours.map((value, i) => value + (goal[i] - value) * 0.06) : goal;
      const c = this.colours.map((value) => value / 255);
      ["deep", "body", "light", "glint"].forEach((name, i) => gl.uniform3f(this.scene.at(name), c[i * 3], c[i * 3 + 1], c[i * 3 + 2]));
      gl.uniform3f(this.scene.at("dusk"), ...duskOf(c));
      gl.uniform2f(this.scene.at("size"), width, height);
      gl.uniform1f(this.scene.at("time"), this.clock);
      gl.uniform1f(this.scene.at("seed"), settings.seed);
      gl.uniform2f(this.scene.at("pointer"), this.pointer.x, this.pointer.y);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, this.target);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Uploads a still once and a video or canvas every frame. False until it has pixels. */
  private sync(source: GlassSource): boolean {
    const { gl } = this;
    const ready = source instanceof HTMLVideoElement ? source.readyState >= 2 : source instanceof HTMLImageElement ? source.complete && source.naturalWidth > 0 : source.width > 0;
    if (!ready) return false;
    if (this.uploaded === source && source instanceof HTMLImageElement) return true;
    gl.bindTexture(gl.TEXTURE_2D, this.upload);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } catch {
      return false; // A cross-origin source without CORS can't be read; the folded light stays.
    }
    this.uploaded = source;
    return true;
  }

  private paintGlass(width: number, height: number, w: number, h: number, ratio: number) {
    const { gl, glass, canvas, settings } = this;
    const origin = canvas.getBoundingClientRect();
    // The canvas may itself sit inside a scaled preview; measure in its own pixels.
    const zoom = origin.width / width || 1;
    let count = 0;
    for (const { el, options } of this.panels) {
      if (count === MAX_PANELS) {
        if (!this.warned) console.warn(`A GlassStage draws ${MAX_PANELS} pieces of glass at once; the rest have none. Put small things on one pane instead.`);
        this.warned = true;
        break;
      }
      const presence = typeof options.presence === "object" ? options.presence.get() : options.presence ?? 1;
      const r = el.getBoundingClientRect();
      if (presence <= 0.002 || r.width < 1 || r.height < 1) continue;
      const { ink } = options;
      const tone = ink ? { rgb: ink.rgb, tint: ink.alpha ?? 1 } : TONES[options.tone ?? "dark"];
      const at = count * 4, stretch = el.offsetWidth ? r.width / zoom / el.offsetWidth : 1;
      this.box.set([((r.left + r.right) / 2 - origin.left) / zoom, height - ((r.top + r.bottom) / 2 - origin.top) / zoom, r.width / zoom / 2, r.height / zoom / 2], at);
      this.shape.set([(options.radius ?? 24) * stretch, options.bezel ?? 22, options.depth ?? 34, options.frost ?? 0.55], at);
      this.tone.set([tone.rgb[0] / 255, tone.rgb[1] / 255, tone.rgb[2] / 255, ink ? tone.tint : options.tint ?? tone.tint], at);
      this.extra.set([Math.min(presence, 1), ink ? 2 : options.lens ? 1 : 0, 0, 0], at);
      count++;
    }
    glass.use();
    gl.viewport(0, 0, w, h);
    gl.uniform1i(glass.at("scene"), 0);
    gl.uniform2f(glass.at("size"), width, height);
    gl.uniform1f(glass.at("ratio"), ratio);
    gl.uniform1f(glass.at("fuse"), settings.fuse);
    // Over a picture the day's shadow is the palette's own colour, held down so white glass still lifts off a pale sky.
    const deep = settings.source ? settings.palette.deep.map((value) => value / 255) : (this.colours ?? [0, 0, 0]).map((value) => value / 255);
    const [dr, dg, db] = duskOf(deep), hold = settings.source ? 0.62 : 1;
    gl.uniform3f(glass.at("dusk"), dr * hold, dg * hold, db * hold);
    gl.uniform1f(glass.at("dispersion"), settings.dispersion);
    gl.uniform2f(glass.at("lamp"), -0.55 + this.pointer.x * 0.5, 0.85 + this.pointer.y * 0.25);
    gl.uniform1i(glass.at("count"), count);
    gl.uniform4fv(glass.at("box"), this.box);
    gl.uniform4fv(glass.at("shape"), this.shape);
    gl.uniform4fv(glass.at("tone"), this.tone);
    gl.uniform4fv(glass.at("extra"), this.extra);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    this.halt();
    this.turn.port1.close();
    this.visible = false;
    this.observers.forEach((observer) => observer.disconnect());
    this.gl.deleteTexture(this.target);
    this.gl.deleteTexture(this.upload);
    this.gl.deleteFramebuffer(this.buffer);
  }
}

type Stage = { add(panel: Panel): () => void; wake(ms?: number): void; ready: boolean; pictured: boolean };
const StageContext = createContext<Stage | null>(null);

type GlassStageProps = {
  children?: ReactNode;
  palette?: GlassPaletteName | GlassPalette;
  /** Light the scene like day: pale, for light glass and dark text. */
  day?: boolean;
  /** Picks a different arrangement of folds. */
  seed?: number;
  /** Your own backdrop. Cross-origin media needs CORS headers. */
  source?: GlassSource | null;
  /** Slabs closer than this, in px, run together. 0 keeps them apart. */
  fuse?: number;
  /** Colour fringing at the bezel, 0–2. */
  dispersion?: number;
  /** Drift of the light. 0 holds it still. */
  speed?: number;
  className?: string;
  style?: CSSProperties;
};

const css = (c: Rgb, alpha = 1) => `rgb(${c.join(" ")} / ${alpha})`;

/** Your backdrop as a plain picture, for as long as the glass can't draw it: before its first frame, without WebGL, or on a machine too slow for it. */
function PlainBackdrop({ source }: { source: GlassSource }) {
  const hold = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = hold.current!, pen = canvas.getContext("2d");
    let frame = 0, last = 0;
    const draw = (now: number) => {
      const still = source instanceof HTMLImageElement;
      frame = requestAnimationFrame(draw);
      if (now - last < (still ? 250 : 30)) return; // Thirty a second is plenty here, and kind to the machine that needed it.
      last = now;
      const [w, h] = source instanceof HTMLVideoElement ? [source.videoWidth, source.videoHeight] : still ? [source.naturalWidth, source.naturalHeight] : [source.width, source.height];
      const { clientWidth: width, clientHeight: height } = canvas;
      if (!pen || !w || !h || !width || !height) return;
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      const scale = Math.max(width / w, height / h);
      try { pen.drawImage(source, (width - w * scale) / 2, (height - h * scale) / 2, w * scale, h * scale); } catch { /* Not ready yet. */ }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [source]);
  return <canvas ref={hold} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 size-full" />;
}

/** The scene, and the light that every `useGlass` element inside it bends. */
function GlassStage({ children, palette = "graphite", day = false, seed = 0, source = null, fuse = 0, dispersion = 0.8, speed = 1, className = "", style }: GlassStageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<OpticsRenderer | null>(null);
  const waiting = useRef(new Set<Panel>());
  const [ready, setReady] = useState(false);
  const night = typeof palette === "string" ? GLASS_PALETTES[palette] : palette;
  const colours = day ? daylight(night) : night;
  const settings = useRef<SceneSettings>(null!);
  settings.current = { palette: colours, seed, source, fuse, dispersion, speed, still: settings.current?.still ?? true };

  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => {
      settings.current.still = preference.matches;
      if (renderer.current) { renderer.current.settings = settings.current; renderer.current.wake(); }
    };
    read();
    preference.addEventListener("change", read);
    try {
      renderer.current = new OpticsRenderer(canvas.current!, settings.current, setReady);
      waiting.current.forEach((panel) => renderer.current!.panels.add(panel));
    } catch {
      renderer.current = null; // The backdrop-filter fallback is already on screen.
    }
    return () => {
      preference.removeEventListener("change", read);
      renderer.current?.dispose();
      renderer.current = null;
    };
  }, []);

  useEffect(() => {
    if (!renderer.current) return;
    renderer.current.settings = settings.current;
    renderer.current.wake();
  });

  const add = useCallback((panel: Panel) => {
    waiting.current.add(panel);
    renderer.current?.panels.add(panel);
    renderer.current?.wake();
    return () => {
      waiting.current.delete(panel);
      renderer.current?.panels.delete(panel);
      renderer.current?.wake();
    };
  }, []);
  const wake = useCallback((ms?: number) => renderer.current?.wake(ms), []);
  const pictured = Boolean(source);
  const stage = useMemo(() => ({ add, wake, ready, pictured }), [add, wake, ready, pictured]);

  return (
    <StageContext.Provider value={stage}>
      <div
        data-optics={ready ? "webgl" : "css"}
        className={`relative isolate overflow-hidden ${className}`}
        style={{ background: `radial-gradient(90% 70% at 24% 12%, ${css(colours.light, 0.85)}, transparent 60%), radial-gradient(110% 90% at 80% 95%, ${css(colours.body)}, ${css(colours.deep)} 78%)`, ...style }}
      >
        {source && !ready && <PlainBackdrop source={source} />}
        <canvas ref={canvas} aria-hidden="true" className={`pointer-events-none absolute inset-0 -z-10 size-full transition-opacity duration-500 ${ready ? "opacity-100" : "opacity-0"}`} />
        {children}
      </div>
    </StageContext.Provider>
  );
}

/** Registers an element as a slab of glass. Put the ref on any DOM or motion element inside a stage. */
function useGlass<T extends HTMLElement = HTMLDivElement>(options: GlassOptions = {}) {
  const stage = useContext(StageContext);
  const panel = useRef<Panel | null>(null);
  const latest = useRef(options);
  latest.current = options;
  const [el, setEl] = useState<T | null>(null);
  const add = stage?.add, wake = stage?.wake, ready = stage?.ready ?? false, pictured = stage?.pictured ?? true;

  useEffect(() => {
    if (el && !add) console.warn("useGlass has no GlassStage above it, so this is plain blur. Call it in a component inside the stage.", el);
    if (!el || !add) return;
    panel.current = { el, options: latest.current };
    return add(panel.current);
  }, [el, add]);

  useEffect(() => {
    if (panel.current) panel.current.options = latest.current;
    wake?.();
  });

  const { tone = "dark", tint = TONES[tone].tint, frost = 0.55, radius = 24 } = options;
  const ink = options.ink ? css(options.ink.rgb, options.ink.alpha ?? 1) : null;
  useEffect(() => {
    if (!el) return;
    el.style.borderRadius = `${radius}px`;
    el.style.setProperty("--glass-frost", String(frost)); // for anything drawn on the pane that should follow it
    // Until the first WebGL frame, and without WebGL at all, the browser's own blur stands in.
    // Clear glass stays clear: a lens that smeared what it covers would be worse than none.
    // The CSS light is already smooth, so blurring it would cost frames and change nothing.
    const shown = latest.current.presence;
    const paint = () => {
      // Glass that is off, or on its way, has to look it here too.
      const here = ready ? 0 : Math.max(0, Math.min(1, typeof shown === "object" ? shown.get() : shown ?? 1)), white = (alpha: number) => `rgb(255 255 255 / ${(alpha * here).toFixed(3)})`;
      if (ink) { const { rgb, alpha = 1 } = latest.current.ink!; el.style.backgroundColor = here ? css(rgb, alpha * here) : ""; return; }
      el.style.backdropFilter = here && pictured ? `blur(${Math.round((frost < 0.2 ? frost * 46 : 4 + frost * 26) * here)}px) saturate(${1 + 0.5 * here})` : "";
      el.style.backgroundColor = here ? css(TONES[tone].rgb, tint * here) : "";
      el.style.backgroundImage = here && !pictured ? `linear-gradient(165deg, ${white(0.2)}, ${white(0.03)} 45%, ${white(0.08)})` : "";
      el.style.boxShadow = here ? `inset 0 1px 0 ${white(0.35)}, inset 0 0 0 1px ${white(0.14)}, 0 18px 40px -16px rgb(0 0 0 / ${(0.5 * here).toFixed(3)})` : "";
    };
    paint();
    // Stay subscribed once the canvas has taken over: Motion stops an animation when its last listener leaves.
    return typeof shown !== "object" ? undefined : shown.on?.("change", paint);
  }, [el, ready, pictured, tone, tint, frost, radius, ink, options.presence]);

  return setEl;
}

/** Call while something animates a slab under reduced motion, or from a drag, to keep the glass in step. */
function useGlassWake() {
  return useContext(StageContext)?.wake ?? noop;
}
const noop = () => {};
/* @optics end */

/* ------------------------------------------------------------------ */
/* Light                                                               */
/* ------------------------------------------------------------------ */

/** The room at full brightness: daylight, a rosy middle, candlelight. */
const TEMPERATURES: GlassPalette[] = [
  { deep: [6, 16, 40], body: [48, 104, 206], light: [164, 206, 255], glint: [246, 251, 255] },
  { deep: [30, 14, 36], body: [196, 92, 118], light: [255, 200, 184], glint: [255, 246, 240] },
  { deep: [38, 11, 4], body: [214, 84, 18], light: [255, 180, 88], glint: [255, 240, 204] },
];

function roomLight(room: GlassRoom, lamps: number): GlassPalette {
  const share = room.on && lamps ? 0.15 + 0.85 * (room.lamps.length / lamps) : 0;
  return lightAt(room.warmth, 0.07 + 0.93 * (room.light / 100) ** 0.8 * (room.lamps.length ? share : 0));
}

/** The room by day. The sky outside is grey until the lamps lift it, so every lamp and every point of brightness shows. */
const OVERCAST: GlassPalette = { deep: [128, 133, 146], body: [164, 169, 180], light: [196, 200, 208], glint: [220, 223, 228] };

function dayLight(room: GlassRoom, lamps: number): GlassPalette {
  const lit = daylight(lightAt(room.warmth, 1));
  const power = room.on && lamps ? (room.light / 100) * (room.lamps.length / lamps) : 0;
  // Colour builds until a third of full power. Beyond that, more light bleaches the room.
  const level = Math.min(1, power / 0.34) ** 0.9, glare = Math.max(0, power - 0.3) * 0.75;
  const shade = (key: keyof GlassPalette): Rgb => {
    const [r, g, b] = OVERCAST[key].map((v, i) => { const c = v + (lit[key][i] - v) * level; return Math.round(c + (255 - c) * glare); });
    return [r, g, b];
  };
  return { deep: shade("deep"), body: shade("body"), light: shade("light"), glint: shade("glint") };
}

function lightAt(warmth: number, level: number): GlassPalette {
  const at = (warmth / 100) * 2, low = Math.min(1, Math.floor(at)), mix = at - low;
  const shade = (key: keyof GlassPalette): Rgb => {
    const a = TEMPERATURES[low][key], b = TEMPERATURES[low + 1][key];
    const [r, g, bl] = a.map((v, i) => Math.round((v + (b[i] - v) * mix) * level));
    return [r, g, bl];
  };
  return { deep: shade("deep"), body: shade("body"), light: shade("light"), glint: shade("glint") };
}

/* ------------------------------------------------------------------ */
/* Tiles                                                               */
/* ------------------------------------------------------------------ */

type Look = { tone: "dark" | "light"; frost: number; unit: number; /** Space between tiles, and from a tile's edge to the light inside it. Both close up on the smallest phones. */ gap: number; well: number; /** The lamps' own white and their colour, which mark whatever is lit. */ lit: Rgb; glow: Rgb };
const paneOf = ({ tone, frost, unit }: Look): GlassOptions => ({ radius: unit * 0.36, bezel: 30, depth: 56, frost, tone, tint: tone === "dark" ? 0.36 : 0.58 });

/** A tall slider holding a column of light. Pull past either end and the glass stretches. */
function LightSlider({ label, icon, value, onChange, describe, demo, dimmed, look }: { label: string; icon: ReactNode; value: number; onChange: (value: number) => void; describe: (value: number) => string; demo: string; dimmed: boolean; look: Look }) {
  const reduce = useReducedMotion();
  const wake = useGlassWake();
  const { tone, unit } = look;
  const ink = INK[tone];
  const mark = tone === "dark" ? look.lit : ink.mark;
  const { gap, well } = look;
  const height = unit * 2 + gap;
  const least = unit - well * 2;
  const travel = height - well * 2 - least;
  const drag = useRef<{ y: number; value: number } | null>(null);
  const over = useMotionValue(0);
  const column = useMotionValue(least + (value / 100) * travel);
  const scaleY = useTransform(over, (v) => 1 + Math.abs(v) * 0.09);
  const scaleX = useTransform(over, (v) => 1 - Math.abs(v) * 0.045);
  const originY = useTransform(over, (v) => (v < 0 ? 0 : 1));
  const pane = useGlass(paneOf(look));
  const fill = useGlass({ radius: unit * 0.36 - well + 1, ink: { rgb: mark, alpha: dimmed ? 0.34 : 0.94 } });

  useEffect(() => {
    const goal = least + (value / 100) * travel;
    if (drag.current) { column.set(goal); return; }
    const move = animate(column, goal, reduce ? { duration: 0 } : { duration: 0.35, ease: EASE });
    wake();
    return () => move.stop();
  }, [value, least, travel, column, reduce, wake]);

  const move = (event: ReactPointerEvent) => {
    if (!drag.current) return;
    const raw = drag.current.value + ((drag.current.y - event.clientY) / travel) * 100;
    const next = Math.round(Math.min(100, Math.max(0, raw)));
    // Beyond the end the hand keeps moving but the glass gives less and less.
    const extra = (raw - Math.min(100, Math.max(0, raw))) / 100;
    if (!reduce) over.set(Math.sign(extra) * (1 - Math.exp(-Math.abs(extra) * 1.6)));
    if (next !== value) onChange(next);
  };
  const drop = () => { drag.current = null; animate(over, 0, SNAP); wake(); };
  const onKeyDown = (event: KeyboardEvent) => {
    const goals: Record<string, number> = { ArrowUp: value + STEP, ArrowRight: value + STEP, ArrowDown: value - STEP, ArrowLeft: value - STEP, PageUp: value + 20, PageDown: value - 20, Home: 0, End: 100 };
    if (!(event.key in goals)) return;
    event.preventDefault();
    onChange(Math.min(100, Math.max(0, goals[event.key])));
  };

  const face = (
    <div className="flex flex-col items-center justify-between py-[max(18px,19%)]" style={{ height, width: unit }}>
      <span className="text-center leading-none"><span className="block text-[21px] font-semibold tabular-nums tracking-[-0.03em]">{value}</span><span className="mt-1.5 block text-[13px] font-medium">{label}</span></span>
      <span className="[&_svg]:size-7 [&_svg]:stroke-[1.9]">{icon}</span>
    </div>
  );

  return (
    <motion.div
      ref={pane}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-valuetext={describe(value)}
      data-demo={demo}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { y: event.clientY, value }; }}
      onPointerMove={move}
      onPointerUp={drop}
      onPointerCancel={drop}
      className="relative row-span-2 cursor-grab touch-none select-none outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-current active:cursor-grabbing"
      style={{ scaleX, scaleY, originY, borderRadius: unit * 0.36 }}
    >
      <div aria-hidden="true">{face}</div>
      <motion.div ref={fill} className="absolute" style={{ left: well, right: well, bottom: well, height: column }} />
      {/* The same face in the opposite ink, seen only where the light has reached. */}
      <motion.div aria-hidden="true" className="absolute overflow-hidden" style={{ left: well, right: well, bottom: well, height: column, borderRadius: unit * 0.36 - well, color: dimmed ? ink.text : ink.on }}>
        <div className="absolute" style={{ left: -well, bottom: -well }}>{face}</div>
      </motion.div>
    </motion.div>
  );
}

/** A lamp. Light spreads from the middle of the droplet when it comes on. */
function LampButton({ lamp, on, lit, onToggle, look }: { lamp: GlassLamp; on: boolean; lit: boolean; onToggle: () => void; look: Look }) {
  const reduce = useReducedMotion();
  const wake = useGlassWake();
  const ink = INK[look.tone];
  const well = look.unit - look.well * 2;
  const small = look.unit < SMALL;
  const presence = useMotionValue(on ? 1 : 0);
  const drop = useGlass({ ...paneOf(look), radius: look.unit / 2 });
  const fill = useGlass({ radius: well / 2, ink: { rgb: look.tone === "dark" ? look.lit : ink.mark, alpha: lit ? 0.94 : 0.34 }, presence });

  useEffect(() => {
    const move = animate(presence, on ? 1 : 0, reduce ? { duration: 0 } : on ? { type: "spring", stiffness: 320, damping: 24 } : { duration: 0.2, ease: EASE });
    wake();
    return () => move.stop();
  }, [on, presence, reduce, wake]);

  return (
    <motion.div ref={drop} tabIndex={-1} className="relative" style={{ width: look.unit, height: look.unit }} whileTap={reduce ? undefined : { scale: 1.12 }} transition={PRESS}>
      <div ref={fill} className="absolute" style={{ inset: look.well }} />
      <button
        type="button"
        aria-pressed={on}
        data-demo={`lamp-${lamp.id}`}
        onClick={onToggle}
        className={`absolute inset-0 flex cursor-pointer flex-col items-center justify-center rounded-full outline-none transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 [&_svg]:stroke-[1.9] ${small ? "gap-1 [&_svg]:size-6" : "gap-1.5 [&_svg]:size-7"}`}
        style={{ color: on && lit ? ink.on : ink.text, outlineColor: ink.text }}
      >
        {lamp.icon}
        <span className={`font-medium leading-none ${small ? "text-[12.5px] tracking-[-0.03em]" : "text-[13px] tracking-[-0.01em]"}`}>{lamp.label}</span>
      </button>
    </motion.div>
  );
}

/** A switch whose thumb is a lens. It swells while held and bends the track beneath it. */
function LensSwitch({ on, onToggle, label, look }: { on: boolean; onToggle: () => void; label: string; look: Look }) {
  const reduce = useReducedMotion();
  const wake = useGlassWake();
  const [held, setHeld] = useState(false);
  const track = useGlass<HTMLSpanElement>({ radius: 19, ink: { rgb: on ? look.glow : INK[look.tone].mark, alpha: on ? 0.95 : 0.24 } });
  const thumb = useGlass<HTMLSpanElement>({ radius: 17, bezel: 15, depth: 20, tone: "clear", tint: held ? 0.12 : 0.9, lens: true });
  useEffect(() => wake(), [on, held, wake]);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      data-demo="power"
      onClick={onToggle}
      onPointerDown={() => setHeld(true)}
      onPointerUp={() => setHeld(false)}
      onPointerLeave={() => setHeld(false)}
      className="relative h-11 w-20 shrink-0 cursor-pointer rounded-full outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-current"
    >
      <span ref={track} className="absolute inset-x-0 inset-y-[3px]" />
      <motion.span ref={thumb} className="absolute top-1.5 h-8" initial={false} animate={{ left: on ? 32 : 4, width: 44, scale: held && !reduce ? 1.35 : 1 }} transition={reduce ? { duration: 0 } : PRESS} />
    </button>
  );
}

/** One step on a press. Held down, it repeats, and gathers pace the longer it is held. */
function useHold(can: boolean, act: () => void) {
  const [held, setHeld] = useState(false);
  const latest = useRef({ can, act });
  latest.current = { can, act };
  const release = useRef(() => {});
  useEffect(() => () => release.current(), []);
  const press = (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    release.current();
    let wait = 130, timer = 0;
    const listeners = new AbortController();
    const again = () => {
      if (!latest.current.can) return release.current();
      latest.current.act();
      wait = Math.max(55, wait * 0.93);
      timer = window.setTimeout(again, wait);
    };
    // Listens on the window, because the button is disabled at the end of the range and would never hear the release.
    release.current = () => { window.clearTimeout(timer); listeners.abort(); setHeld(false); };
    for (const type of ["pointerup", "pointercancel", "blur"]) window.addEventListener(type, () => release.current(), { signal: listeners.signal });
    latest.current.act();
    timer = window.setTimeout(() => { setHeld(true); again(); }, 380);
  };
  return {
    held,
    bind: {
      onPointerDown: press,
      onContextMenu: (event: { preventDefault(): void }) => event.preventDefault(),
      // The pointer has already stepped; this is for keys and assistive technology.
      onClick: (event: { detail: number }) => { if (event.detail === 0) act(); },
    },
  };
}

function Thermostat({ target, indoor, onChange, look }: { target: number; indoor: number; onChange: (target: number) => void; look: Look }) {
  const reduce = useReducedMotion();
  const ink = INK[look.tone];
  const pane = useGlass(paneOf(look));
  const last = useRef(target);
  const up = target >= last.current;
  useEffect(() => { last.current = target; }, [target]);
  const set = (next: number) => onChange(Math.min(RANGE[1], Math.max(RANGE[0], next)));
  const cooler = useHold(target > RANGE[0], () => set(target - HALF_DEGREE));
  const warmer = useHold(target < RANGE[1], () => set(target + HALF_DEGREE));
  const running = cooler.held || warmer.held;
  const button = "grid size-14 cursor-pointer place-items-center rounded-full outline-none transition-[scale,background-color] duration-150 hover:bg-[var(--hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-current active:scale-90 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:active:scale-100";
  return (
    <div ref={pane} role="group" aria-label="Heating" className={`col-span-4 flex items-center justify-between ${look.unit < SMALL ? "pl-5 pr-1" : "px-6"}`} style={{ height: look.unit, "--hover": ink.hover } as CSSProperties}>
      <div>
        <p className="text-[19px] font-semibold tracking-[-0.03em]">Heating</p>
        <p className="mt-1 text-[14px]" style={{ color: ink.muted }}>{indoor.toFixed(1)}° indoors</p>
      </div>
      <div className={`flex items-center ${look.unit < SMALL ? "" : "gap-1"}`}>
        <button type="button" aria-label="Cooler" disabled={target <= RANGE[0]} {...cooler.bind} className={button}><Minus className="size-6" /></button>
        <span className={`relative grid place-items-center overflow-hidden ${look.unit < SMALL ? "w-[70px] text-[28px]" : "w-[92px] text-[34px]"} font-semibold tabular-nums leading-[1.2] tracking-[-0.045em]`} aria-live="polite">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={target} initial={reduce ? { opacity: 0 } : { opacity: 0, y: up ? 22 : -22, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={reduce ? { opacity: 0 } : { opacity: 0, y: up ? -22 : 22, filter: "blur(4px)" }} transition={{ duration: running ? 0 : 0.24, ease: EASE }}>{target.toFixed(1)}°</motion.span>
          </AnimatePresence>
        </span>
        <button type="button" aria-label="Warmer" data-demo="warmer" disabled={target >= RANGE[1]} {...warmer.bind} className={button}><Plus className="size-6" /></button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

const warmthWord = (warmth: number) => (warmth < 34 ? "cool" : warmth < 67 ? "soft" : "warm");

function Panel({ name, lamps, room, set, indoor, look }: { name: string; lamps: GlassLamp[]; room: GlassRoom; set: (next: Partial<GlassRoom>) => void; indoor: number; look: Look }) {
  const ink = INK[look.tone];
  const header = useGlass<HTMLElement>(paneOf(look));
  const lit = room.on && room.lamps.length > 0;
  const summary = lit ? `${room.light}% ${warmthWord(room.warmth)}, ${room.lamps.length} ${room.lamps.length === 1 ? "lamp" : "lamps"}` : "Lights off";
  return (
    <section aria-label={name} className="grid" style={{ gridTemplateColumns: `repeat(4, ${look.unit}px)`, gap: look.gap, color: ink.text }}>
      <header ref={header} className="col-span-4 flex items-center justify-between px-6" style={{ height: look.unit * 0.86 }}>
        <div>
          <h3 className="text-[21px] font-semibold leading-tight tracking-[-0.03em]">{name}</h3>
          <p className="mt-0.5 text-[14px] tabular-nums" style={{ color: ink.muted }}>{summary}</p>
        </div>
        <LensSwitch on={room.on} onToggle={() => set({ on: !room.on })} label={`${name} lights`} look={look} />
      </header>
      <LightSlider label="Light" icon={<Sun />} value={room.light} dimmed={!lit} demo="light" look={look} describe={(v) => `${v} percent`} onChange={(light) => set({ light })} />
      <LightSlider label="Warmth" icon={<ThermometerSun />} value={room.warmth} dimmed={!lit} demo="warmth" look={look} describe={(v) => `${v} percent, ${warmthWord(v)}`} onChange={(warmth) => set({ warmth })} />
      {lamps.slice(0, 4).map((lamp) => {
        const on = room.lamps.includes(lamp.id);
        return <LampButton key={lamp.id} lamp={lamp} on={on} lit={room.on} look={look} onToggle={() => set({ lamps: on ? room.lamps.filter((id) => id !== lamp.id) : [...room.lamps, lamp.id] })} />;
      })}
      <Thermostat target={room.target} indoor={indoor} onChange={(target) => set({ target })} look={look} />
    </section>
  );
}

/** Room controls in glass. The light behind them is the light they control. */
export function GlassControlPanel({ name = "Front room", lamps = DEFAULT_LAMPS, value, defaultValue = DEFAULT_ROOM, onChange, indoor = 19.4, tone = "dark", frost = 0.5, backdrop = null, className = "" }: GlassControlPanelProps) {
  const box = useRef<HTMLDivElement>(null);
  const [{ unit, gap, well }, setFit] = useState({ unit: MAX_UNIT, gap: GAP, well: WELL });
  const [inner, setInner] = useState(defaultValue);
  const room = value ?? inner;
  const palette = useMemo(() => (tone === "light" ? dayLight : roomLight)(room, lamps.length), [room, lamps.length, tone]);

  const bulb = useMemo(() => lightAt(room.warmth, 1), [room.warmth]);

  useLayoutEffect(() => {
    const measure = () => {
      const wide = box.current!.clientWidth, unit = Math.min(MAX_UNIT, Math.floor((wide - 32 - GAP * 3) / 4));
      setFit(unit < SMALL ? { unit: Math.floor((wide - 20 - 8 * 3) / 4), gap: 8, well: 6 } : { unit, gap: GAP, well: WELL });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(box.current!);
    measure();
    return () => observer.disconnect();
  }, []);

  return (
    <GlassStage palette={palette} source={backdrop} fuse={Math.min(FUSE, gap - 1)} className={`font-sans antialiased ${className}`}>
      <div ref={box} className="relative grid h-full w-full select-none place-items-center py-8" style={{ minHeight: "inherit" }}>
        <Panel name={name} lamps={lamps} room={room} indoor={indoor} look={{ tone, frost, unit, gap, well, lit: bulb.glint, glow: bulb.light }} set={(next) => { const room2 = { ...room, ...next }; setInner(room2); onChange?.(room2); }} />
      </div>
    </GlassStage>
  );
}

export default function GlassControlPanelDemo(overrides: Partial<GlassControlPanelProps> = {}) {
  return <GlassControlPanel className="min-h-dvh w-full" {...overrides} />;
}
