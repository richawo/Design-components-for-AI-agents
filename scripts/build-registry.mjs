#!/usr/bin/env node
// Builds everything the site and the agents read from registry/:
//
//   registry/__generated__/index.json        every component's metadata
//   registry/__generated__/previews.tsx      lazy loaders for live previews
//   registry/__generated__/sources/*.json    code + prompts (server-side reads only)
//   registry/__generated__/r-pro/*.json      Pro shadcn items, served behind a licence
//   registry/__generated__/server-data.ts    static loaders for the above, plus docs,
//                                            blog and thumbnails, so the server never
//                                            reads the disk at request time (Workers)
//   registry/pro-manifest.json               public metadata for Pro components
//   public/r/*.json                          free shadcn registry items
//
// Pro source is optional. Without registry/pro (a fresh open-source clone) the
// site still builds: Pro components come from pro-manifest.json and render as
// locked cards.
//
//   node scripts/build-registry.mjs                 validate everything, write outputs
//   node scripts/build-registry.mjs --strict        fail on any problem (CI, prebuild)
//   node scripts/build-registry.mjs --only=a,b --dry-run
//                                                   validate just those slugs, write nothing
//
// Safe to run from many agents at once: a full run holds a lock
// (registry/__generated__/.build.lock) and replaces each output atomically, so
// concurrent runs serialise and the last one sees every component on disk.
// --dry-run never takes the lock because it never writes.

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { validateComposition, installedBlockSource, compositionRegistryDependencies } from "./lib/block-composition.mjs";
import { loadBlogSource, bundleBlog } from "./lib/blog-source.mjs";
import { auditBlog } from "./lib/blog-audit.mjs";
import { buildBlogImages } from "./lib/blog-images.mjs";
import { buildCardImages } from "./lib/card-images.mjs";
import { buildSiteI18n } from "./lib/site-i18n.mjs";
import { conveyorVideoManifest } from "./lib/conveyor-videos.mjs";
import { showcaseCollections } from "../lib/showcase-collections.mjs";
import { validateControls, validateDemo } from "../lib/demo/schema.mjs";
import { packContent } from "./lib/content-pack.mjs";
import { packCachedContent } from "./lib/content-pack-cache.mjs";
import { makeStyledSource } from "./lib/glass/compile.mjs";
import { packStyleSource, sharedStyleText } from "./lib/style-delta.mjs";
import { loadStylePack, styleSourceIdentity, styleSourcePin } from "./lib/style-source.mjs";
import { writePublicContentRuntime } from "./lib/public-content-runtime.mjs";
import { servePublicContent, writeArticleText } from "./lib/served-content.mjs";
import { packPublicContentInParallel } from "./lib/pack-public-content.mjs";
import { verifyPublicationRequest } from "./lib/publication-request.mjs";
import { daylightManifest, stylePreviewManifest } from "./lib/style-previews.mjs";
import { renameRetired } from "./lib/retired-names.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const registryDir = path.join(root, "registry");
const outDir = path.join(registryDir, "__generated__");
const publicR = path.join(root, "public", "r");
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://design.yaps.ai").replace(/\/$/, "");

// Gallery order; keep in sync with CATEGORIES in lib/registry-types.ts.
const CATEGORIES = [
  "glass", "hero", "gaming", "ai", "agents",
  "backgrounds", "features", "diagrams", "pricing", "social-proof", "cta", "headers", "footers", "content", "media", "portfolio", "commerce", "auth",
  "text", "three-d", "pixel", "effects",
  "buttons", "inputs", "selects", "date-time", "forms",
  "overlays", "feedback", "progress", "cards", "primitives",
  "navigation", "onboarding", "app", "devtools", "billing", "collaboration", "editors", "data", "charts",
  "health", "travel", "property", "learning", "food", "logistics",
  "mobile",
];
const REQUIRED_PROMPT_KEYS = [
  "component", "intent", "platform", "stack", "layout", "typography", "color",
  "motion", "responsive", "accessibility", "content", "avoid",
];

const STRICT = process.argv.includes("--strict");
const DRY_RUN = process.argv.includes("--dry-run");
const ONLY = new Set(
  (process.argv.find((a) => a.startsWith("--only="))?.slice(7) ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean),
);
const errors = [];
const broken = new Set();
const fail = (slug, msg) => {
  errors.push(`${slug}: ${msg}`);
  broken.add(slug);
};

