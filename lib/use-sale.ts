"use client";

import { useSyncExternalStore } from "react";
import type { Sale } from "@/lib/pricing";

/** Null until the price is known. Nothing guesses it meanwhile: a price that jumps up on arrival looks like a trick. */
let sale: Sale | null = null;
let asked = false;
const listeners = new Set<() => void>();

export function setSale(next: Sale) {
  sale = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!asked) {
    asked = true;
    fetch("/api/sale").then(async (response) => { if (response.ok) setSale(await response.json() as Sale); else asked = false; }).catch(() => { asked = false; });
  }
  return () => { listeners.delete(listener); };
}

export const useSale = () => useSyncExternalStore(subscribe, () => sale, () => null);
