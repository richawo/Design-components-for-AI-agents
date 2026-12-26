"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { AnimatePresence, motion, useIsPresent, useMotionValue, useReducedMotion, type MotionValue, type Variants } from "motion/react";

/* ------------------------------------------------------------------ */
/* Types                                                                */
/* ------------------------------------------------------------------ */

export type Announcement = {
  id: string;
  /** Small pill before the text, e.g. "New". It shimmers once each time it rolls in. */
  badge?: string;
  text: string;
  /** Shorter text for narrow containers (under 896px). Falls back to `text`. */
  short?: string;
  link?: { label: string; href: string };
};

export type HeaderAnnouncementTheme = "dark" | "light";

export type HeaderAnnouncementProps = {
  messages?: Announcement[];
  /** Time each message stays up, in ms. Rotation pauses on hover and focus. */
  interval?: number;
  /** Controlled visibility. Omit to let the strip manage itself. */
  open?: boolean;
  /** Starting visibility when uncontrolled. */
  defaultOpen?: boolean;
  /** Called after the dismiss button is pressed, with the id of the message on show. Persist it however you like. */
  onDismiss?: (id: string) => void;
  /** Optional: remember dismissal in localStorage under this key. Off by default. */
  storageKey?: string;
  /** Optional brand colour for the badge. Without one (or with plain white) the badge takes the theme’s own ink, so the strip stays monochrome. */
  accent?: string;
  /** Show the dismiss button. Turn it off for a notice that has to stay up. */
  dismissible?: boolean;
  /** Show the pager segments (wide containers only). Hidden automatically with a single message. */
  pager?: boolean;
  /** The page the strip sits on: near-black, or white over an off-white page. */
  theme?: HeaderAnnouncementTheme;
  className?: string;
};

/* ------------------------------------------------------------------ */
/* Tokens                                                               */
/* ------------------------------------------------------------------ */

const COLOR = {
  dark: {
    strip: "#0b0b0c",
    page: "#000000",
    /** Badge ink when no accent is passed. */
    badge: "#ffffff",
  },
  light: {
    strip: "#ffffff",
    page: "#f7f7f8",
    badge: "#171719",
  },
} as const;