function readComponents(tier) {
  const dir = path.join(registryDir, tier);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith(".") && !d.name.startsWith("_"))
    .filter((d) => !ONLY.size || ONLY.has(d.name))
    .map((d) => {
      const slug = d.name;
      const base = path.join(dir, slug);
      const metaPath = path.join(base, "meta.json");
      if (!fs.existsSync(metaPath)) {
        fail(slug, "missing meta.json");
        return null;
      }
      let meta;
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
      } catch (e) {
        fail(slug, `meta.json is not valid JSON (${e.message})`);
        return null;
      }
      // Only the four contract files may live in a component folder. Anything
      // else is a scratch file, and in the public tree it could leak Pro code.
      const allowed = new Set([`${slug}.tsx`, "meta.json", "prompt.md", "prompt.json"]);
      for (const f of fs.readdirSync(base)) if (!allowed.has(f)) fail(slug, `unexpected file "${f}" (only ${[...allowed].join(", ")})`);
      const codePath = path.join(base, `${slug}.tsx`);
      const promptPath = path.join(base, "prompt.md");
      const jsonPath = path.join(base, "prompt.json");
      for (const p of [codePath, promptPath, jsonPath]) {
        if (!fs.existsSync(p)) fail(slug, `missing ${path.basename(p)}`);
      }
      validateMeta(slug, tier, meta);
      let promptJson = "";
      if (fs.existsSync(jsonPath)) {
        promptJson = fs.readFileSync(jsonPath, "utf8");
        try {
          const parsed = JSON.parse(promptJson);
          for (const k of REQUIRED_PROMPT_KEYS) if (!(k in parsed)) fail(slug, `prompt.json missing "${k}"`);
        } catch (e) {
          fail(slug, `prompt.json is not valid JSON (${e.message})`);
        }
      }
      validateCompleteness(slug, meta, fs.existsSync(promptPath) ? fs.readFileSync(promptPath, "utf8") : "", promptJson, fs.existsSync(codePath) ? fs.readFileSync(codePath, "utf8") : "");
      return {
        meta,
        tier,
        importPath: `../${tier}/${slug}/${slug}`,
        code: fs.existsSync(codePath) ? fs.readFileSync(codePath, "utf8") : "",
        prompt: fs.existsSync(promptPath) ? fs.readFileSync(promptPath, "utf8") : "",
        promptJson,
      };
    })
    .filter(Boolean);
}

function validateMeta(slug, tier, m) {
  if (m.slug !== slug) fail(slug, `meta.slug "${m.slug}" does not match folder`);
  if (m.tier !== tier) fail(slug, `meta.tier "${m.tier}" but folder is ${tier}/`);
  if (!["web", "mobile"].includes(m.platform)) fail(slug, `bad platform "${m.platform}"`);
  if (!CATEGORIES.includes(m.category)) fail(slug, `unknown category "${m.category}"`);
  if (m.platform === "mobile" && m.category !== "mobile") fail(slug, "mobile components use category \"mobile\"");
  if (typeof m.name !== "string" || m.name.length < 3) fail(slug, "name missing");
  if (typeof m.description !== "string" || m.description.length < 80 || m.description.length > 170)
    fail(slug, `description must be 80–170 chars (is ${m.description?.length ?? 0})`);
  if (!Array.isArray(m.tags) || m.tags.length < 3) fail(slug, "needs at least 3 tags");
  if (!Array.isArray(m.dependencies)) fail(slug, "dependencies must be an array");
  if (!["light", "dark"].includes(m.theme)) fail(slug, "theme must be light or dark");
  if (m.tablet !== undefined && (m.tablet !== true || m.platform !== "mobile")) fail(slug, "tablet is true, and only for native components");
  if (typeof m.previewHeight !== "number") fail(slug, "previewHeight must be a number");
  if (typeof m.usage !== "string" || !m.usage.trim()) fail(slug, "usage missing");
  if (!Array.isArray(m.props)) fail(slug, "props must be an array");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(m.added ?? "")) fail(slug, "added must be YYYY-MM-DD");
  // Demo script and controls (docs/COMPONENT_SPEC.md "Demo script", "Controls").
  for (const e of validateDemo(m.demo)) fail(slug, e);
  for (const e of validateControls(m.controls, Array.isArray(m.props) ? m.props.map((p) => p.name) : [])) fail(slug, e);
}

