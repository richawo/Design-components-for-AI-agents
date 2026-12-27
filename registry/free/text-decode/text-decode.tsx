"use client";

import { createElement, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from "react";
import { motion, useInView, type Variants } from "motion/react";

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
function subscribeToMotionPreference(onChange: () => void) {
  const query = matchMedia(REDUCED_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribeToMotionPreference, () => matchMedia(REDUCED_QUERY).matches, () => true);
}

/* ------------------------------------------------------------------ */
/* Glyph sets                                                           */
/* ------------------------------------------------------------------ */

/**
 * "auto" is case-aware: lowercase scrambles through lowercase, capitals through
 * capitals, digits through digits, and punctuation never scrambles. Words keep
 * their silhouette while they decode, which is what makes it read as type
 * rather than noise.
 */
export type TextDecodeGlyphs = "auto" | "symbols" | "blocks" | "binary" | "hex" | (string & {});

// Mid-width letters only: no i/l/j or m/w, so glyphs sit inside the final
// character's box even in a proportional face.
const LOWER = "abcdeghknopqrsuvxyz";
const UPPER = "ABCDEFGHKLNOPRSTUVXYZ";
const DIGIT = "0123456789";

const PRESETS: Record<string, string> = {
  symbols: "#%&*+=-/\\<>[]{}|:;_~",
  blocks: "░▒▓▖▗▘▝▚▞▙▛▜▟",
  binary: "01",
  hex: "0123456789ABCDEF",
};

/** Characters the effect leaves alone in "auto" mode. */
const isScramblable = (ch: string, glyphs: TextDecodeGlyphs) =>
  glyphs === "auto" ? /[A-Za-z0-9]/.test(ch) : /\S/.test(ch);

function poolFor(ch: string, glyphs: TextDecodeGlyphs) {
  if (glyphs === "auto") {
    if (/[a-z]/.test(ch)) return LOWER;
    if (/[A-Z]/.test(ch)) return UPPER;
    return DIGIT;
  }
  return PRESETS[glyphs] ?? glyphs;
}

/** Cheap, stable hash so a glyph sequence never repeats the same pattern twice in a row. */
function hash(a: number, b: number, c: number) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/* ------------------------------------------------------------------ */
/* Component                                                            */
/* ------------------------------------------------------------------ */

type Tag = "span" | "p" | "div" | "h1" | "h2" | "h3" | "h4" | "li" | "strong";

export type TextDecodeProps = {
  /** The text. Use \n for a hard line break; long lines wrap normally. */
  text?: string;
  /** "view" decodes once when 30% visible, "hover" on pointer enter or keyboard focus, "both" does both. */
  trigger?: "view" | "hover" | "both";
  /** How fast the resolving edge travels, in characters per second. Long strings are capped at ~1.1s. */
  speed?: number;
  /** "auto" (case-aware letters and digits), a preset ("symbols", "blocks", "binary", "hex") or your own string of glyphs. */
  glyphs?: TextDecodeGlyphs;
  /**
   * Colour of the brief flash as each character lands. Leave it out for the theme's own: a white
   * spark by night, wet black ink by day. On a light surface a pale colour is deepened to read.
   */
  flashColor?: string;
  /** The surface the text sits on. The text itself takes its colour from `className` or its parent. */
  theme?: "dark" | "light";
  /** Milliseconds to wait before the on-view decode. Stagger several lines with this. */
  delay?: number;
  /** Change this value to replay the decode. */
  replayKey?: string | number;
  /** Element to render. Inside a link or button, hover and focus on that parent trigger the effect. */
  as?: Tag;
  className?: string;
  style?: CSSProperties;
  onDone?: () => void;
};

type Cell = { ch: string; scramble: boolean } | { br: true };
type Phase = 0 | 1 | 2; // waiting, scrambling, resolved

const MAX_SWEEP = 1100;
const GLYPH_MS = 56;

/** The landing: a spark of light on a dark surface; on a light one, ink that is wet for a moment and then dries. */
const FLASH = {
  dark: { color: "#ffffff", halo: "0 0 12px", strength: 30 },
  light: { color: "#000000", halo: "0 0 9px", strength: 26 },
} as const;

/**
 * Daylight only: lowers a colour's lightness, keeping its hue, until it stands
 * 3:1 against white. A pale screen colour would vanish on paper. Colours that
 * already print, and anything that isn't a hex value, pass through untouched.
 */
function printable(color: string) {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color.trim())?.[1];
  if (!hex) return color;
  const rgb = (hex.length === 3 ? hex.replace(/./g, "$&$&") : hex).match(/../g)!.map((c) => parseInt(c, 16) / 255);
  const top = Math.max(...rgb);
  const low = Math.min(...rgb);
  const light = (top + low) / 2;
  const sat = top === low ? 0 : (top - low) / (1 - Math.abs(2 * light - 1));
  const at = (l: number) => {
    const chroma = (1 - Math.abs(2 * l - 1)) * sat;
    return rgb.map((c) => (top === low ? l : l + chroma * ((c - low) / (top - low) - 0.5)));
  };
  const contrast = (c: number[]) => {
    const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
  };
  let l = light;
  while (l > 0 && contrast(at(l)) < 3) l -= 0.01;
  return l === light ? color : `rgb(${at(l).map((c) => Math.round(c * 255)).join(" ")})`;
}

