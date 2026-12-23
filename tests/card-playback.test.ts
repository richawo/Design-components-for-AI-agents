import { beforeEach, expect, it, vi } from "vitest";

type Entry = { target: Element; isIntersecting: boolean; intersectionRatio: number };
const watchers: { heard: (list: Entry[]) => void; near: boolean }[] = [];
const see = (card: Element, near: boolean) => watchers.filter((w) => w.near).forEach((w) => w.heard([{ target: card, isIntersecting: near, intersectionRatio: near ? 1 : 0 }]));

beforeEach(() => {
  vi.resetModules(); vi.useFakeTimers(); watchers.length = 0;
  const quiet = { matches: false, addEventListener() {} };
  vi.stubGlobal("window", { matchMedia: () => quiet, addEventListener() {}, setTimeout, clearTimeout, innerHeight: 900 });
  vi.stubGlobal("document", { visibilityState: "visible", addEventListener() {} });
  vi.stubGlobal("navigator", {});
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => setTimeout(run, 16));
  vi.stubGlobal("IntersectionObserver", class { constructor(heard: (list: Entry[]) => void, options: { rootMargin?: string }) { watchers.push({ heard, near: Boolean(options.rootMargin) }); } observe() {} unobserve() {} });
});

it("releases a recording that was still loaded when its card registered again off screen", async () => {
  const { registerCard } = await import("../components/site/card-playback");
  const card = { getBoundingClientRect: () => ({ top: -2000, height: 300 }) } as unknown as Element, loaded: boolean[] = [];
  const client = { setLoaded: (on: boolean) => loaded.push(on), setPlaying() {} };
  const first = registerCard(card, client);
  see(card, true);
  expect(loaded).toEqual([true]);
  // The gallery redraws within the two seconds a card keeps its source.
  see(card, false); first.release();
  registerCard(card, client, false, true);
  see(card, false);
  vi.advanceTimersByTime(2100);
  expect(loaded).toEqual([true, false]);
});