/** Published components must ship real briefs, not placeholders. */
function validateCompleteness(slug, m, prompt, promptJson, code) {
  if (m.status === "draft") return;
  // The usage example must import a name the file actually exports.
  const named = /import\s*\{([^}]+)\}\s*from/.exec(m.usage ?? "");
  if (named) {
    for (const name of named[1].split(",").map((x) => x.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0]).filter(Boolean)) {
      if (!new RegExp(`export\\s+(function|const|class|type)\\s+${name}\\b`).test(code)) fail(slug, `usage imports { ${name} } but the file doesn't export it`);
    }
  } else if (/import\s+\w+\s+from/.test(m.usage ?? "")) {
    fail(slug, "usage should use the named export; the default export is the demo");
  }
  // Controls are merged over the demo's own props, so the demo must accept them.
  if (Array.isArray(m.controls) && m.controls.length && code) {
    const name = /export\s+default\s+function\s+(\w+)/.exec(code)?.[1] ?? /export\s+default\s+(\w+)\s*;/.exec(code)?.[1];
    const params = name ? new RegExp(`function\\s+${name}\\s*\\(([^)]*)\\)`).exec(code)?.[1] : undefined;
    if (!name) fail(slug, "controls need a named default export (export default function XDemo(overrides: Partial<XProps> = {}))");
    else if (params !== undefined && !params.trim()) fail(slug, `controls are set but ${name}() takes no props; accept overrides: Partial<Props> and spread them on the featured instance`);
  }
  if (m.demo && Array.isArray(m.demo.steps) && code) {
    const names = [...new Set(m.demo.steps.filter((st) => !String(st).startsWith("type:")).map((st) => /@([a-z][a-z0-9-]*)/.exec(String(st))?.[1]).filter(Boolean))];
    // A block's walkthrough can target elements in a declared child component.
    const nestedDemoCode = m.kind === "block" && Array.isArray(m.components) ? m.components.flatMap(id => ["free", "pro"].flatMap(tier => {
      const file = path.join(registryDir, tier, id, `${id}.tsx`);
      return fs.existsSync(file) ? [fs.readFileSync(file, "utf8")] : [];
    })).join("\n") : "";
    const dynamic = /data-demo=\{|demoTarget\(/.test(code + nestedDemoCode);
    for (const n of names) if (!code.includes(`data-demo="${n}"`) && !dynamic) fail(slug, `demo targets @${n} but no element has data-demo="${n}"`);
  }
  if ((prompt ?? "").trim().length < 600) fail(slug, "prompt.md is too short to rebuild the component (min 600 chars)");
  if ((promptJson ?? "").trim().length < 600) fail(slug, "prompt.json is too thin (min 600 chars)");
  if ((m.usage ?? "").trim().length < 40) fail(slug, "usage example is a placeholder");
  if (!Array.isArray(m.props) || m.props.length === 0) fail(slug, "document at least one prop");
  // Catch placeholder metadata: runs of one character, or throwaway tags.
  if (/(.)\1{7,}/.test(m.description ?? "") || (m.description ?? "").split(/\s+/).length < 8) fail(slug, "description looks like a placeholder");
  if ((m.tags ?? []).length < 3 || (m.tags ?? []).some((t) => t.length < 2)) fail(slug, "tags look like placeholders (need 3+, each 2+ chars)");
}

function registryItem(c) {
  const m = c.meta;
  const target = m.platform === "mobile" ? `components/design-for-ai/native/${m.slug}.tsx` : `components/design-for-ai/${m.slug}.tsx`;
  return {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    name: m.slug,
    type: "registry:block",
    title: m.name,
    description: m.description,
    author: "Design for AI <hello@yaps.ai>",
    dependencies: m.dependencies,
    registryDependencies: m.platform === "web" ? [`${SITE_URL}/r/theme.json`, ...compositionRegistryDependencies(m, compositionCatalogue, SITE_URL)] : [],
    files: [{ path: `registry/${c.tier}/${m.slug}/${m.slug}.tsx`, content: installedBlockSource(m, c.code), type: "registry:component", target }],
    categories: [m.category, ...m.tags].slice(0, 8),
    docs: `Reference: ${SITE_URL}/${m.kind === "block" ? "blocks" : "components"}/${m.slug}.md`,
  };
}

const THEME_ITEM = {
  $schema: "https://ui.shadcn.com/schema/registry-item.json",
  name: "theme",
  type: "registry:theme",
  title: "Design for AI theme",
  description: "Font roles used by every Design for AI component: display, serif, sans and mono. Swap the families for your brand's.",
  dependencies: ["@fontsource/instrument-serif", "@fontsource-variable/geist", "@fontsource-variable/geist-mono"],
  cssVars: {
    theme: {
      "font-display": '"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif',
      "font-serif": '"Instrument Serif", ui-serif, Georgia, serif',
      "font-sans": '"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif',
      "font-mono": '"Geist Mono Variable", "Geist Mono", ui-monospace, SFMono-Regular, monospace',
    },
  },
  files: [],
};

/** Replace a file in one step, so a dev server compiling mid-run never reads half of it. */
function writeAtomic(p, text) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  if (fs.existsSync(p) && fs.readFileSync(p, "utf8") === text) return;
  const tmp = `${p}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, p);
}

function writeJson(p, data) {
  writeAtomic(p, JSON.stringify(data, null, 2) + "\n");
}

/**
 * One full build at a time. A lock directory (mkdir is atomic) holds the
 * owner's pid; a lock older than two minutes or whose owner is gone is stale.
 */
function acquireLock() {
  const lock = path.join(outDir, ".build.lock");
  fs.mkdirSync(outDir, { recursive: true });
  const deadline = Date.now() + 600_000;
  const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  for (;;) {
    try {
      fs.mkdirSync(lock);
      fs.writeFileSync(path.join(lock, "pid"), String(process.pid));
      const release = () => fs.rmSync(lock, { recursive: true, force: true });
      process.on("exit", release);
      for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => process.exit(130));
      return;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      let stale = false;
      try {
        const age = Date.now() - fs.statSync(lock).mtimeMs;
        const pid = Number(fs.readFileSync(path.join(lock, "pid"), "utf8"));
        let alive = true;
        try {
          process.kill(pid, 0);
        } catch {
          alive = false;
        }
        // A slow build on a busy machine still owns its lock: only a dead owner, or fifteen minutes, gives it up.
        stale = pid > 0 ? !alive || age > 900_000 : age > 120_000;
      } catch {
        stale = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? 0) > 5_000;
      }
      if (stale) fs.rmSync(lock, { recursive: true, force: true });
      else if (Date.now() > deadline) throw new Error(`registry build lock ${lock} held for 10 minutes; remove it if no build is running`);
      else sleep(100);
    }
  }
}

// In dev, a half-finished component is skipped so it can't break the others.
// With --strict (prebuild, CI) any problem fails the build.
// Drafts ("status": "draft") are hidden unless SHOW_DRAFTS=1, so a component
// can live in the repo while it's being brought up to the bar.
const SHOW_DRAFTS = process.env.SHOW_DRAFTS === "1";
const visible = (c) => !broken.has(c.meta.slug) && (SHOW_DRAFTS || c.meta.status !== "draft");
if (ONLY.size && !DRY_RUN) {
  console.error("--only validates a subset, so it can't write outputs that list every component. Add --dry-run.");
  process.exit(1);
}
// Read inside the lock, so a run that writes last has also read last.
if (!DRY_RUN) acquireLock();
const free = readComponents("free").filter(visible);
const pro = readComponents("pro").filter(visible);
const proManifestPath = path.join(registryDir, "pro-manifest.json");
const hasProSource = pro.length > 0;

// Slugs must be unique across tiers.
const seen = new Set();
for (const c of [...free, ...pro]) {
  if (seen.has(c.meta.slug)) fail(c.meta.slug, "slug used in both free/ and pro/");
  seen.add(c.meta.slug);
}

// --only: the slug must also be unique against the tier we didn't read.
if (ONLY.size) {
  for (const slug of ONLY) {
    const where = ["free", "pro"].filter((t) => fs.existsSync(path.join(registryDir, t, slug, "meta.json")));
    if (!where.length) fail(slug, "no such component in registry/free or registry/pro");
    if (where.length > 1) fail(slug, "slug used in both free/ and pro/");
  }
}

// Resolve against the complete metadata catalogue, including dependencies outside --only.
const compositionCatalogue = ["free", "pro"].flatMap(tier => {
  const dir = path.join(registryDir, tier);
  return fs.existsSync(dir) ? fs.readdirSync(dir).flatMap(slug => {
    const file = path.join(dir, slug, "meta.json");
    if (slug.startsWith("_") || !fs.existsSync(file)) return [];
    try { return [JSON.parse(fs.readFileSync(file, "utf8"))]; } catch { return []; }
  }) : [];
});
if (!pro.length && fs.existsSync(proManifestPath)) compositionCatalogue.push(...JSON.parse(fs.readFileSync(proManifestPath, "utf8")));
for (const c of [...free, ...pro]) for (const message of validateComposition(c.meta, c.code, compositionCatalogue)) fail(c.meta.slug, message);

if (errors.length) {
  console.error(`\nRegistry has ${errors.length} problem(s)${STRICT || DRY_RUN ? "" : " (skipped those components)"}:\n  - ${errors.join("\n  - ")}\n`);
  if (STRICT || DRY_RUN) process.exit(1);
}
if (DRY_RUN) {
  console.log(`registry: ${[...free, ...pro].length} component(s) valid${ONLY.size ? ` (${[...ONLY].join(", ")})` : ""}, nothing written (--dry-run)`);
  process.exit(0);
}

// Pro metadata: from source when we have it, otherwise from the committed manifest.
let proMetas;
if (hasProSource) {
  proMetas = pro.map((c) => c.meta).sort((a, b) => a.slug.localeCompare(b.slug));
  // The committed manifest only ever lists published Pro components.
  writeJson(proManifestPath, proMetas.filter((m) => m.status !== "draft"));
} else {
  proMetas = fs.existsSync(proManifestPath) ? JSON.parse(fs.readFileSync(proManifestPath, "utf8")) : [];
}

// The gallery opens with the flagships, mixing free and Pro, then everything
// else alphabetically. Slugs missing from a build are simply skipped.
const FEATURED = [
  "glass-daylight-dial", "glass-command-bar", "checkout-fold", "glass-voice-session", "calendar-week-canvas", "glass-pay-sheet", "ai-chat-canvas", "glass-control-panel",
  "work-index-hover", "feature-sticky-scroll", "chart-cohort-retention", "media-device-switcher",
  "mobile-tab-bar", "effect-gravity-grid", "three-keycaps", "hero-kinetic-type",
  "bento-grid", "hero-marquee-screens", "mobile-now-playing", "mobile-paywall",
  "ai-side-panel", "toast-stack", "chart-waffle",
  "chart-candlestick", "three-globe-arcs", "chart-portfolio", "three-particle-sphere",
  "pixel-agent-status", "three-wave-field", "chart-allocation", "hero-terminal-agent",
  "pixel-matrix-display", "pricing-receipt", "cta-horizon", "command-palette",
  "chat-thread", "mobile-wallet-stack", "streaming-text",
  "navbar-floating", "mobile-chat", "cart-drawer",
];
const rank = (slug) => {
  const i = FEATURED.indexOf(slug);
  return i === -1 ? FEATURED.length : i;
};
const entries = [
  ...free.map((c) => ({ ...c.meta, hasSource: true })),
  ...proMetas.map((m) => ({ ...m, hasSource: hasProSource })),
].sort((a, b) => rank(a.slug) - rank(b.slug) || a.name.localeCompare(b.name));

// Style deltas and runtime source must share the exact installed representation.
// Blocks rewrite their local imports for installation before either is packed.
const componentSources = new Map([...free, ...pro].map(c => [c.meta.slug, {
  slug: c.meta.slug,
  code: installedBlockSource(c.meta, c.code),
  prompt: c.prompt,
  promptJson: c.promptJson,
}]));

// Licensed visual styles are generated only into server-side content packs.
// Public metadata advertises availability; no material CSS reaches public/r.
const styleManifestPath = path.join(registryDir, "style-manifest.json");
const styled = new Map();
const styleMaterial = loadStylePack(root);
const sharedMaterial = sharedStyleText(styleMaterial);
const styleSourceAvailable = Boolean(styleMaterial);
if (styleSourceAvailable) {
  const material = styleMaterial;
  const publishedSlugs = new Set(entries.map(entry => entry.slug));
  for (const c of [...free, ...pro]) {
    if (!publishedSlugs.has(c.meta.slug)) continue;
    const source = componentSources.get(c.meta.slug);
    // Optical glass is already glass. Others opt out in their own metadata, or
    // are left out of the reviewed map because glass has nothing to do there.
    const variant = c.meta.category === "glass" || c.meta.originalOnly ? null : makeStyledSource(c.meta, source, material);
    if (variant) styled.set(c.meta.slug, packStyleSource(source, variant, sharedMaterial));
  }
  writeJson(styleManifestPath, { glass: [...styled.keys()].sort(), light: [...styled.keys()].filter(slug => material.map[slug].prefer === "light").sort() });
}
const publishedStyles = styleSourceAvailable
  ? { glass: [...styled.keys()], light: [...styled.keys()].filter(slug => styleMaterial.map[slug].prefer === "light") }
  : fs.existsSync(styleManifestPath) ? { glass: [], light: [], ...JSON.parse(fs.readFileSync(styleManifestPath, "utf8")) } : { glass: [], light: [] };
for (const entry of entries) {
  entry.visualStyles = publishedStyles.glass.includes(entry.slug) ? ["original", "glass"] : ["original"];
  if (publishedStyles.light.includes(entry.slug)) entry.glassTheme = "light";
}
const stylePacksDir = path.join(outDir, "style-packs");
fs.mkdirSync(stylePacksDir, { recursive: true });
prune(stylePacksDir, new Set([...styled.keys()].map(slug => `${slug}.json`)));
for (const [slug, variant] of styled) writeJson(path.join(stylePacksDir, `${slug}.json`), packContent(variant));
writeJson(path.join(outDir,"style-shared.json"),packContent(sharedMaterial??{}));
writeAtomic(path.join(outDir, "visual-styles.ts"), `// Generated. Server-only licensed style source.\nimport "server-only";\nexport const styledLoaders: Record<string, () => Promise<{ default: unknown }>> = {\n${[...styled.keys()].map(slug => `  ${JSON.stringify(slug)}: () => import(${JSON.stringify(`./style-packs/${slug}.json`)}),`).join("\n")}\n};\nexport const loadSharedStyle = () => import("./style-shared.json");\n`);

// Write in place (several agents may run this while a dev server is compiling)
// and prune files for components that no longer exist.
function prune(dir, keep) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) if (!keep.has(f) && !f.endsWith(".tmp")) fs.rmSync(path.join(dir, f), { force: true });
}
/**
 * How much finished source the library holds, for the home page. The glass
 * engine is repeated in every glass component, so it is left out. Tokens are estimated at 3.6 characters each.
 */
