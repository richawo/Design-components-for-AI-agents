import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { siteCorpus, sourceKeys } from "../scripts/lib/site-i18n.mjs";

// A page downloads only the copy of the files listed for it. A client file left off
// every list stays in English on all 29 translated editions, with nothing to say so.
const OWN_COPY: Record<string, string> = {
  "language-offer.tsx": "carries each language's wording itself",
  "preview-renderer.tsx": "runs inside the preview, whose words belong to the component",
};

describe("site copy scopes", () => {
  it("lists every client component that shows translated words", () => {
    const listed = new Set(Object.values(siteCorpus(process.cwd()).scopes as Record<string, string[]>).flat());
    const files = fs.readdirSync("components/site").filter((file) => file.endsWith(".tsx") && !(file in OWN_COPY))
      .map((file) => ({ file, source: fs.readFileSync(`components/site/${file}`, "utf8") }))
      .filter(({ source }) => /^"use client"/.test(source) && /useSiteI18n\(/.test(source));
    expect(files.length).toBeGreaterThan(10);
    const missing = files.map(({ file, source }) => ({ file, words: [...sourceKeys(source)].filter((key) => !listed.has(key)) })).filter(({ words }) => words.length);
    expect(missing).toEqual([]);
  });
});
