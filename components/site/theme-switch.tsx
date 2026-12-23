"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import { flushSync } from "react-dom";
import { setSiteTheme, useSiteTheme } from "@/lib/site-theme";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { useSiteI18n } from "./site-i18n";

/** Day and night. The new light spreads from the button, where the browser can hold both frames. */
export function ThemeSwitch() {
  const { localize } = useSiteI18n();
  const theme = useSiteTheme();
  const reduce = useReducedMotion();
  const next = theme === "dark" ? "light" : "dark";

  // The browser's own bar wears the page's colour. Each navigation writes the light one again.
  useEffect(() => {
    const paper = getComputedStyle(document.documentElement).getPropertyValue("--color-site-bg").trim();
    if (!paper) return;
    const wear = () => document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => { if (meta.content !== paper) meta.content = paper; });
    wear();
    const watch = new MutationObserver(wear);
    watch.observe(document.head, { childList: true });
    return () => watch.disconnect();
  }, [theme]);

  const change = (button: HTMLElement) => {
    if (reduce || !document.startViewTransition) return setSiteTheme(next);
    const { left, top, width, height } = button.getBoundingClientRect();
    const x = left + width / 2, y = top + height / 2;
    const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const root = document.documentElement;
    root.dataset.themeChanging = "";
    const transition = document.startViewTransition(() => flushSync(() => setSiteTheme(next)));
    transition.ready.then(() => root.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] },
      { duration: 620, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
    )).catch(() => {});
    transition.finished.finally(() => { delete root.dataset.themeChanging; });
  };

  return localize(
    <button type="button" aria-label={theme === "dark" ? "Switch to light" : "Switch to dark"} onClick={(event) => change(event.currentTarget)} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-site-lit transition-[color,background-color,scale] duration-150 hover:bg-site-ink/[0.06] hover:text-site-fg active:scale-95 motion-reduce:!scale-100">
      <AnimatePresence initial={false}>
        <motion.svg key={theme} viewBox="0 0 20 20" className="size-[18px] [grid-area:1/1]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
          initial={reduce ? { opacity: 0 } : { opacity: 0, rotate: -60, scale: 0.6 }} animate={{ opacity: 1, rotate: 0, scale: 1 }} exit={reduce ? { opacity: 0 } : { opacity: 0, rotate: 60, scale: 0.6 }} transition={{ type: "spring", stiffness: 380, damping: 28 }}>
          {theme === "dark"
            ? <path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7Z" />
            : <><circle cx="10" cy="10" r="3.4" /><path d="M10 2v1.6M10 16.4V18M2 10h1.6M16.4 10H18M4.3 4.3l1.2 1.2M14.5 14.5l1.2 1.2M4.3 15.7l1.2-1.2M14.5 5.5l1.2-1.2" /></>}
        </motion.svg>
      </AnimatePresence>
    </button>,
  );
}
