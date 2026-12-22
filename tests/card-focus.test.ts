import { expect, it } from "vitest";
import focus from "../content/card-focus.json";
import { focusedSizes, focusTransform } from "../lib/card-focus";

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
