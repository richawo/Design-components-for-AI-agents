import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

// Motion gives any element with a press gesture tabIndex 0 unless it is already focusable or says otherwise.
// On a plain div that is an extra, unnamed tab stop, so each one has to state its own tabIndex.
const root = path.resolve(import.meta.dirname, "..");

/** The source of every opening tag of a motion element that isn't a control, up to its closing bracket. */
export function plainTags(code: string) {
  return [...code.matchAll(/<motion\.(?:div|span|li|section|article|figure|svg|g)\b/g)].map((found) => {
    let end = found.index + found[0].length, depth = 0;
    for (; end < code.length; end++) {
      if (code[end] === "{") depth++;
      else if (code[end] === "}") depth--;
      else if (code[end] === ">" && depth === 0) break;
    }
    return code.slice(found.index, end);
  });
}
const adds = (tag: string) => /\b(?:whileTap|onTap)\b/.test(tag) && !/\btabIndex\b/.test(tag);

it("finds a press gesture that would add a tab stop", () => {
  expect(plainTags("<motion.div style={{ a: 1 > 0 }} whileTap={{ scale: 1 }}>").filter(adds)).toHaveLength(1);
  expect(plainTags("<motion.div tabIndex={-1} whileTap={{ scale: 1 }}>").filter(adds)).toHaveLength(0);
  expect(plainTags("<motion.button whileTap={{ scale: 1 }}>").filter(adds)).toHaveLength(0);
});

it("has no component whose press animation adds an unnamed tab stop", () => {
  const extra: string[] = [];
  for (const tier of ["free", "pro"]) {
    const base = path.join(root, "registry", tier);
    if (!fs.existsSync(base)) continue;
    for (const slug of fs.readdirSync(base)) {
      const file = path.join(base, slug, `${slug}.tsx`);
      if (fs.existsSync(file) && plainTags(fs.readFileSync(file, "utf8")).some(adds)) extra.push(slug);
    }
  }
  expect(extra, "give the element tabIndex={-1}, or make it a button").toEqual([]);
});