/** Every painted surface as one whole class string per theme. Dark is the default. */
const THEMES = {
  dark: {
    strip: "relative overflow-hidden text-white",
    stripEdge: "@container border-b border-white/[0.08]",
    dismiss: "relative z-10 flex size-11 items-center justify-center rounded-lg text-white/65 outline-none transition-[color,background-color,transform] duration-150 hover:bg-white/[0.06] hover:text-white active:scale-[0.94] focus-visible:ring-2 focus-visible:ring-white/70 @2xl:size-7 @2xl:rounded-md pointer-coarse:before:absolute pointer-coarse:before:-inset-1.5",
    segment: "group flex h-6 w-6 pointer-coarse:relative pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-2 items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-white/70",
    segmentTrack: "relative block h-[3px] w-4 origin-left overflow-hidden rounded-full bg-white/[0.16] transition-colors duration-150 group-hover:bg-white/30",
    fillPaused: "bg-white/55",
    fillRunning: "bg-white/90",
    text: "min-w-0 truncate text-[13px] leading-none tracking-[-0.005em] text-white/80",
    link: "group/l relative flex shrink-0 items-center gap-1 rounded-md text-[13px] font-medium leading-none text-white outline-none after:absolute after:-inset-x-1.5 after:-inset-y-2 focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0b0c] @max-2xl:static @max-2xl:after:inset-0 @max-2xl:after:rounded-none",
    linkArrow: "size-3.5 text-white/60 transition-[transform,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/l:translate-x-0.5 group-hover/l:text-white",
    shimmer: "pointer-events-none absolute inset-0 bg-[linear-gradient(100deg,transparent_25%,rgba(255,255,255,0.5)_50%,transparent_75%)] mix-blend-plus-lighter",
    page: "min-h-[560px] text-white",
    pageBar: "border-b border-white/[0.06]",
    pageEyebrow: "font-mono text-[11px] uppercase tracking-[0.14em] text-white/65",
    pageLead: "mt-5 max-w-[56ch] text-pretty text-[16px] leading-[1.65] text-white/60",
    note: "grid grid-cols-[32px_1fr] gap-x-4 gap-y-1.5 border-t border-white/[0.08] py-5 sm:grid-cols-[48px_240px_1fr] sm:gap-x-6",
    noteIndex: "font-mono text-[11px] leading-[22px] tabular-nums text-white/65",
    noteBody: "col-start-2 text-pretty text-[14px] leading-[1.6] text-white/65 sm:col-start-3",
    bringBack: "h-9 rounded-full px-4 font-mono text-[11.5px] uppercase tracking-[0.12em] text-white/65 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)] outline-none transition-[color,background-color,transform] duration-150 hover:bg-white/[0.04] hover:text-white active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-white/70",
  },
  light: {
    strip: "relative overflow-hidden text-[#171719]",
    stripEdge: "@container border-b border-[#171719]/[0.09]",
    dismiss: "relative z-10 flex size-11 items-center justify-center rounded-lg text-[#171719]/65 outline-none transition-[color,background-color,transform] duration-150 hover:bg-[#171719]/[0.06] hover:text-[#171719] active:scale-[0.94] focus-visible:ring-2 focus-visible:ring-[#171719]/70 @2xl:size-7 @2xl:rounded-md pointer-coarse:before:absolute pointer-coarse:before:-inset-1.5",
    segment: "group flex h-6 w-6 pointer-coarse:relative pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-2 items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[#171719]/70",
    segmentTrack: "relative block h-[3px] w-4 origin-left overflow-hidden rounded-full bg-[#171719]/[0.14] transition-colors duration-150 group-hover:bg-[#171719]/30",
    fillPaused: "bg-[#171719]/50",
    fillRunning: "bg-[#171719]/90",
    text: "min-w-0 truncate text-[13px] leading-none tracking-[-0.005em] text-[#171719]/80",
    link: "group/l relative flex shrink-0 items-center gap-1 rounded-md text-[13px] font-medium leading-none text-[#171719] outline-none after:absolute after:-inset-x-1.5 after:-inset-y-2 focus-visible:ring-2 focus-visible:ring-[#171719]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-white @max-2xl:static @max-2xl:after:inset-0 @max-2xl:after:rounded-none",
    linkArrow: "size-3.5 text-[#171719]/60 transition-[transform,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/l:translate-x-0.5 group-hover/l:text-[#171719]",
    shimmer: "pointer-events-none absolute inset-0 bg-[linear-gradient(100deg,transparent_25%,rgba(255,255,255,0.9)_50%,transparent_75%)]",
    page: "min-h-[560px] text-[#171719] [color-scheme:light]",
    pageBar: "border-b border-[#171719]/[0.07]",
    pageEyebrow: "font-mono text-[11px] uppercase tracking-[0.14em] text-[#171719]/65",
    pageLead: "mt-5 max-w-[56ch] text-pretty text-[16px] leading-[1.65] text-[#171719]/70",
    note: "grid grid-cols-[32px_1fr] gap-x-4 gap-y-1.5 border-t border-[#171719]/[0.09] py-5 sm:grid-cols-[48px_240px_1fr] sm:gap-x-6",
    noteIndex: "font-mono text-[11px] leading-[22px] tabular-nums text-[#171719]/65",
    noteBody: "col-start-2 text-pretty text-[14px] leading-[1.6] text-[#171719]/70 sm:col-start-3",
    bringBack: "h-9 rounded-full px-4 font-mono text-[11.5px] uppercase tracking-[0.12em] text-[#171719]/70 bg-white shadow-[0_0_0_1px_rgba(23,23,25,0.1),0_1px_2px_rgba(23,23,25,0.06)] outline-none transition-[color,background-color,transform] duration-150 hover:bg-[#f3f3f4] hover:text-[#171719] active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-[#171719]/70",
  },
} as const;

type Paint = (typeof THEMES)[HeaderAnnouncementTheme];

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const EASE_IN = [0.4, 0, 1, 1] as const;
const EASE_IN_OUT = [0.65, 0, 0.35, 1] as const;

/** Durations in seconds. */
const MOTION = {
  unfold: 0.36, // strip height 0 → auto
  fold: 0.32, // height → 0 on dismiss
  roll: 0.5, // message roll
  shimmer: 0.9,
  shimmerDelay: 0.35,
  fade: 0.15, // reduced motion
} as const;

/** First view: the strip unfolds, the pager segments draw, the message rolls up, dismiss lands last; then the timer starts. */
const INTRO = {
  item: 0.45,
  rise: 8, // px
  blur: 6, // px
  pagerAt: 0.14,
  segmentStagger: 0.04,
  messageAt: 0.18,
  dismissAt: 0.36,
  /** The rotation timer starts once everything has landed, so the first segment fills after its block arrives. */
  done: 0.7,
} as const;

