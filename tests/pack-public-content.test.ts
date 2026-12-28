import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { packCachedContent } from "../scripts/lib/content-pack-cache.mjs";
import { packPublicContentInParallel } from "../scripts/lib/pack-public-content.mjs";
import { packPublicContent } from "../scripts/lib/public-content-partitions.mjs";
import { unpackContent } from "../scripts/lib/content-pack.mjs";

// Large enough for Brotli and for several partitions, small enough to be quick.
const article = () => randomBytes(200_000).toString("hex");
const content = {
  blog: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`article-${i}.md`, article()])),
  localizedBlog: { fr: { "article-0.md": "Un court article." }, ar: { "article-0.md": "دليل التصميم" } },
  docs: { "guide.md": "Preserve <strong>this</strong>." },
};

describe("packing the public corpus on every core", () => {
  it("writes the very same bytes as packing one part at a time", async () => {
    const packed = await packPublicContentInParallel(content);
    expect(JSON.stringify(packed)).toBe(JSON.stringify(packPublicContent(content)));
    expect(unpackContent(packed as never)).toEqual(content);
    expect(JSON.stringify(packed)).toContain('"brotli-base64"');
    expect(JSON.stringify(packed)).toContain('"gzip-base64"');
  }, 120_000); // Twice over the best compression there is: seconds alone, much longer beside other work.

  it("seals the receipt only once every part is packed, and then reuses it", async () => {
    const first = await packCachedContent(content, { codecIdentity: "a", encode: (value) => packPublicContentInParallel(value as typeof content) });
    expect(unpackContent(first.packed as never)).toEqual(content);
    const again = await packCachedContent(content, { previous: first.packed, receipt: first.receipt, codecIdentity: "a", encode: () => { throw new Error("must not pack again"); } });
    expect(again.reused).toBe(true);
  });
});
