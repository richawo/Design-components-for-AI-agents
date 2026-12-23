#!/usr/bin/env node
/**
 * Turn the readings from scripts/classify-glass.mjs into the reviewed Glass map.
 *
 *   node scripts/build-glass-map.mjs [slug ...] [--notes] [--fresh] [--relight]
 *
 * registry/pro/_styles/glass/hand.json holds the decisions made by eye: lights,
 * densities, veils, extra or dropped rules, and exclusions with their reason.
 * They always win over the reading. --fresh ignores earlier fits, ready for a new one. A component
 * keeps the light it was given; --relight deals them all again.
 * The result is map.json beside it.
 */
import fs from "node:fs";
import path from "node:path";
import { glassDir, glassLibrary } from "./lib/glass/library.mjs";
import { deriveGlassEntry } from "./lib/glass/derive.mjs";
import { withInk } from "./lib/glass/library.mjs";
import { applyFit, chooseLights, tuneDensity } from "./lib/glass/tune.mjs";

const root = path.resolve(import.meta.dirname, ".."), dir = glassDir(root);
const readings = path.join(root, "test-results/glass/readings");
const named = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const json = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : d);
const library = glassLibrary(root), hand = json(path.join(dir, "hand.json"), {}), previous = json(path.join(dir, "map.json"), {});
const lights = json(path.join(dir, "lights.json"));
const picks = chooseLights(root, library, hand);
const openLight = new Set(json(path.join(dir, "open-light.json"), []));
const map = {}, notes = [], excluded = [];
for (const [slug, component] of [...library].sort((a, b) => a[0].localeCompare(b[0]))) {
  if (component.meta.platform !== "web") continue;
  const own = hand[slug] ?? {};
  if (own.exclude) { excluded.push(slug); continue; }
  const file = path.join(readings, slug + ".json");
  if (named.length && !named.includes(slug) || !fs.existsSync(file)) { if (previous[slug]) map[slug] = previous[slug]; continue; }
  const reading = json(file), draft = deriveGlassEntry(reading, component, own);
  for (const n of draft.notes) notes.push(slug + ": " + n);
  const rules = draft.rules;
  for (const selector of own.drop ?? []) for (const k of Object.keys(rules)) { rules[k] = rules[k].filter((s) => s !== selector); if (!rules[k].length) delete rules[k]; }
  for (const [k, list] of Object.entries(own.rules ?? {})) {
    for (const s of list) for (const o of Object.keys(rules)) if (own.replace !== false) { rules[o] = rules[o].filter((x) => x !== s); if (!rules[o].length) delete rules[o]; }
    rules[k] = [...new Set([...(rules[k] ?? []), ...list])];
  }
  // A menu, sheet or tip found floating in one tone floats in the other as well.
  for (const [from, to] of [["dark/", "light/"], ["light/", "dark/"]]) for (const s of rules[from + "popover"] ?? []) {
    const base = s.match(/^\.(?:\\.|[^.:>\s\\])+/)?.[0], rest = base ? s.slice(base.length) : "";
    if (!/^\.[^:>\s]*$/.test(rest) || !rest || rules[to + "popover"]?.includes(s)) continue;
    const sharing = Object.keys(rules).filter((k) => k.startsWith(to) && !/popover|pane|chip|smoke|milk|solid|cover|line|stroke|fill/.test(k) && rules[k].some((o) => o.startsWith(base)));
    if (!sharing.length) continue;
    for (const k of sharing) rules[k] = rules[k].filter((o) => o !== s).map((o) => (o.startsWith(base) && !o.includes(`:not(${rest}`) ? `${o}:not(${rest})` : o));
    for (const k of sharing) if (!rules[k].length) delete rules[k];
    rules[to + "popover"] = [...(rules[to + "popover"] ?? []), s];
  }
  // A settled light stays put when neighbours come and go; --relight deals them all again.
  const { light, pale } = previous[slug]?.light && !own.light && !process.argv.includes("--relight") ? previous[slug] : picks[slug];
  const tuned = await tuneDensity({ reading, component, light: lights[light], pale: lights[pale] });
  const fit = process.argv.includes("--fresh") ? {} : json(path.join(root, "test-results/glass/fit", slug + ".json"), {});
  const drafted = {
    light, pale, tone: component.theme, themed: component.themed && !own.fixed, ...(own.fixed ? { fixed: true } : {}),
    dark: tuned.dark, lightTone: tuned.light,
    rules: Object.fromEntries(Object.entries(rules).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, [...v].sort()])),
    ...(own.extra ? { extra: own.extra } : {}), ...(own.system ? { system: true } : {}),
  };
  const fitted = applyFit(drafted, own.capsules === false ? Object.fromEntries(Object.entries(fit).map(([t, f]) => [t, { ...f, captions: undefined }])) : fit);
  const settled = { ...fitted, dark: { ...fitted.dark, ...own.dark }, lightTone: { ...fitted.lightTone, ...own.lightTone } };
  if (openLight.has(slug) && settled.themed) settled.prefer = "light";
  map[slug] = await withInk(root, settled, component, lights, reading);
}
fs.writeFileSync(path.join(dir, "map.json"), "{\n" + Object.entries(map).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",\n") + "\n}\n");
if (process.argv.includes("--notes")) console.log(notes.join("\n"));
console.log(`${Object.keys(map).length} components mapped, ${excluded.length} excluded by hand, ${notes.length} notes.`);
