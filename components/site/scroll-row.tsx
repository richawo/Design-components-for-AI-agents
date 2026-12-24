"use client";

import { useRef, type ReactNode } from "react";
import { useScrollEdges } from "@/lib/use-scroll-edges";

/** A row of links that scrolls sideways when it has to, fading at whichever end has more. */
export function ScrollRow({ label, children }: { label: string; children: ReactNode }) {
  const row = useRef<HTMLElement>(null);
  useScrollEdges(row);
  return <nav ref={row} aria-label={label} className="site-edges -mx-5 flex gap-2 overflow-x-auto -my-3 px-5 py-4 [scrollbar-width:none] sm:-mx-8 sm:px-8 [&::-webkit-scrollbar]:hidden">{children}</nav>;
}
