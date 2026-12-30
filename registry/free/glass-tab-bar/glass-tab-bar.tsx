"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { AnimatePresence, animate, motion, useIsPresent, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform, useVelocity } from "motion/react";
import { Compass, Heart, House, LibraryBig, Search, X } from "lucide-react";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type GlassTab = {
  id: string;
  label: string;
  icon: ReactNode;
  /** A small count over the icon. */
  badge?: number;
};

export type GlassTabBarProps = {
  /** Three to five destinations. */
  tabs?: GlassTab[];
  /** Controlled destination. */
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  /** Placeholder of the search field. Pass null to leave search out. */
  search?: string | null;
  onSearch?: (query: string) => void;
  /** Accessible name of the navigation. */
  label?: string;
  tone?: "dark" | "light";
  /** 0 is clear glass, 1 is fully frosted. */
  frost?: number;
  palette?: GlassPaletteName;
  backdrop?: GlassSource | null;
  className?: string;
};

/* ------------------------------------------------------------------ */
/* Tokens                                                              */
/* ------------------------------------------------------------------ */

const BAR = 96;
const INSET = 8;
const GAP = 16;
const MAX_TAB = 118;
const LENS = BAR - INSET * 2;
/** Room kept between the bar and the edge of the stage. */
const MARGIN = 16;
/** Slabs this close run together, so the bar and search part like water. */
const FUSE = 26;
const FOLLOW = { type: "spring", stiffness: 420, damping: 32 } as const;
const POUR = { type: "spring", stiffness: 300, damping: 30 } as const;
const HOLD = { stiffness: 520, damping: 24 };

const INK = {
  dark: { text: "#ffffff", muted: "rgb(255 255 255 / .74)" },
  light: { text: "#141416", muted: "rgb(20 20 22 / .74)" },
};

const DEFAULT_TABS: GlassTab[] = [
  { id: "home", label: "Home", icon: <House /> },
  { id: "explore", label: "Explore", icon: <Compass /> },
  { id: "saved", label: "Saved", icon: <Heart />, badge: 3 },
  { id: "library", label: "Library", icon: <LibraryBig /> },
];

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
/* Parts                                                               */
/* ------------------------------------------------------------------ */

/** Below this width neighbouring labels would touch, so the icons stand alone. */
const NAMED = 52;

/** One drawing of every tab. The bar shows it twice: at rest, and under the lens. */
function Faces({ tabs, width, tone, active }: { tabs: GlassTab[]; width: number; tone: "dark" | "light"; active?: boolean }) {
  return (
    <div className="flex h-full" aria-hidden="true">
      {tabs.map((tab) => (
        <div key={tab.id} style={{ width }} className="relative flex shrink-0 flex-col items-center justify-center gap-1.5">
          <span className={`relative [&_svg]:size-7 ${active ? "[&_svg]:stroke-[2.3]" : "[&_svg]:stroke-[1.9]"}`}>
            {tab.icon}
            {tab.badge ? <span className={`absolute -right-2.5 -top-1.5 grid h-[17px] min-w-[17px] place-items-center rounded-full px-1 text-[11px] font-semibold leading-none tabular-nums ${tone === "dark" ? "bg-white text-black" : "bg-black text-white"}`}>{tab.badge}</span> : null}
          </span>
          {width >= NAMED ? <span className={`text-[13px] leading-none tracking-[-0.01em] ${active ? "font-semibold" : "font-medium"}`}>{tab.label}</span> : null}
        </div>
      ))}
    </div>
  );
}