export function TextDecode({
  text = "Signal found at 1420 MHz.",
  trigger = "both",
  speed = 32,
  glyphs = "auto",
  flashColor: flashProp,
  theme = "dark",
  delay = 0,
  replayKey,
  as = "span",
  className,
  style,
  onDone,
}: TextDecodeProps) {
  const reduce = usePrefersReducedMotion();
  const flash = FLASH[theme];
  const flashColor = !flashProp ? flash.color : theme === "light" ? printable(flashProp) : flashProp;
  const rootRef = useRef<HTMLElement | null>(null);
  const cellRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const raf = useRef(0);
  const running = useRef(false);
  const seed = useRef(1);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  const reveals = trigger !== "hover";
  // The first render is the pre-reveal state, so server HTML never flashes the final text.
  const [armed] = useState(reveals);

  const cells = useMemo<Cell[]>(() => {
    const out: Cell[] = [];
    for (const ch of Array.from(text)) out.push(ch === "\n" ? { br: true } : { ch, scramble: isScramblable(ch, glyphs) });
    return out;
  }, [text, glyphs]);

  /** Writes one cell's state to the DOM. Never goes through React, so a 60-character line costs nothing. */
  const paint = (i: number, state: "hidden" | "glyph" | "old" | "final" | "flash", glyph = "") => {
    const el = cellRefs.current[i];
    if (!el) return;
    // The overlay comes first in each cell (see the render below), the real character last.
    const over = el.firstElementChild as HTMLElement;
    const base = el.lastElementChild as HTMLElement;
    if (state === "hidden") {
      base.style.opacity = "0";
      over.style.opacity = "0";
    } else if (state === "glyph") {
      base.style.opacity = "0";
      over.getAnimations().forEach((a) => a.cancel());
      if (over.textContent !== glyph) over.textContent = glyph;
      over.style.color = "currentColor";
      over.style.textShadow = "none";
      over.style.opacity = "0.5";
    } else if (state === "old") {
      // The previous value holds its place until the wave reaches it.
      base.style.opacity = "0";
      over.getAnimations().forEach((a) => a.cancel());
      over.textContent = glyph;
      over.style.color = "currentColor";
      over.style.textShadow = "none";
      over.style.opacity = glyph ? "1" : "0";
    } else if (state === "final") {
      base.style.opacity = "1";
      over.getAnimations().forEach((a) => a.cancel());
      over.style.opacity = "0";
    } else {
      base.style.opacity = "1";
      over.textContent = (cells[i] as { ch: string }).ch;
      over.style.color = flashColor;
      over.style.textShadow = `${flash.halo} color-mix(in srgb, ${flashColor} ${flash.strength}%, transparent)`;
      over.style.opacity = "1";
      over
        .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 560, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" })
        .finished.then(() => {
          over.style.opacity = "0";
        })
        .catch(() => {});
    }
  };

  const showAll = () => {
    cancelAnimationFrame(raf.current);
    running.current = false;
    cells.forEach((c, i) => {
      if (!("br" in c)) paint(i, "final");
    });
  };

  /** "reveal" starts from nothing; "replay" sweeps a scramble band through text that is already there. */
  const run = (mode: "reveal" | "replay", wait = 0, from?: string) => {
    cancelAnimationFrame(raf.current);
    running.current = true;
    const s = ++seed.current;
    const old = from === undefined ? null : Array.from(from.replace(/\n/g, " "));
    const idx: number[] = [];
    cells.forEach((c, i) => {
      if ("br" in c) return;
      // On a text change, characters that didn't change stay put: only the difference decodes.
      if (old && old[i] === c.ch) paint(i, "final");
      else idx.push(i);
    });
    const n = idx.length;
    const stagger = Math.min(1000 / Math.max(1, speed), MAX_SWEEP / Math.max(1, n));
    const lead = Math.min(380, Math.max(170, stagger * 7));
    const phases: Phase[] = new Array(cells.length).fill(0);
    const offsets = cells.map((_, i) => hash(i, s, 7) % GLYPH_MS);
    const t0 = performance.now() + wait;
    if (mode === "reveal") idx.forEach((i) => paint(i, "hidden"));
    else if (old) idx.forEach((i) => paint(i, "old", old[i] ?? ""));

    const tick = (now: number) => {
      const t = now - t0;
      let pending = false;
      for (let k = 0; k < n; k++) {
        const i = idx[k];
        const cell = cells[i] as { ch: string; scramble: boolean };
        const start = k * stagger;
        const end = cell.scramble ? start + lead : start;
        if (t < start) {
          pending = true;
          continue;
        }
        if (t < end) {
          pending = true;
          const step = Math.floor((t + offsets[i]) / GLYPH_MS);
          const pool = poolFor(cell.ch, glyphs);
          let g = pool[hash(i, step, s) % pool.length];
          if (g === cell.ch && pool.length > 1) g = pool[(pool.indexOf(g) + 1) % pool.length];
          phases[i] = 1;
          paint(i, "glyph", g);
          continue;
        }
        if (phases[i] !== 2) {
          phases[i] = 2;
          // Spaces and punctuation simply appear; scrambled characters land with a flash.
          paint(i, cell.scramble ? "flash" : "final");
        }
      }
      if (pending) raf.current = requestAnimationFrame(tick);
      else {
        running.current = false;
        doneRef.current?.();
      }
    };
    raf.current = requestAnimationFrame(tick);
  };

  // Keep the latest closures for the listeners below without re-binding them.
  const runRef = useRef(run);
  runRef.current = run;
  const showAllRef = useRef(showAll);
  showAllRef.current = showAll;

  // On-view decode (once), text changes, and the reduced-motion shortcut.
  const prevText = useRef(text);
  const revealed = useRef(false);
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const from = prevText.current;
    prevText.current = text;
    if (reduce) {
      showAllRef.current();
      return;
    }
    if (from !== text) {
      // The old value scrambles into the new one, left to right.
      revealed.current = true;
      runRef.current("replay", 0, from);
      return;
    }
    if (!reveals || revealed.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          revealed.current = true;
          runRef.current("reveal", delay);
        }
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cells, reduce]);

  // Hover and keyboard focus, on the nearest interactive ancestor when there is one.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || trigger === "view" || reduce) return;
    const target = (el.closest("a, button, [role='button'], [data-decode-trigger]") as HTMLElement | null) ?? el;
    const go = () => {
      if (!running.current) runRef.current("replay");
    };
    const onFocus = () => {
      if (target.matches(":focus-visible")) go();
    };
    target.addEventListener("pointerenter", go);
    target.addEventListener("focusin", onFocus);
    return () => {
      target.removeEventListener("pointerenter", go);
      target.removeEventListener("focusin", onFocus);
    };
  }, [trigger, reduce]);

  // Explicit replays.
  const prevReplay = useRef(replayKey);
  useEffect(() => {
    if (prevReplay.current === replayKey) return;
    prevReplay.current = replayKey;
    if (reduce) return;
    runRef.current(reveals ? "reveal" : "replay");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayKey]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  cellRefs.current.length = cells.length;

  return createElement(
    as,
    {
      ref: (node: HTMLElement | null) => {
        rootRef.current = node;
      },
      className,
      style,
    },
    <>
      <style>{CSS}</style>
      <span className="sr-only select-none">{text}</span>
      <span aria-hidden="true">
        {cells.map((c, i) =>
          "br" in c ? (
            <br key={i} />
          ) : c.ch === " " ? (
            <span
              key={i}
              ref={(node) => {
                cellRefs.current[i] = node;
              }}
              className="tdc-cell"
            >
              <span className="tdc-over" />
              <span> </span>
            </span>
          ) : (
            <span
              key={i}
              ref={(node) => {
                cellRefs.current[i] = node;
              }}
              className="tdc-cell"
            >
              {/* The overlay goes BEFORE the character: placed after it, a cell that ends a soft-wrapped line splits across the break and the overlay's box collapses to zero width, so its glyphs and flash land off the letter. */}
              <span className="tdc-over" />
              {/* The final character is always in the flow (only its opacity changes), so its width is reserved from frame one. */}
              <span style={armed ? { opacity: 0 } : undefined}>{c.ch}</span>
            </span>
          ),
        )}
      </span>
    </>,
  );
}

