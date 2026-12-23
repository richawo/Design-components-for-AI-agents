"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

const NONE = { back: false, forward: false };

/**
 * Which way a sideways scroller still has something to show. Also writes `data-back` and
 * `data-forward` on it, which `.site-edges` turns into a fade on that side alone.
 * Right-to-left scrollers count down from zero, hence the absolute value.
 */
export function useScrollEdges(ref: RefObject<HTMLElement | null>, content: unknown = null) {
  const [edges, setEdges] = useState(NONE);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => {
      const at = Math.abs(element.scrollLeft);
      const back = at > 2, forward = at + element.clientWidth < element.scrollWidth - 2;
      element.toggleAttribute("data-back", back);
      element.toggleAttribute("data-forward", forward);
      setEdges((now) => (now.back === back && now.forward === forward ? now : { back, forward }));
    };
    update();
    element.addEventListener("scroll", update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(element);
    for (const child of element.children) resize.observe(child);
    return () => { element.removeEventListener("scroll", update); resize.disconnect(); };
  }, [ref, content]);
  return edges;
}
