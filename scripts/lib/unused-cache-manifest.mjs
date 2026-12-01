import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { buildSync } from "esbuild";

const filename = "cache-assets-manifest.sql";
const modulesIn = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
  if (entry.isSymbolicLink()) throw new Error("Prepared runtime modules must not be symlinks");
  const file = path.join(directory, entry.name);
  return entry.isDirectory() ? modulesIn(file) : /\.(?:mjs|js)$/.test(entry.name) ? [file] : [];
});

/**
 * OpenNext emits the tag-cache SQL even when both handlers use its dummy tag
 * cache. Wrangler's additional-module discovery then uploads this unused file.
 * Keep the original for cache preparation; omit only an identical, unreferenced
 * copy in the final upload directory with an explicitly disabled tag cache.
 */
export function omitUnusedCacheManifest({ directory, sharedManifest, config }) {
  const file = path.join(directory, "cloudflare", filename);
  const keep = reason => ({ omitted: false, reason });
  if (!fs.existsSync(file)) return keep("No additional SQL manifest");
  const handlers = [config?.default, config?.middleware, ...Object.values(config?.functions ?? {})];
  if (handlers.some(handler => handler?.override?.tagCache !== "dummy")) {
    return keep("A handler may use a tag cache");
  }
  if (!fs.existsSync(sharedManifest)) return keep("Original cache-preparation manifest is missing");
  const bytes = fs.readFileSync(file);
  if (!bytes.length || !bytes.equals(fs.readFileSync(sharedManifest))) return keep("Manifest contents differ");
  const modules = modulesIn(directory);
  if (!modules.length) throw new Error("Prepared runtime has no JavaScript modules");
  // Preserve even non-import references. Also ask the JS parser for imports so
  // escaped specifiers cannot evade the plain-text guard. No module executes.
  if (modules.some(module => fs.readFileSync(module, "utf8").includes("cache-assets-manifest"))) {
    return keep("A runtime module references the manifest");
  }
  const { metafile } = buildSync({
    entryPoints: modules, bundle: false, write: false, metafile: true,
    outdir: path.join(directory, "unused-manifest-audit"), format: "esm", logLevel: "silent",
  });
  if (Object.values(metafile.outputs).some(output => output.imports.some(value => value.path.includes("cache-assets-manifest")))) {
    return keep("A parsed runtime import references the manifest");
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  fs.unlinkSync(file);
  return { omitted: true, bytes: bytes.length, sha256, auditedModules: modules.length, tagCache: "dummy", originalPreserved: true };
}