/**
 * The overlay fills the character's content box and centres its glyph on both
 * axes. Centring any line box inside the content area puts its baseline exactly
 * on the real character's baseline, whatever the font or line-height.
 */
const CSS = `.tdc-cell{position:relative}.tdc-over{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;user-select:none;-webkit-user-select:none;opacity:0;white-space:pre}`;

/* ------------------------------------------------------------------ */
/* Demo                                                                 */
/* ------------------------------------------------------------------ */

const readings = [
  "Hydrogen line · drift corrected 0.003 Hz · 04:12:51 UTC",
  "Hydrogen line · SNR 41.7 dB · 04:12:55 UTC",
  "Hydrogen line · source RA 19h 22m 40s · 04:12:59 UTC",
  "Hydrogen line · integration 6 of 8 complete · 04:13:03 UTC",
];

/** The Headline control's default; the frame renders it with its designed line break. */
const DEFAULT_HEADLINE = "Signal found at 1420 MHz.";
const DEFAULT_HEADLINE_LINES = "Signal found\nat 1420 MHz.";

const links = ["Archive", "Observations", "Instruments", "Contact"];

/** Semantic only: the status line is live. Everything else is one ink at stepped opacities. */
const LIVE = { dark: "#7dd3a8", light: "#0f8f5b" } as const;

