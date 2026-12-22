#!/usr/bin/env node
// Which light editions to record: components that come in light and dark, in the looks their cards open with.
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const entries = JSON.parse(fs.readFileSync(path.join(root, "registry/__generated__/index.json"), "utf8"));
const styled = new Set(JSON.parse(fs.readFileSync(path.join(root, "registry/style-manifest.json"), "utf8")).glass ?? []);
const turns = (entry) => (entry.controls ?? []).some((c) => ["theme", "tone", "surface"].includes(c.prop) && ["light", "dark"].every((v) => (c.options ?? []).some((o) => (o.value ?? o) === v)));
// Its theme is the value its own switch reports, not a look: the footer is always dark.
const alwaysDark = new Set(["footer-columns-status"]);
// Its scene is a night picture, which a pale pane turns to murk.
const nightScene = new Set(["glass:hero-dictation-scene"]);
for (const entry of entries) {
  if (alwaysDark.has(entry.slug)) continue;
  if (!turns(entry) || !(entry.demo || fs.existsSync(path.join(root, "public/previews", `${entry.slug}.mp4`)))) continue;
  const glass = entry.visualStyles?.includes("glass") || styled.has(entry.slug);
  if (glass && !nightScene.has(`glass:${entry.slug}`) && entry.glassTheme !== "light" && entry.theme !== "light") console.log(`glass:${entry.slug}`);
  if (entry.theme !== "light" && (entry.tier === "free" || !glass)) console.log(`original:${entry.slug}`);
}
