#!/usr/bin/env node
// Copies the shared screen parts (registry/pro/_kit/screen-kit.tsx) into the screens that use them.
// A screen names its parts, `/* @screen-kit Button Menu */`, and closes with
// `/* @screen-kit end */`. Native apps do the same with app-kit.tsx and `@app-kit`.
// Edit the files in registry/pro/_kit, never a copy.
//
//   node scripts/sync-screen-kit.mjs [slug…]    rewrite every embedded copy, or only these
//   node scripts/sync-screen-kit.mjs --check    fail if any copy has drifted
import fs from "node:fs";
import path from "node:path";
import { componentFiles, root } from "./lib/controls-kit.mjs";
import { embedScreenKit, hasScreenKit } from "./lib/screen-kit.mjs";

if (!hasScreenKit()) { console.log("screen kit: private components are not here, nothing to do"); process.exit(0); }
const check = process.argv.includes("--check");
const drafts = path.join(root, "registry/pro/_drafts");
const draftFiles = fs.existsSync(drafts) ? fs.readdirSync(drafts).map((slug) => path.join(drafts, slug, `${slug}.tsx`)).filter((file) => fs.existsSync(file)) : [];
const only = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const drifted = [];
let copies = 0;
for (const file of [...componentFiles(), ...draftFiles]) {
  if (only.length && !only.includes(path.basename(file, ".tsx"))) continue;
  const text = fs.readFileSync(file, "utf8");
  const next = embedScreenKit(text);
  if (next === null) continue;
  copies++;
  if (next === text) continue;
  drifted.push(path.relative(root, file));
  if (!check) fs.writeFileSync(file, next);
}
if (check && drifted.length) {
  console.error(`Screen kit copies out of date:\n  ${drifted.join("\n  ")}\nRun node scripts/sync-screen-kit.mjs`);
  process.exit(1);
}
console.log(check ? `screen kit: ${copies} copies in sync` : `screen kit: ${copies} copies, ${drifted.length} rewritten`);
