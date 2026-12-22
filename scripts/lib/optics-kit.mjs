// The glass engine's canonical source and how a component carries it.
import fs from "node:fs";
import path from "node:path";
import { root } from "./controls-kit.mjs";

const BLOCK = /\/\* @optics start \*\/[\s\S]*?\/\* @optics end \*\//;

/** The engine as a component embeds it: same code, nothing exported. */
export function opticsBlock(source = fs.readFileSync(path.join(root, "lib/optics.tsx"), "utf8")) {
  const block = BLOCK.exec(source)?.[0];
  if (!block) throw new Error("lib/optics.tsx has lost its @optics markers");
  return block.replace(/^export (?=(?:type|const|function|class) )/gm, "");
}

/** The file with its engine regenerated, or null when it doesn't use one. */
export function embedOptics(text, block = opticsBlock()) {
  return BLOCK.test(text) ? text.replace(BLOCK, () => block) : null;
}
