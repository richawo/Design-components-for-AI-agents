"use client";

import { useSyncExternalStore } from "react";
import type { Sale } from "@/lib/pricing";

/** Null until the price is known. Nothing guesses it meanwhile: a price that jumps up on arrival looks like a trick. */
let sale: Sale | null = null;
let asked = false;
let failed = false;
const listeners = new Set<() => void>();

export function setSale(next: Sale) {
  sale = next;
  failed = false;
  listeners.forEach((listener) => listener());
}

/** Asked and not answered. A later mount asks again. */
function unanswered() {
  asked = false;
  failed = true;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!asked) {
    asked = true;
    fetch("/api/sale").then(async (response) => { if (response.ok) setSale(await response.json() as Sale); else unanswered(); }).catch(unanswered);
  }
  return () => { listeners.delete(listener); };
}

export const useSale = () => useSyncExternalStore(subscribe, () => sale, () => null);

/** True once the price could not be fetched, so nothing keeps an empty place for it. */
export const useSaleMissing = () => useSyncExternalStore(subscribe, () => failed && !sale, () => false);