/** The destinations, and the lens that slides between them or follows a finger. */
function Tabs({ tabs, active, onChange, tab, label, tone }: { tabs: GlassTab[]; active: number; onChange: (id: string) => void; tab: number; label: string; tone: "dark" | "light" }) {
  const reduce = useReducedMotion();
  const wake = useGlassWake();
  const nav = useRef<HTMLElement>(null);
  const held = useRef(false);
  /** Where the finger is, which is ahead of the lens while it catches up. */
  const aim = useRef(0);
  const x = useMotionValue(active * tab);
  const hold = useSpring(1, HOLD);
  // The lens stretches along its travel and thins to match, like a drop being pulled.
  const pull = useTransform(useVelocity(x), (v) => (reduce ? 0 : Math.min(Math.abs(v) / 5200, 0.22)));
  const scaleX = useTransform([hold, pull], ([h, p]: number[]) => h * (1 + p));
  const scaleY = useTransform([hold, pull], ([h, p]: number[]) => h * (1 - p * 0.55));
  const counter = useTransform(x, (v) => -v);
  // The resting faces step aside exactly where the lens is showing its own copy.
  const from = useTransform([x, scaleX], ([v, s]: number[]) => v + (tab * (1 - s)) / 2);
  const to = useTransform([x, scaleX], ([v, s]: number[]) => v + (tab * (1 + s)) / 2);
  const mask = useMotionTemplate`linear-gradient(90deg, #000 ${from}px, transparent ${from}px, transparent ${to}px, #000 ${to}px)`;
  const present = useIsPresent();
  const presence = useMotionValue(0);
  const lens = useGlass({ presence, radius: LENS / 2, bezel: 26, depth: 30, tone: "clear", tint: tone === "dark" ? 0.1 : 0.3, lens: true });

  useEffect(() => {
    if (held.current) return;
    const move = animate(x, active * tab, reduce ? { duration: 0 } : FOLLOW);
    wake();
    return () => move.stop();
  }, [active, tab, x, reduce, wake]);

  useEffect(() => {
    const move = animate(presence, present ? 1 : 0, reduce ? { duration: 0 } : { duration: present ? 0.32 : 0.14, ease: [0.22, 1, 0.36, 1], delay: present ? 0.06 : 0 });
    return () => move.stop();
  }, [present, presence, reduce]);

  const under = (event: ReactPointerEvent) => {
    const r = nav.current!.getBoundingClientRect();
    // The bar may be shown inside a scaled preview: measure in its own pixels.
    const zoom = r.width / nav.current!.offsetWidth || 1;
    return (aim.current = Math.min((tabs.length - 1) * tab, Math.max(0, (event.clientX - r.left) / zoom - tab / 2)));
  };
  const release = () => {
    if (!held.current) return;
    held.current = false;
    hold.set(1);
    // A quick press ends before the lens has set off, so go by the finger.
    const nearest = Math.round(aim.current / tab);
    if (nearest === active) animate(x, active * tab, reduce ? { duration: 0 } : FOLLOW);
    else onChange(tabs[nearest].id);
  };

  return (
    <nav
      ref={nav}
      aria-label={label}
      className="relative h-full touch-none select-none"
      style={{ width: tab * tabs.length }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        held.current = true;
        if (!reduce) hold.set(1.16);
        animate(x, under(event), reduce ? { duration: 0 } : FOLLOW);
      }}
      onPointerMove={(event) => held.current && animate(x, under(event), reduce ? { duration: 0 } : { type: "spring", stiffness: 900, damping: 60 })}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <motion.div className="absolute inset-0" style={{ color: INK[tone].muted, maskImage: mask, WebkitMaskImage: mask }}><Faces tabs={tabs} width={tab} tone={tone} /></motion.div>
      <motion.div ref={lens} data-demo="lens" className="absolute inset-y-0 left-0 overflow-hidden rounded-full" style={{ x, scaleX, scaleY, width: tab }}>
        <motion.div className="h-full" style={{ x: counter }}><Faces tabs={tabs} width={tab} tone={tone} active /></motion.div>
      </motion.div>
      <div className="absolute inset-0 flex">
        {tabs.map((item, index) => (
          <button
            key={item.id}
            type="button"
            data-demo={`tab-${item.id}`}
            aria-label={item.badge ? `${item.label}, ${item.badge} new` : item.label}
            aria-current={index === active ? "page" : undefined}
            onClick={() => onChange(item.id)}
            style={{ width: tab }}
            className="h-full cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-current"
          />
        ))}
      </div>
    </nav>
  );
}

const swap = (reduce: boolean | null) => ({
  initial: { opacity: 0, scale: reduce ? 1 : 0.9, filter: reduce ? "blur(0px)" : "blur(6px)" },
  animate: { opacity: 1, scale: 1, filter: "blur(0px)" },
  exit: { opacity: 0, scale: reduce ? 1 : 0.9, filter: reduce ? "blur(0px)" : "blur(6px)" },
  transition: { duration: reduce ? 0.1 : 0.2 },
});

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

