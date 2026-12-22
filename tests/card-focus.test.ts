import { expect, it } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import focus from "../content/card-focus.json";
import frames from "../content/style-frames.json";
import { focusedSizes, focusTransform, frameFocus } from "../lib/card-focus";

it("asks for a larger picture when the card zooms in", () => {
  expect(focusedSizes("(min-width: 640px) calc((100vw - 80px) / 2), 100vw", 1.5))
    .toBe("(min-width: 640px) calc((calc((100vw - 80px) / 2)) * 1.50), calc((100vw) * 1.50)");
  expect(focusedSizes("100vw", 1)).toBe("100vw");
});

it("leaves full-bleed pictures alone and keeps restyled ones inside their edges", () => {
  expect(focusTransform({ s: 1, x: 0, y: 0 })).toBeUndefined();
  expect(focusTransform({ s: 1.5, x: 40, y: -10 })).toBe("translate(40%, -10%) scale(1.5)");
  expect(focusTransform({ s: 1.5, x: 40, y: -10 }, true)).toBe("translate(25%, -10%) scale(1.5)");
});

it("holds sane values for every recording", () => {
  for (const [slug, entry] of Object.entries(focus)) {
    expect(entry.s, slug).toBeGreaterThanOrEqual(1);
    expect(entry.s, slug).toBeLessThanOrEqual(1.8);
    expect(Math.abs(entry.x), slug).toBeLessThanOrEqual(90);
    expect(Math.abs(entry.y), slug).toBeLessThanOrEqual(90);
  }
});

it("frames a Glass recording from its own box, without leaving the picture", () => {
  expect(frameFocus([25, 25, 75, 75])).toEqual({ s: 1.72, x: 0, y: 0 });
  // A drawer down the full height stays whole.
  expect(frameFocus([66, 0, 100, 100])).toEqual({ s: 1, x: 0, y: 0 });
  // Something small in a corner is brought in only as far as the edge allows.
  expect(frameFocus([80, 80, 100, 100])).toEqual({ s: 1.8, x: -40, y: -40 });
});

it("knows where the interface sits in every Glass recording", () => {
  const known = frames as Record<string, number[]>, folder = "public/style-previews/glass/v1";
  const recorded = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith(".mp4")).map((name) => name.slice(0, -4)) : [];
  expect(recorded.filter((slug) => !known[slug]), "record these again").toEqual([]);
  for (const [slug, [left, top, right, bottom]] of Object.entries(known)) {
    expect(right - left, slug).toBeGreaterThan(1);
    expect(bottom - top, slug).toBeGreaterThan(1);
    expect(Math.min(left, top), slug).toBeGreaterThanOrEqual(0);
    expect(Math.max(right, bottom), slug).toBeLessThanOrEqual(100);
  }
});
