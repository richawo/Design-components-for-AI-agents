import { describe, expect, it } from "vitest";
import { sourceKeys } from "../scripts/lib/site-i18n.mjs";
describe("site translation corpus code boundaries", () => {
  it("keeps pointer-media utility expressions out of display translations", () => {
    const utilities = "pointer-coarse:before:absolute pointer-coarse:before:-inset-x-1 pointer-coarse:before:-inset-y-2";
    expect([...sourceKeys(`const touch = ${JSON.stringify(utilities)};`)]).toEqual([]);
    expect([...sourceKeys('const label = "Use a larger target on touch screens";')]).toContain("Use a larger target on touch screens");
  });
});