const RISE: Variants = {
  hidden: { opacity: 0, y: INTRO.rise, filter: `blur(${INTRO.blur}px)` },
  shown: (delay: number = 0) => ({ opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: INTRO.item, ease: EASE_OUT, delay } }),
};
const FADE: Variants = { hidden: { opacity: 0 }, shown: { opacity: 1, transition: { duration: MOTION.fade } } };
const riseVariants = (reduce: boolean) => (reduce ? FADE : RISE);

/** A pager segment's track draws from its left edge. */
const DRAW: Variants = {
  hidden: { scaleX: 0, opacity: 0 },
  shown: (delay: number = 0) => ({ scaleX: 1, opacity: 1, transition: { duration: 0.4, ease: EASE_OUT, delay } }),
};

const DEFAULT_MESSAGES: Announcement[] = [
  {
    id: "v3",
    badge: "New",
    text: "Outpost 3.0 is here: incidents now draft their own postmortems.",
    short: "Outpost 3.0 drafts your postmortems",
    link: { label: "Read the release", href: "#release" },
  },
  {
    id: "week",
    badge: "Event",
    text: "Incident Week, 14–16 November: four talks, zero slide decks.",
    short: "Incident Week, 14–16 Nov",
    link: { label: "Save a seat", href: "#incident-week" },
  },
  {
    id: "tf",
    badge: "Beta",
    text: "The Terraform provider now manages on-call rotas as code.",
    short: "On-call rotas as code, in Terraform",
    link: { label: "View the docs", href: "#terraform" },
  },
];

/* ------------------------------------------------------------------ */
/* Hooks                                                                */
/* ------------------------------------------------------------------ */

/** Whether the element is on screen; the rotation pauses when it isn't. */
function useOnScreen(ref: RefObject<HTMLElement | null>) {
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return onScreen;
}

/**
 * Accumulates elapsed time in a rAF loop and writes 0–1 into `progress` (no React
 * renders per frame); calls `onDone` when a message's time is up. Elapsed time
 * survives pauses, so hovering holds the bar where it is.
 */
function useRotationTimer({ progress, interval, paused, index, onDone }: { progress: MotionValue<number>; interval: number; paused: boolean; index: number; onDone: () => void }) {
  const elapsed = useRef(0);
  useEffect(() => {
    elapsed.current = 0;
    progress.set(0);
  }, [index, progress]);
  useEffect(() => {
    if (paused) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      // Cap each step so a tab returning from the background doesn't skip a message.
      elapsed.current += Math.min(now - last, 100);
      last = now;
      const p = elapsed.current / interval;
      if (p >= 1) return onDone();
      progress.set(p);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, interval, index, onDone, progress]);
}

/* ------------------------------------------------------------------ */
/* Component                                                            */
/* ------------------------------------------------------------------ */

export function HeaderAnnouncement({
  messages = DEFAULT_MESSAGES,
  interval = 5200,
  open,
  defaultOpen = true,
  onDismiss,
  storageKey,
  accent,
  dismissible = true,
  pager = true,
  theme = "dark",
  className = "",
}: HeaderAnnouncementProps) {
  const [innerOpen, setInnerOpen] = useState(defaultOpen);
  const visible = (open ?? innerOpen) && messages.length > 0;

  // Optional persistence. Read once on mount; never required.
  useEffect(() => {
    if (!storageKey) return;
    try {
      if (window.localStorage.getItem(storageKey) === "dismissed") setInnerOpen(false);
    } catch {
      /* storage blocked: stay open */
    }
  }, [storageKey]);

  const dismiss = (id: string) => {
    if (open === undefined) setInnerOpen(false);
    if (storageKey) {
      try {
        window.localStorage.setItem(storageKey, "dismissed");
      } catch {
        /* storage blocked: dismissal lasts for this visit only */
      }
    }
    onDismiss?.(id);
  };

  // The strip mounts per showing, so bringing it back replays its entrance.
  return <AnimatePresence>{visible ? <Strip key="strip" theme={theme} messages={messages} interval={interval} accent={accent} dismissible={dismissible} pager={pager} onDismiss={dismiss} className={className} /> : null}</AnimatePresence>;
}

