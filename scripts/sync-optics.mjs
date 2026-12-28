#!/usr/bin/env node
// Copies the glass engine (lib/optics.tsx) into the components that use it.
// Components are single, self-contained files, so each carries its own copy
// between `/* @optics start */` and `/* @optics end */`. Edit lib/optics.tsx,
// never a copy.
//
//   node scripts/sync-optics.mjs            rewrite every embedded copy
//   node scripts/sync-optics.mjs <slug…>  rewrite only those components
//   node scripts/sync-optics.mjs --check    fail if any copy has drifted
import fs from "node:fs";
import path from "node:path";
import { componentFiles, root } from "./lib/controls-kit.mjs";
import { embedOptics } from "./lib/optics-kit.mjs";

const check = process.argv.includes("--check");
const drafts = path.join(root, "registry/pro/_drafts");
const draftFiles = fs.existsSync(drafts) ? fs.readdirSync(drafts).map((slug) => path.join(drafts, slug, `${slug}.tsx`)).filter((file) => fs.existsSync(file)) : [];
const only = new Set(process.argv.slice(2).filter((argument) => !argument.startsWith("--")));
const drifted = [];
let copies = 0;
for (const file of [...componentFiles(), ...draftFiles]) {
  if (only.size && !only.has(path.basename(file, ".tsx"))) continue;
  const text = fs.readFileSync(file, "utf8");
  const next = embedOptics(text);
  if (next === null) continue;
  copies++;
  if (next === text) continue;
  drifted.push(path.relative(root, file));
  if (!check) fs.writeFileSync(file, next);
}
if (check && drifted.length) {
  console.error(`Glass engine copies out of date:\n  ${drifted.join("\n  ")}\nRun node scripts/sync-optics.mjs`);
  process.exit(1);
}
console.log(check ? `glass engine: ${copies} copies in sync` : `glass engine: ${copies} copies, ${drifted.length} rewritten`);