function sourceTotals() {
  let characters = 0, lines = 0;
  for (const entry of entries) {
    const file = path.join(root, "registry", entry.tier, entry.slug, `${entry.slug}.tsx`);
    if (!fs.existsSync(file)) continue;
    const code = fs.readFileSync(file, "utf8").replace(/\/\* @optics start \*\/[\s\S]*?\/\* @optics end \*\//, "");
    characters += code.length;
    lines += code.split("\n").length;
  }
  return { lines, tokens: Math.round(characters / 3.6) };
}
const writeIfChanged = writeAtomic;
writeJson(path.join(outDir, "index.json"), entries);
writeJson(path.join(outDir, "totals.json"), sourceTotals());
fs.mkdirSync(path.join(outDir, "source-packs"), { recursive: true });

for (const c of [...free, ...pro]) {
  const source = componentSources.get(c.meta.slug);
  writeJson(path.join(outDir, "sources", `${c.meta.slug}.json`), source);
  // Keep source text out of the runtime's JavaScript parser until requested.
  // This is the same lossless format as the editorial bundle, per component.
  writeJson(path.join(outDir, "source-packs", `${c.meta.slug}.json`), packContent(source));
}

// Previews only ever load in the browser (every caller imports from an effect),
// but a plain dynamic import also compiles each component into a server chunk,
// and those chunks alone approach the Worker's 64 MiB limit. `typeof window`
// is a compile-time constant in Next, so the server build drops each import
// while keeping every key, which keeps server and client markup identical.
const loaders = [...free, ...pro]
  .map((c) => `  ${JSON.stringify(c.meta.slug)}: typeof window === "undefined" ? browserOnly : () => import(${JSON.stringify(c.importPath)}),`)
  .join("\n");
writeIfChanged(
  path.join(outDir, "previews.tsx"),
  `// Generated by scripts/build-registry.mjs. Do not edit.\nimport type { ComponentType } from "react";\n\ntype PreviewModule = { default: ComponentType };\n\n/** Never called: previews load from effects, which do not run on the server. */\nconst browserOnly = (): Promise<PreviewModule> => Promise.reject(new Error("Previews load in the browser"));\n\nexport const previews: Record<string, () => Promise<PreviewModule>> = {\n${loaders}\n};\n`,
);

// Request-time routes run on Cloudflare Workers, which have no filesystem.
// Everything they need is bundled through static imports instead.
const contentDir = path.join(root, "content");
const mdFiles = (dir) => {
  // Editorial source belongs to the private checkout. Only the ignored build
  // bundle contains it; a public clone without private access has no posts.
  const d = dir === "blog"
    ? path.join(registryDir, "pro", "_site", "blog")
    : path.join(contentDir, dir);
  if (!fs.existsSync(d)) return {};
  return Object.fromEntries(
    fs.readdirSync(d).filter((f) => f.endsWith(".md")).sort().map((f) => [f, fs.readFileSync(path.join(d, f), "utf8")]),
  );
};
const editorial = loadBlogSource(root);
const publicationRequest = verifyPublicationRequest(root, editorial.posts);
const editorialBundle = bundleBlog(editorial);
let blogImages = {};
if (editorial.posts.length) {
  const audit = auditBlog(editorial);
  for (const [locale, coverage] of Object.entries(editorialBundle.coverage)) {
    if (coverage.missing) audit.errors.push(`${locale}: ${coverage.missing}/${coverage.total} untranslated blog units; run npm run blog:translate`);
  }
  if (STRICT && audit.errors.length) throw new Error(`Blog audit failed:\n${audit.errors.join("\n")}`);
  for (const error of audit.errors) console.warn(`blog: ${error}`);
  blogImages = await buildBlogImages(root, editorial);
  console.log(`blog: ${editorial.posts.length} articles in ${Object.keys(editorialBundle.localizedBlog).length + 1} complete languages`);
}
const siteContent = { ...renameRetired(editorialBundle), blogImages, docs: mdFiles("docs") };
buildSiteI18n(root);
// The readable bundle supports audits; request-time code imports only its pack.
writeJson(path.join(outDir, "content.json"), siteContent);
const publicPackPath=path.join(outDir,"content-packed.json"),publicPackReceiptPath=path.join(outDir,"content-pack-cache.json");
const readPackCache=file=>{try{return JSON.parse(fs.readFileSync(file,"utf8"));}catch{return null;}};
const publicPack=await packCachedContent(siteContent,{
  previous:readPackCache(publicPackPath),receipt:readPackCache(publicPackReceiptPath),
  codecIdentity:createHash("sha256").update(fs.readFileSync(path.join(root,"scripts/lib/content-pack.mjs")))
    .update(fs.readFileSync(path.join(root,"scripts/lib/public-content-partitions.mjs")))
    .update(fs.readFileSync(path.join(root,"scripts/lib/pack-public-content.mjs"))).digest("hex"),
  encode:packPublicContentInParallel,
});
const packedPublicContent=publicPack.packed;
writeJson(publicPackPath,packedPublicContent);
writeJson(publicPackReceiptPath,publicPack.receipt);
console.log("content pack: "+(publicPack.reused?"reused verified bytes":"encoded current inputs"));
const { served: servedContent, files: articleText } = servePublicContent(packedPublicContent);
writeArticleText(root, articleText);
writeJson(path.join(outDir, "content-served.json"), servedContent);
writePublicContentRuntime(root, servedContent);
writeJson(path.join(root, "public", ".well-known", "design-build.json"), {
  visualStyleSource: styleSourceIdentity(root),
  publicCommit: execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim(),
  privateContentCommit: editorial.posts.length && fs.existsSync(path.join(root, "registry", "pro", ".git"))
    ? execFileSync("git", ["rev-parse", "HEAD"], { cwd: path.join(root, "registry", "pro"), encoding: "utf8" }).trim() : null,
  ...(publicationRequest ? { editorialRequest: publicationRequest } : {}),
  blogPosts: editorial.posts.filter((post) => !post.data.draft).length,
  blogLocales: editorial.posts.length ? ["en", ...Object.keys(editorialBundle.localizedBlog)] : [],
});
const previewsDir = path.join(root, "public", "previews");
const previewFiles = fs.existsSync(previewsDir) ? fs.readdirSync(previewsDir).sort() : [];
const thumbs = previewFiles.filter((f) => f.endsWith(".webp"));
const cardThumbnails = await buildCardImages(root, thumbs);
const daylight = daylightManifest(root, entries.map((entry) => entry.slug), { previewVersion: styleSourcePin(root)?.previewVersion ?? 1 });
const stylePreviews = stylePreviewManifest(root, { glass: publishedStyles.glass }, { required: STRICT && styleSourceAvailable, previewVersion: styleSourcePin(root)?.previewVersion ?? 1 });
// Hover videos recorded by scripts/record-demos.mjs from meta.demo.
const videos = previewFiles.filter((f) => f.endsWith(".mp4") || f.endsWith(".webm"));
const conveyorVideos = conveyorVideoManifest(root, showcaseCollections.flatMap(c => c.slugs));
// Pro source already ships in sources/. Keep only the registry envelope here;
// readProItem fills its single component file from that same source at runtime.
for (const c of pro) writeJson(path.join(outDir, "r-pro", `${c.meta.slug}.json`), registryItem({ ...c, code: "" }));
const sourceLoaders = [...free, ...pro]
  .map((c) => `  ${JSON.stringify(c.meta.slug)}: () => import(${JSON.stringify(`./source-packs/${c.meta.slug}.json`)}),`)
  .join("\n");
const proItemLoaders = pro
  .map((c) => `  ${JSON.stringify(c.meta.slug)}: () => import(${JSON.stringify(`./r-pro/${c.meta.slug}.json`)}),`)
  .join("\n");
writeIfChanged(
  path.join(outDir, "server-data.ts"),
  `// Generated by scripts/build-registry.mjs. Do not edit. Server-only: holds Pro source.
import "server-only";

type Json = { default: unknown };

export const sourceLoaders: Record<string, () => Promise<Json>> = {
${sourceLoaders}
};

export const proItemLoaders: Record<string, () => Promise<Json>> = {
${proItemLoaders}
};

export const thumbnails: ReadonlySet<string> = new Set(${JSON.stringify(thumbs)});

export const cardThumbnails: Readonly<Record<string, string>> = ${JSON.stringify(cardThumbnails)};

/** The same recordings by day, for components that come in light and dark. */
export const daylight: Readonly<Record<string, Partial<Record<import("@/lib/visual-styles").VisualStyle, import("@/lib/card-style-media").DaylightMedia>>>> = ${JSON.stringify(daylight)};
export const stylePreviews: Readonly<Record<string, Record<string, import("@/lib/card-style-media").RecordedStyleMedia & {thumb:string}>>> = ${JSON.stringify(stylePreviews)};

export const videos: ReadonlySet<string> = new Set(${JSON.stringify(videos)});

export const conveyorVideos: Readonly<Record<string, string>> = ${JSON.stringify(conveyorVideos)};
`,
);
// A running dev server reads the loaders at any moment, so every file they name is there before they are
// written, and files they no longer name go only afterwards. Stopping half way must never leave a dead import.
prune(path.join(outDir, "sources"), new Set([...free, ...pro].map((c) => `${c.meta.slug}.json`)));
prune(path.join(outDir, "source-packs"), new Set([...free, ...pro].map((c) => `${c.meta.slug}.json`)));
prune(path.join(outDir, "r-pro"), new Set(pro.map((c) => `${c.meta.slug}.json`)));

// shadcn registry: free items are public files, Pro items are served by the API.
prune(publicR, new Set([...free.map((c) => `${c.meta.slug}.json`), "theme.json", "registry.json"]));
for (const c of free) writeJson(path.join(publicR, `${c.meta.slug}.json`), registryItem(c));
writeJson(path.join(publicR, "theme.json"), THEME_ITEM);
writeJson(path.join(publicR, "registry.json"), {
  $schema: "https://ui.shadcn.com/schema/registry.json",
  name: "design-for-ai",
  homepage: SITE_URL,
  items: [
    { name: THEME_ITEM.name, type: THEME_ITEM.type, title: THEME_ITEM.title, description: THEME_ITEM.description },
    ...free.map((c) => ({ name: c.meta.slug, type: "registry:block", title: c.meta.name, description: c.meta.description })),
  ],
});

console.log(
  `registry: ${free.length} free, ${proMetas.length} pro${hasProSource ? "" : " (manifest only, no source)"}${errors.length ? `, ${errors.length} problem(s)` : ""}`,
);
