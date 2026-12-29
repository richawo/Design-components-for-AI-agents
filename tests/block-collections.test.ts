import { expect, it } from "vitest";
import { BLOCK_COLLECTIONS, SCREEN_ORDER } from "../lib/block-collections.mjs";
import { allBlocks, getComponent, otherPages } from "../lib/registry";

it("lists only published web entries, each in one place", () => {
  const slugs = BLOCK_COLLECTIONS.flatMap((group) => group.slugs);
  expect(slugs.filter((slug) => getComponent(slug)?.platform !== "web")).toEqual([]);
  expect(slugs.filter((slug, index) => slugs.indexOf(slug) !== index)).toEqual([]);
  expect(new Set(BLOCK_COLLECTIONS.map((group) => group.id)).size).toBe(BLOCK_COLLECTIONS.length);
});

it("shows every block once on the Blocks page", () => {
  const grouped = BLOCK_COLLECTIONS.flatMap((group) => group.slugs), blocks = allBlocks();
  const shown = [...blocks.filter((block) => block.blockType === "screen" || block.blockType === "app"), ...otherPages()].map((block) => block.slug).concat(grouped);
  expect(shown.filter((slug, index) => shown.indexOf(slug) !== index)).toEqual([]);
  expect(blocks.map((block) => block.slug).filter((slug) => !shown.includes(slug))).toEqual([]);
});

it("keeps every screen self-contained", () => {
  for (const block of allBlocks()) if (block.blockType === "screen") expect(block.components, block.slug).toBeUndefined();
});

it("puts the screens first, in the order chosen", () => {
  const slugs = allBlocks().map((block) => block.slug), screens = SCREEN_ORDER.filter((slug) => slugs.includes(slug));
  expect(slugs.slice(0, screens.length)).toEqual(screens);
});