function Strip({
  theme,
  messages,
  interval,
  accent,
  dismissible,
  pager,
  onDismiss,
  className,
}: {
  theme: HeaderAnnouncementTheme;
  messages: Announcement[];
  interval: number;
  accent?: string;
  dismissible: boolean;
  pager: boolean;
  onDismiss: (id: string) => void;
  className: string;
}) {
  const t = THEMES[theme];
  const reduce = useReducedMotion() ?? false;
  const uid = useId();
  const rootRef = useRef<HTMLElement>(null);
  const progress = useMotionValue(0);
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [landed, setLanded] = useState(false);
  const onScreen = useOnScreen(rootRef);
  const count = messages.length;
  const current = messages[Math.min(index, count - 1)];
  const rise = riseVariants(reduce);

  useEffect(() => {
    const timer = window.setTimeout(() => setLanded(true), reduce ? 0 : INTRO.done * 1000);
    return () => window.clearTimeout(timer);
  }, [reduce]);

  const go = useCallback(
    (next: number, direction: 1 | -1) => {
      setDir(direction);
      setIndex(((next % count) + count) % count);
    },
    [count],
  );
  const advance = useCallback(() => go(index + 1, 1), [go, index]);

  const paused = hover || focus || !onScreen || reduce || count < 2;
  useRotationTimer({ progress, interval, paused: paused || !landed, index, onDone: advance });

  return (
    <motion.section
      ref={rootRef}
      aria-label="Announcements"
      aria-roledescription="carousel"
      initial={{ height: 0 }}
      animate={{ height: "auto", transition: { duration: reduce ? 0 : MOTION.unfold, ease: EASE_OUT } }}
      exit={{ height: 0, transition: { duration: reduce ? 0 : MOTION.fold, ease: EASE_IN_OUT, delay: reduce ? 0 : 0.06 } }}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setFocus(false)}
      style={{ backgroundColor: COLOR[theme].strip }}
      className={`${t.strip} ${className}`}
    >
      <motion.div exit={{ opacity: 0, transition: { duration: 0.14, ease: EASE_IN } }} className={t.stripEdge}>
        <div className={`mx-auto grid h-11 max-w-[1280px] grid-cols-[1fr_auto] items-center pl-4 ${dismissible ? "pr-1" : "pr-4"} @2xl:h-10 @2xl:grid-cols-[96px_1fr_96px] @2xl:px-6`}>
          {count > 1 && pager ? (
            <Pager t={t} messages={messages} index={index} progress={progress} reduce={reduce} paused={paused && !reduce} onPick={(i) => go(i, i < index ? -1 : 1)} />
          ) : (
            <span className="hidden @2xl:block" />
          )}

          {/* Message roll: the first message rolls up into place as part of the entrance. */}
          <div className="relative h-full min-w-0 overflow-hidden" aria-live={paused ? "polite" : "off"} aria-atomic="true">
            <AnimatePresence initial custom={dir}>
              <AnnouncementSlide
                key={current.id}
                direction={dir}
                reduce={reduce}
                landed={landed}
                id={`${uid}-msg-${current.id}`}
                label={`${index + 1} of ${count}`}
              >
                <Message theme={theme} message={current} accent={accent} reduce={reduce} shimmerDelay={(landed ? 0 : INTRO.messageAt) + MOTION.shimmerDelay} />
              </AnnouncementSlide>
            </AnimatePresence>
          </div>

          {dismissible ? (
            <motion.div variants={rise} initial="hidden" animate="shown" custom={INTRO.dismissAt} className="flex justify-end">
              <button
                type="button"
                data-demo="dismiss"
                onClick={() => onDismiss(current.id)}
                aria-label="Dismiss announcements"
                className={t.dismiss}
              >
                <svg viewBox="0 0 16 16" className="size-3.5" fill="none" aria-hidden="true">
                  <path d="m4 4 8 8m0-8-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
            </motion.div>
          ) : (
            <span className="hidden @2xl:block" />
          )}
        </div>
      </motion.div>
    </motion.section>
  );
}

function AnnouncementSlide({ children, direction, reduce, landed, id, label }: {
  children: ReactNode;
  direction: number;
  reduce: boolean;
  landed: boolean;
  id: string;
  label: string;
}) {
  const present = useIsPresent();
  return (
    <motion.div
      id={id}
      inert={!present}
      aria-hidden={!present || undefined}
      aria-roledescription="slide"
      aria-label={label}
      custom={direction}
      variants={{
        enter: (d: number) => (reduce ? { opacity: 0 } : { y: d > 0 ? "100%" : "-100%", opacity: 0, filter: "blur(4px)" }),
        center: { y: "0%", opacity: 1, filter: "blur(0px)" },
        exit: (d: number) => (reduce ? { opacity: 0 } : { y: d > 0 ? "-100%" : "100%", opacity: 0, filter: "blur(4px)" }),
      }}
      initial="enter"
      animate="center"
      exit="exit"
      transition={{ duration: reduce ? MOTION.fade : MOTION.roll, ease: EASE_OUT, delay: landed || reduce ? 0 : INTRO.messageAt }}
      className="absolute inset-0 flex items-center gap-2.5 @2xl:justify-center"
    >
      {children}
    </motion.div>
  );
}

