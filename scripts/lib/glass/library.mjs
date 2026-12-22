import fs from "node:fs";
import path from "node:path";
import { inksFor } from "./ink.mjs";
import { groundOf, luminance } from "./tune.mjs";

/** Every component on disk that the Glass style could cover, with its source. */
export function glassLibrary(root) {
  const out = new Map();
  for (const tier of ["free", "pro"]) {
    const dir = path.join(root, "registry", tier);
    if (!fs.existsSync(dir)) continue;
    for (const slug of fs.readdirSync(dir)) {
      const file = path.join(dir, slug, "meta.json"), code = path.join(dir, slug, `${slug}.tsx`);
      if (slug.startsWith("_") || !fs.existsSync(file) || !fs.existsSync(code)) continue;
      const meta = JSON.parse(fs.readFileSync(file, "utf8"));
      if (meta.category === "glass" || meta.originalOnly) continue;
      // A block's own components paint most of it.
      const parts = (meta.components ?? []).flatMap((part) => ["free", "pro"].map((t) => path.join(root, "registry", t, part, `${part}.tsx`)).filter((f) => fs.existsSync(f)));
      out.set(slug, { slug, tier, meta, code: [code, ...parts].map((f) => fs.readFileSync(f, "utf8")).join("\n"), themed: (meta.controls ?? []).some((c) => c.prop === "theme") || (meta.props ?? []).some((p) => p.name === "theme" && /dark/.test(p.type) && /light/.test(p.type)), theme: meta.theme === "light" ? "light" : "dark" });
    }
  }
  return out;
}
export const glassDir = (root) => path.join(root, "registry/pro/_styles/glass");

/** Give an entry the text colours that read on its own panes. */
export async function withInk(root, entry, component, lights, reading) {
  const file = path.join(root, "test-results/glass/inks", component.slug + ".json");
  if (!fs.existsSync(file)) return entry;
  const read = JSON.parse(fs.readFileSync(file, "utf8")), ink = {};
  for (const tone of Object.keys(read)) {
    if (!entry.themed && tone !== entry.tone) continue;
    const vars = tone === "dark" ? entry.dark : entry.lightTone, base = await groundOf(lights[tone === "dark" ? entry.light : entry.pale], tone, vars.density ?? 0.6);
    // Inner steps lift the ground a little; a measured ground replaces the estimate.
    const ground = vars.ground ?? (tone === "dark" ? base + 0.012 : base - 0.04);
    const islands = (reading?.texts ?? []).filter((t) => t.run === tone && (luminance(t.base) < 0.2) !== (tone === "dark")).map((t) => t.color);
    ink[tone] = inksFor({ inks: read[tone], code: component.code, tone, ground, islands, marks: vars.marks });
  }
  return { ...entry, ink };
}