/** The stage's classes, once per surface. */
const THEMES = {
  dark: {
    stage: "flex min-h-dvh w-full items-center justify-center bg-black px-5 py-16 text-white sm:px-10",
    eyebrow: "font-mono text-[11px] uppercase tracking-[0.18em] text-white/65",
    headline: "font-display text-[clamp(2.75rem,1.1rem+6.2cqi,6.5rem)] font-medium leading-[0.95] tracking-[-0.045em] text-white",
    status: "mt-9 flex items-start gap-3 font-mono text-[12.5px] leading-[1.6] text-white/65 @xl:text-[13px]",
    rule: "absolute inset-x-0 top-0 h-px origin-left bg-white/[0.09]",
    link: "group inline-flex h-11 items-center gap-2.5 rounded-[6px] px-2 font-mono text-[12px] uppercase tracking-[0.14em] text-white/65 outline-none transition-colors duration-150 hover:text-white focus-visible:text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black active:translate-y-px",
    number: "tabular-nums text-white/65 transition-colors duration-150 group-hover:text-white/65",
    replay:
      "group inline-flex h-11 items-center gap-2 self-start rounded-full px-4 font-mono text-[11px] uppercase tracking-[0.16em] text-white/65 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)] outline-none transition-[color,background-color,scale] duration-150 hover:bg-white/[0.04] hover:text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black active:scale-[0.97] @xl:self-auto",
  },
  light: {
    stage: "flex min-h-dvh w-full items-center justify-center bg-[#fafafa] px-5 py-16 text-[#171719] [color-scheme:light] sm:px-10",
    eyebrow: "font-mono text-[11px] uppercase tracking-[0.18em] text-[#171719]/70",
    headline: "font-display text-[clamp(2.75rem,1.1rem+6.2cqi,6.5rem)] font-medium leading-[0.95] tracking-[-0.045em] text-[#171719]",
    status: "mt-9 flex items-start gap-3 font-mono text-[12.5px] leading-[1.6] text-[#171719]/70 @xl:text-[13px]",
    rule: "absolute inset-x-0 top-0 h-px origin-left bg-[#171719]/10",
    link: "group inline-flex h-11 items-center gap-2.5 rounded-[6px] px-2 font-mono text-[12px] uppercase tracking-[0.14em] text-[#171719]/75 outline-none transition-colors duration-150 hover:text-[#171719] focus-visible:text-[#171719] focus-visible:ring-2 focus-visible:ring-[#171719]/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#fafafa] active:translate-y-px",
    number: "tabular-nums text-[#171719]/65 transition-colors duration-150 group-hover:text-[#171719]/65",
    replay:
      "group inline-flex h-11 items-center gap-2 self-start rounded-full bg-white px-4 font-mono text-[11px] uppercase tracking-[0.16em] text-[#171719]/75 shadow-[0_0_0_1px_rgba(23,23,25,0.09),0_1px_2px_rgba(23,23,25,0.06),0_8px_18px_-12px_rgba(23,23,25,0.24)] outline-none transition-[color,box-shadow,scale] duration-150 hover:text-[#171719] hover:shadow-[0_0_0_1px_rgba(23,23,25,0.16),0_1px_2px_rgba(23,23,25,0.08),0_12px_22px_-12px_rgba(23,23,25,0.32)] focus-visible:ring-2 focus-visible:ring-[#171719]/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#fafafa] active:scale-[0.97] @xl:self-auto",
  },
} as const;
const EASE = [0.22, 1, 0.36, 1] as const;
const READING_MS = 4200;

