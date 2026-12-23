"use client";

import { AnimatePresence, motion } from "motion/react";
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { useSiteTheme } from "@/lib/site-theme";
import { useScrollEdges } from "@/lib/use-scroll-edges";
import { SiteLink as Link } from "./site-link";
import { SiteI18n, useSiteI18n } from "./site-i18n";

type Piece = { slug: string; name: string; hint: string; day: string; night: string; Live: ComponentType<{ className?: string; tone?: "light" | "dark" }> };

/**
 * The first thing on the site is the product: free components, live, filling
 * the hero with their own light. Each loads on its own, after the page. Until
 * then (and without WebGL or script) a still of the same light holds its place.
 */
const ENGLISH = {};

/** A closed menu is one plain button, so it opens once it has arrived, unless the visitor got there first. */
function opensItself(Menu: ComponentType<{ className?: string; tone?: "light" | "dark"; open?: boolean; onOpenChange?: (open: boolean) => void }>) {
  return function OpeningMenu(props: { className?: string; tone?: "light" | "dark" }) {
    const [open, setOpen] = useState(false);
    const touched = useRef(false);
    useEffect(() => {
      const timer = setTimeout(() => { if (!touched.current) setOpen(true); }, 900);
      return () => clearTimeout(timer);
    }, []);
    return <Menu {...props} open={open} onOpenChange={(next) => { touched.current = true; setOpen(next); }} />;
  };
}
const PIECES: Piece[] = [
  { slug: "glass-control-panel", name: "Control panel", hint: "It's live. Pull the warmth down and watch the light turn cool.", day: "radial-gradient(70% 60% at 12% 60%, #ffc9a6, transparent 70%), radial-gradient(60% 60% at 88% 6%, #ffe3cf, transparent 70%), #fff1e8", night: "radial-gradient(70% 60% at 12% 60%, #a4501d, transparent 70%), radial-gradient(60% 60% at 88% 6%, #7a3410, transparent 70%), #140804", Live: lazy(() => import("@/registry/free/glass-control-panel/glass-control-panel").then((m) => ({ default: m.GlassControlPanel }))) },
  { slug: "glass-now-playing", name: "Now playing", hint: "It's live. Slide along the song, then skip a track.", day: "radial-gradient(70% 60% at 12% 60%, #f8b9b4, transparent 70%), radial-gradient(60% 60% at 88% 6%, #ffd9cf, transparent 70%), #fdf0ee", night: "radial-gradient(70% 60% at 12% 60%, #c25c54, transparent 70%), radial-gradient(60% 60% at 88% 6%, #9c4a4c, transparent 70%), #141629", Live: lazy(() => import("@/registry/free/glass-now-playing/glass-now-playing").then((m) => ({ default: m.GlassNowPlaying }))) },
  { slug: "glass-action-menu", name: "Action menu", hint: "It's live. Close the menu and it melts back together.", day: "radial-gradient(70% 60% at 12% 60%, #ffb39c, transparent 70%), radial-gradient(60% 60% at 88% 6%, #ffd8c9, transparent 70%), #fff0ea", night: "radial-gradient(70% 60% at 12% 60%, #b13a18, transparent 70%), radial-gradient(60% 60% at 88% 6%, #8a2c12, transparent 70%), #1a0706", Live: lazy(() => import("@/registry/free/glass-action-menu/glass-action-menu").then((m) => ({ default: opensItself(m.GlassActionMenu) }))) },
  { slug: "glass-tab-bar", name: "Tab bar", hint: "It's live. Drag the lens, or open search.", day: "radial-gradient(70% 60% at 12% 60%, #a9d4fb, transparent 70%), radial-gradient(60% 60% at 88% 6%, #d3ecff, transparent 70%), #eef7ff", night: "radial-gradient(70% 60% at 12% 60%, #1f6d98, transparent 70%), radial-gradient(60% 60% at 88% 6%, #174f73, transparent 70%), #04101c", Live: lazy(() => import("@/registry/free/glass-tab-bar/glass-tab-bar").then((m) => ({ default: m.GlassTabBar }))) },
];

export function HeroStage({ children }: { children: React.ReactNode }) {
  const { localize } = useSiteI18n();
  const reduce = useReducedMotion();
  const theme = useSiteTheme();
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);
  const piece = PIECES[index];
  const choices = useRef<HTMLDivElement>(null);
  useScrollEdges(choices);

  // The words come first: start the light once the browser has a spare moment.
  useEffect(() => {
    const idle = window.requestIdleCallback?.(() => setReady(true), { timeout: 900 });
    const timer = idle === undefined ? window.setTimeout(() => setReady(true), 200) : undefined;
    return () => { if (idle !== undefined) window.cancelIdleCallback(idle); clearTimeout(timer); };
  }, []);

  return localize(
    <section aria-labelledby="home-title" className="site-hero relative -mt-16 overflow-hidden">
      <div className="site-hero-light absolute inset-0" style={{ "--day": piece.day, "--night": piece.night } as React.CSSProperties}>
        <AnimatePresence initial={false}>
          {ready && (
            <motion.div key={piece.slug} lang="en" dir="ltr" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0.15 : 0.7, ease: [0.22, 1, 0.36, 1] }}>
              {/* The demo keeps its English sample copy whole: a few translated labels among English ones read as a mistake. */}
              <SiteI18n locale="en" dictionary={ENGLISH}><Suspense fallback={null}><piece.Live tone={theme} className="site-hero-piece size-full" /></Suspense></SiteI18n>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="site-hero-shade pointer-events-none absolute inset-0" />
      </div>
      <div className="site-hero-copy pointer-events-none relative mx-auto flex max-w-[86rem] flex-col px-5 sm:px-8">
        <div className="pointer-events-auto max-w-[37rem] lg:max-w-[min(37rem,42vw)]">{children}</div>
      </div>
      <div className="site-hero-foot pointer-events-none absolute inset-x-0 bottom-0">
        <div className="mx-auto flex max-w-[86rem] flex-col items-center gap-4 px-5 pb-7 sm:px-8 lg:flex-row lg:justify-between lg:pb-10">
          <p className="pointer-events-auto text-center text-[14px] text-site-lit lg:order-1 lg:text-left" aria-live="polite">
            <span>{piece.hint}</span>{" "}
            <Link href={`/components/${piece.slug}`} className="whitespace-nowrap font-medium text-site-fg underline decoration-site-ink/35 underline-offset-4 transition-colors hover:decoration-site-ink">Get the code</Link>
          </p>
          <div className="site-glass pointer-events-auto max-w-full rounded-full p-1 lg:order-2"><div ref={choices} role="group" aria-label="Choose a live component" className="site-edges flex gap-0.5 overflow-x-auto rounded-full [scrollbar-width:none]">
            {PIECES.map((item, i) => (
              <button key={item.slug} type="button" aria-pressed={i === index} onClick={(event) => { setIndex(i); event.currentTarget.scrollIntoView({ block: "nearest", inline: "center", behavior: reduce ? "instant" : "smooth" }); }} className={`relative isolate h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-full px-4 text-[14px] font-medium tracking-[-0.01em] transition-colors duration-200 ${i === index ? "text-site-on-accent" : "text-site-lit hover:text-site-fg"}`}>
                {i === index && <motion.span layoutId={reduce ? undefined : "hero-piece"} className="absolute inset-0 -z-10 rounded-full bg-site-accent" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
                {item.name}
              </button>
            ))}
          </div></div>
        </div>
      </div>
    </section>,
  );
}
