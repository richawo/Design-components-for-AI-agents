import type { ComponentMeta } from "./registry-types";

export const isBlock = (entry: Pick<ComponentMeta, "kind">) =>
  entry.kind === "block";
export const cataloguePath = (entry: Pick<ComponentMeta, "slug" | "kind">) =>
  `${isBlock(entry) ? "/blocks" : "/components"}/${entry.slug}`;

/** Where a block sits on the Blocks page. */
export const blockSection = (entry: Pick<ComponentMeta, "blockType">) => `/blocks#${entry.blockType === "screen" ? "screens" : entry.blockType === "app" ? "apps" : "pages"}`;

export { BLOCK_LABELS } from "./block-types.mjs";