/* ------------------------------------------------------------------ */
/* Pager: one segment per message; the live one fills as time runs.    */
/* ------------------------------------------------------------------ */

function Pager({
  t,
  messages,
  index,
  progress,
  reduce,
  paused,
  onPick,
}: {
  t: Paint;
  messages: Announcement[];
  index: number;
  progress: MotionValue<number>;
  reduce: boolean;
  paused: boolean;
  onPick: (i: number) => void;
}) {
  const count = messages.length;
  return (
    <div className="hidden items-center gap-0.5 @2xl:flex" role="group" aria-label="Choose announcement">
      {messages.map((m, i) => (
        <button
          key={m.id}
          type="button"
          data-demo={`pager-${i + 1}`}
          onClick={() => onPick(i)}
          aria-label={`Announcement ${i + 1} of ${count}`}
          aria-current={i === index ? "true" : undefined}
          className={t.segment}
        >
          <motion.span
            variants={reduce ? FADE : DRAW}
            initial="hidden"
            animate="shown"
            custom={INTRO.pagerAt + i * INTRO.segmentStagger}
            className={t.segmentTrack}
          >
            {i === index ? (
              <motion.span
                className={`absolute inset-0 origin-left rounded-full transition-colors duration-200 ${paused ? t.fillPaused : t.fillRunning}`}
                style={reduce ? undefined : { scaleX: progress }}
              />
            ) : null}
          </motion.span>
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* One message: badge, text, link.                                      */
/* ------------------------------------------------------------------ */

function Message({ theme, message, accent, reduce, shimmerDelay }: { theme: HeaderAnnouncementTheme; message: Announcement; accent?: string; reduce: boolean; shimmerDelay: number }) {
  const t = THEMES[theme];
  return (
    <>
      {message.badge ? <Badge theme={theme} label={message.badge} accent={accent} reduce={reduce} delay={shimmerDelay} /> : null}
      <p className={t.text}>
        <span className="@4xl:hidden">{message.short ?? message.text}</span>
        <span className="hidden @4xl:inline">{message.text}</span>
      </p>
      {message.link ? (
        <a
          href={message.link.href}
          className={t.link}
        >
          <span className="sr-only @2xl:not-sr-only">{message.link.label}</span>
          <svg viewBox="0 0 16 16" className={t.linkArrow} fill="none" aria-hidden="true">
            <path d="M3 8h9.5m0 0L8.5 4M12.5 8l-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </a>
      ) : null}
    </>
  );
}

/** A mono pill; a single white sweep crosses it once as it arrives. The colour comes from `accent` (the theme’s ink by default). */
function Badge({ theme, label, accent, reduce, delay }: { theme: HeaderAnnouncementTheme; label: string; accent?: string; reduce: boolean; delay: number }) {
  const plain = !accent || /^#(fff|ffffff)$/i.test(accent);
  const ink = plain ? COLOR[theme].badge : accent;
  // Black ink weighs more on white than white does on black, so the plain light badge takes a lighter hand.
  const [fill, line] = theme === "light" && plain ? [6, 13] : [10, 22];
  const style = {
    // On white, a brand colour is deepened with the ink so 10px letters stay readable; its tint and ring keep the hue.
    color: theme === "light" && !plain ? `color-mix(in oklab, ${ink} 52%, ${COLOR.light.badge})` : ink,
    backgroundColor: `color-mix(in srgb, ${ink} ${fill}%, transparent)`,
    boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${ink} ${line}%, transparent)`,
  } satisfies CSSProperties;
  return (
    <span style={style} className="relative inline-flex h-5 shrink-0 items-center overflow-hidden rounded-full px-2 font-mono text-[10px] font-medium uppercase leading-none tracking-[0.08em]">
      {label}
      {reduce ? null : (
        <motion.span
          aria-hidden="true"
          initial={{ x: "-110%" }}
          animate={{ x: "110%" }}
          transition={{ duration: MOTION.shimmer, ease: EASE_IN_OUT, delay }}
          className={THEMES[theme].shimmer}
        />
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Demo: the strip above a site's wordmark row and the release note it  */
/* points to, so dismissing visibly glides the page up. Stage only.     */
/* ------------------------------------------------------------------ */

const PAGE = { at: 0.3, stagger: 0.06 } as const;

const NOTES = [
  { k: "01", title: "Drafts from the timeline", body: "Every message, alert and deploy in the incident channel becomes a dated line in the draft." },
  { k: "02", title: "Owners already filled in", body: "Follow-ups are assigned to whoever acted on them, with a due date your on-call rota agrees with." },
  { k: "03", title: "Nothing ships unread", body: "Drafts stay private until a responder signs them off. Outpost never publishes on its own." },
];

/**
 * `open` is lifted into the demo so the stage below glides with the strip when it is dismissed
 * or brought back; an `open` override sets the starting state.
 */
export default function HeaderAnnouncementDemo({ open: forcedOpen, onDismiss, ...overrides }: Partial<HeaderAnnouncementProps> = {}) {
  const theme = overrides.theme ?? "dark";
  const t = THEMES[theme];
  const reduce = useReducedMotion() ?? false;
  const rise = riseVariants(reduce);
  const [open, setOpen] = useState(forcedOpen ?? true);
  useEffect(() => {
    setOpen(forcedOpen ?? true);
  }, [forcedOpen]);
  const at = (k: number) => PAGE.at + k * PAGE.stagger;
  return (
    <div className={t.page} style={{ backgroundColor: COLOR[theme].page, minHeight: theme === "light" ? "max(560px, 100dvh)" : undefined }}>
      <HeaderAnnouncement
        {...overrides}
        open={open}
        onDismiss={(id) => {
          setOpen(false);
          onDismiss?.(id);
        }}
      />
      <div className={t.pageBar}>
        <motion.div variants={rise} initial="hidden" animate="shown" custom={at(0)} className="mx-auto flex h-16 max-w-[1280px] items-center gap-2 px-4 sm:px-6">
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
            <path d="M12 3 4 7.5v9L12 21l8-4.5v-9Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="m4 7.5 8 4.5 8-4.5M12 12v9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" opacity="0.5" />
          </svg>
          <span className="font-display text-[16px] font-semibold tracking-[-0.035em]">Outpost</span>
          <AnimatePresence>{!open ? <BringBack t={t} onClick={() => setOpen(true)}>Bring the strip back</BringBack> : null}</AnimatePresence>
        </motion.div>
      </div>
      <main className="mx-auto max-w-[1280px] px-4 pb-20 pt-12 sm:px-6 sm:pt-16">
        <motion.p variants={rise} initial="hidden" animate="shown" custom={at(1)} className={t.pageEyebrow}>
          Release notes · 3.0 · 9 Oct 2026
        </motion.p>
        <motion.h1
          variants={rise}
          initial="hidden"
          animate="shown"
          custom={at(2)}
          className="mt-5 max-w-[18ch] text-balance font-display text-[clamp(2rem,1.4rem+2.6vw,3.5rem)] font-semibold leading-[1] tracking-[-0.045em]"
        >
          Incidents now draft their own postmortems.
        </motion.h1>
        <motion.p variants={rise} initial="hidden" animate="shown" custom={at(3)} className={t.pageLead}>
          When an incident closes, Outpost writes the first draft from the channel, the pages and the deploy log, so the review starts from facts instead of a blank document.
        </motion.p>
        <ol className="mt-12 max-w-[880px]">
          {NOTES.map((n, i) => (
            <motion.li
              key={n.k}
              variants={rise}
              initial="hidden"
              animate="shown"
              custom={at(4 + i)}
              className={t.note}
            >
              <p className={t.noteIndex}>{n.k}</p>
              <p className="text-[15px] font-medium leading-[22px] tracking-[-0.015em]">{n.title}</p>
              <p className={t.noteBody}>{n.body}</p>
            </motion.li>
          ))}
        </ol>
      </main>
    </div>
  );
}

function BringBack({ t, onClick, children }: { t: Paint; onClick: () => void; children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6, filter: "blur(6px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)", transition: { delay: 0.25, duration: 0.4, ease: EASE_OUT } }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      className="ml-auto flex"
    >
      <button
        type="button"
        data-demo="bring-back"
        onClick={onClick}
        className={t.bringBack}
      >
        {children}
      </button>
    </motion.div>
  );
}