/**
 * Demo timeline, in seconds. The decodes are the entrance for the type
 * (eyebrow, then heading, then the status line); the rest of the frame follows
 * once the heading has mostly resolved: the live dot, the rule, the nav and
 * the replay control.
 */
const DEMO_T = { heading: 0.16, status: 0.52, dot: 0.6, rule: 0.62, nav: 0.7, navStep: 0.05, replay: 0.92 } as const;

const rise: Variants = {
  hidden: { opacity: 0, y: 10, filter: "blur(6px)" },
  show: (delay: number) => ({ opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.55, ease: EASE, delay }, transitionEnd: { filter: "none" } }),
};
const drawX: Variants = {
  hidden: { scaleX: 0 },
  show: (delay: number) => ({ scaleX: 1, transition: { duration: 0.8, ease: EASE, delay } }),
};
const pop: Variants = {
  hidden: { opacity: 0, scale: 0.3 },
  show: (delay: number) => ({ opacity: 1, scale: 1, transition: { duration: 0.4, ease: EASE, delay } }),
};
const fade: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.15 } },
};

/** The one ambient signal: the status line takes a new reading every few seconds (paused offscreen and in hidden tabs). */
function useReadings(ref: RefObject<HTMLElement | null>) {
  const [reading, setReading] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(el);
    const id = window.setInterval(() => {
      if (visible && !document.hidden) setReading((r) => (r + 1) % readings.length);
    }, READING_MS);
    return () => {
      io.disconnect();
      window.clearInterval(id);
    };
  }, [ref]);
  return readings[reading];
}