function Bar({ tabs, active, onChange, search, onSearch, label, tone, frost, width }: Required<Pick<GlassTabBarProps, "tabs" | "label" | "tone" | "frost">> & Pick<GlassTabBarProps, "search" | "onSearch"> & { active: number; onChange: (id: string) => void; width: number }) {
  const reduce = useReducedMotion();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const ink = INK[tone];
  const slab = { radius: BAR / 2, bezel: 26, depth: 46, frost, tone, tint: tone === "dark" ? 0.34 : 0.56 };
  const bar = useGlass(slab);
  const finder = useGlass(slab);

  const room = width - MARGIN * 2 - INSET * 2 - (search ? BAR + GAP : 0);
  const tab = Math.min(MAX_TAB, Math.floor(room / tabs.length));
  const open = tab * tabs.length + INSET * 2;
  const total = open + GAP + BAR;
  const pour = reduce ? { duration: 0 } : POUR;
  const face = "absolute inset-0 grid cursor-pointer place-items-center rounded-full outline-none transition-[scale] duration-150 focus-visible:ring-2 focus-visible:ring-current active:scale-90 motion-reduce:active:scale-100";

  const toggle = (next: boolean) => {
    setSearching(next);
    if (!next) { setQuery(""); onSearch?.(""); }
    requestAnimationFrame(() => (next ? field.current : opener.current)?.focus({ preventScroll: true }));
  };

  return (
    <div className="flex" style={{ gap: GAP, height: BAR, color: ink.text }} onKeyDown={(event) => event.key === "Escape" && searching && toggle(false)}>
      <motion.div ref={bar} className="relative h-full" initial={false} animate={{ width: searching ? BAR : open }} transition={pour}>
        <AnimatePresence initial={false}>
          {searching ? (
            <motion.button key="back" type="button" data-demo="back" aria-label={`Close search and return to ${tabs[active].label}`} onClick={() => toggle(false)} className={`${face} [&_svg]:size-[26px]`} {...swap(reduce)}>{tabs[active].icon}</motion.button>
          ) : (
            <motion.div key="tabs" className="absolute" style={{ inset: INSET }} {...swap(reduce)}><Tabs {...{ tabs, active, onChange, tab, label, tone }} /></motion.div>
          )}
        </AnimatePresence>
      </motion.div>
      {search ? (
        <motion.div ref={finder} role="search" className="relative h-full" initial={false} animate={{ width: searching ? total - BAR - GAP : BAR }} transition={pour}>
          <AnimatePresence initial={false}>
            {searching ? (
              <motion.div key="field" className="absolute inset-0 flex items-center gap-3 pl-7 pr-5" {...swap(reduce)}>
                <Search className="size-6 shrink-0" aria-hidden="true" />
                <input
                  ref={field}
                  value={query}
                  aria-label={search}
                  placeholder={search}
                  data-demo="field"
                  onChange={(event) => { setQuery(event.target.value); onSearch?.(event.target.value); }}
                  style={{ "--ghost": ink.muted } as CSSProperties}
                  className="h-full min-w-0 flex-1 bg-transparent text-[19px] font-medium tracking-[-0.02em] outline-none placeholder:text-[var(--ghost)]"
                />
                <button type="button" aria-label="Close search" onClick={() => toggle(false)} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full outline-none transition-[scale] duration-150 focus-visible:ring-2 focus-visible:ring-current active:scale-90"><X className="size-5" /></button>
              </motion.div>
            ) : (
              <motion.button key="open" ref={opener} type="button" data-demo="search" aria-label="Search" onClick={() => toggle(true)} className={face} {...swap(reduce)}><Search className="size-7" /></motion.button>
            )}
          </AnimatePresence>
        </motion.div>
      ) : null}
    </div>
  );
}

/** A tab bar whose selection is a lens you can drag, with a search droplet that pours open. */
export function GlassTabBar({ tabs = DEFAULT_TABS, value, defaultValue, onChange, search = "Search your library", onSearch, label = "Main", tone = "dark", frost = 0.42, palette = "glacier", backdrop = null, className = "" }: GlassTabBarProps) {
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [inner, setInner] = useState(defaultValue ?? tabs[0]?.id);
  const active = Math.max(0, tabs.findIndex((tab) => tab.id === (value ?? inner)));

  useLayoutEffect(() => {
    const box = root.current!;
    const observer = new ResizeObserver(() => setWidth(box.clientWidth));
    observer.observe(box);
    setWidth(box.clientWidth);
    return () => observer.disconnect();
  }, []);

  if (!tabs.length) return null;
  return (
    <GlassStage day={tone === "light"} palette={palette} source={backdrop} seed={3} fuse={FUSE} className={`font-sans antialiased ${className}`}>
      {/* Sized by the stage's own padding, so a page can keep the bar clear of its other content. */}
      <div ref={root} className="grid h-full w-full select-none place-items-center" style={{ minHeight: "inherit" }}>
        <Bar {...{ tabs, active, search, onSearch, label, tone, frost, width }} onChange={(id) => { setInner(id); if (id !== tabs[active].id) onChange?.(id); }} />
      </div>
    </GlassStage>
  );
}

export default function GlassTabBarDemo(overrides: Partial<GlassTabBarProps> = {}) {
  return <GlassTabBar className="min-h-dvh w-full" {...overrides} />;
}