/** The decode on its stage. Overrides (the page's Customize panel) go to the headline; any change to the effect replays the whole frame so it can be seen. The first flash swatch stands for the theme's own. */
function TextDecodeDemo({ theme = "dark", flashColor: flash, ...overrides }: Partial<TextDecodeProps> = {}) {
  const look = THEMES[theme];
  const flashColor = flash === FLASH.dark.color ? undefined : flash;
  const [replay, setReplay] = useState(0);
  const reduce = usePrefersReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const reading = useReadings(stageRef);
  // Same threshold as the decodes, so the frame and the type start together.
  const inView = useInView(stageRef, { once: true, amount: 0.3 });
  const v = reduce ? fade : rise;

  // Tuning the effect (glyphs, speed, flash) replays the frame; typing new text is handled by the component itself.
  const { glyphs, speed } = overrides;
  // Compared against the previous values (not a first-run flag) so React StrictMode's double-invoked effects never replay on mount.
  const prevTune = useRef({ glyphs, speed, flashColor });
  useEffect(() => {
    const p = prevTune.current;
    if (p.glyphs === glyphs && p.speed === speed && p.flashColor === flashColor) return;
    prevTune.current = { glyphs, speed, flashColor };
    setReplay((r) => r + 1);
  }, [glyphs, speed, flashColor]);
  // A picked glyph set reaches every line; at the default the nav and status keep their own sets (symbols, binary).
  const picked = glyphs && glyphs !== "auto" ? glyphs : undefined;
  // The default headline keeps its designed hard break; typed text wraps (and balances) on its own.
  const customText = overrides.text !== undefined && overrides.text !== DEFAULT_HEADLINE;
  const { text: _text, ...headlineOverrides } = overrides;

  return (
    <div className={look.stage}>
      <motion.div ref={stageRef} initial="hidden" animate={inView ? "show" : "hidden"} className="@container w-full max-w-[960px]">
        <TextDecode
          as="p"
          text="Observation log · Dish 04 / 07"
          trigger="both"
          glyphs={glyphs}
          flashColor={flashColor}
          replayKey={replay}
          theme={theme}
          className={look.eyebrow}
        />

        <TextDecode
          as="h2"
          trigger="view"
          delay={DEMO_T.heading * 1000}
          speed={26}
          replayKey={replay}
          theme={theme}
          flashColor={flashColor}
          className={`mt-6 ${customText ? "max-w-[14em] text-balance" : ""} ${look.headline}`}
          {...headlineOverrides}
          text={customText ? overrides.text : DEFAULT_HEADLINE_LINES}
        />

        <p className={look.status}>
          <motion.span aria-hidden="true" variants={reduce ? fade : pop} custom={DEMO_T.dot} className="relative mt-[7px] flex size-1.5 shrink-0">
            {!reduce && <span className="absolute inset-0 animate-ping rounded-full opacity-60" style={{ background: LIVE[theme] }} />}
            <span className="relative size-1.5 rounded-full" style={{ background: LIVE[theme] }} />
          </motion.span>
          <TextDecode theme={theme} text={reading} trigger="view" glyphs={picked ?? "binary"} flashColor={flashColor} delay={DEMO_T.status * 1000} speed={60} replayKey={replay} />
        </p>

        <div className="relative mt-14 flex flex-col gap-6 pt-5 @xl:flex-row @xl:items-center @xl:justify-between">
          <motion.span aria-hidden="true" variants={reduce ? fade : drawX} custom={DEMO_T.rule} className={look.rule} />
          <nav aria-label="Observatory">
            <ul className="-mx-2 grid grid-cols-2 gap-x-2 gap-y-1 @md:flex @md:flex-wrap @md:gap-x-4">
              {links.map((l, i) => (
                <motion.li key={l} variants={v} custom={DEMO_T.nav + i * DEMO_T.navStep}>
                  <a
                    href={`#${l.toLowerCase()}`}
                    data-demo={`link-${l.toLowerCase()}`}
                    className={look.link}
                  >
                    <span aria-hidden="true" className={look.number}>
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <TextDecode theme={theme} text={l} trigger="hover" glyphs={picked ?? "symbols"} flashColor={flashColor} speed={40} />
                  </a>
                </motion.li>
              ))}
            </ul>
          </nav>
          <motion.button
            type="button"
            data-demo="replay"
            variants={v}
            custom={DEMO_T.replay}
            onClick={() => setReplay((r) => r + 1)}
            className={look.replay}
          >
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-3.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-rotate-45">
              <path d="M2.75 8a5.25 5.25 0 1 0 1.6-3.77" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M2.5 2.5v2.75h2.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Replay
          </motion.button>
        </div>
      </motion.div>
    </div>
  );
}

export default TextDecodeDemo;
