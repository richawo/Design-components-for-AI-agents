#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import { compactGeneratedSourceMap } from "./lib/source-map-budget.mjs";
import { copyPreparedServerAssets } from "./lib/prepared-server-assets.mjs";
import { assertPublicationBuildReceipt } from "./lib/publication-build.mjs";
import { prepareBinaryPublicContent, assertBinaryPublicContentCopy, PUBLIC_CONTENT_BINARY } from "./lib/public-content-binary.mjs";
import { loadRegistryContentPacks, prepareBinaryRegistryContent, assertBinaryRegistryContentCopy, REGISTRY_CONTENT_BINARY } from "./lib/registry-content-binary.mjs";
import { assertArticleText } from "./lib/served-content.mjs";
import { packRouterManifest } from "./lib/router-manifest-pack.mjs";
import { omitUnusedCacheManifest } from "./lib/unused-cache-manifest.mjs";
import { cacheReadonlyNextManifests, loadReadonlyNextManifestSources } from "./lib/readonly-next-manifests.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
assertPublicationBuildReceipt(root);
const directory = path.join(root, ".open-next", "deploy");
const archive = path.join(root, ".open-next", "source-maps-full");
const wrangler = path.join(root, "node_modules", ".bin", "wrangler");
const openNext = path.join(root, "node_modules", ".bin", "opennextjs-cloudflare");
// A rehearsal checks the Worker's modules. Reading the 26,000 static files each
// time took Cloudflare over half a minute, three times, and told us nothing: the
// upload itself reads and verifies every one of them.
const rehearsalConfig = path.join(root, ".wrangler.rehearsal.jsonc");
const liveConfig = fs.readFileSync(path.join(root, "wrangler.jsonc"), "utf8");
const withoutAssets = liveConfig.replace(/"assets":\s*\{[^}]*\},/, "");
if (withoutAssets === liveConfig) throw new Error("wrangler.jsonc changed: the static asset setting was not found");
const run = (args) => {
  const rehearsal = args.includes("--dry-run");
  if (rehearsal) fs.writeFileSync(rehearsalConfig, withoutAssets);
  try {
    execFileSync(wrangler, [...args, "--config", rehearsal ? rehearsalConfig : path.join(root, "wrangler.jsonc")], { cwd: root, stdio: "inherit" });
  } finally { if (rehearsal) fs.rmSync(rehearsalConfig, { force: true }); }
};
const filesIn = (dir, prefix = "") => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const name = path.join(prefix, entry.name);
  return entry.isDirectory() ? filesIn(path.join(dir, entry.name), name) : [name];
});

// OpenNext embeds every prerendered route in the small public middleware.
// Compress only that verified JSON data; keep all routes and cache/auth metadata.
const middlewareDirectory = path.join(root, ".open-next", "middleware");
const routerManifest = packRouterManifest(
  fs.readFileSync(path.join(middlewareDirectory, "handler.mjs"), "utf8"),
  JSON.parse(fs.readFileSync(path.join(root, ".next", "prerender-manifest.json"), "utf8")),
);
fs.writeFileSync(path.join(middlewareDirectory, "handler.compact.mjs"), routerManifest.code);
console.log(`Router manifest: ${routerManifest.routes} routes, ${routerManifest.manifestBytes} data bytes, ${routerManifest.packedBytes ?? routerManifest.manifestBytes} encoded bytes`);

// This deploy path invokes Wrangler directly, so it must do the cache
// preparation normally performed by OpenNext's deploy command. The configured
// read-only cache copies build-time entries into the assets upload directory.
execFileSync(openNext, ["populateCache", "remote", "--config", path.join(root, "wrangler.jsonc")], { cwd: root, stdio: "inherit" });

// Wrangler normally folds dynamic imports back into the entrypoint. That makes
// every public cache hit initialize the entire Next server and registry. Bundle
// its Node compatibility shims separately, then preserve the lazy import using
// the explicit module rule in wrangler.jsonc.
const serverDirectory = path.join(root, ".wrangler", "prepared-server");
const lazyDirectory = path.join(root, ".open-next", "lazy-modules");
fs.rmSync(serverDirectory, { recursive: true, force: true });
fs.rmSync(lazyDirectory, { recursive: true, force: true });
fs.rmSync(directory, { recursive: true, force: true });
fs.rmSync(path.join(root, ".open-next", "deploy-verified"), { recursive: true, force: true });
const serverBundleEntry = path.join(root, ".open-next", "server-entry.mjs");
// A default export makes Wrangler use module format rather than service-worker
// format. The outer Worker always calls the named Next handler.
fs.writeFileSync(serverBundleEntry, 'export { handler } from "./server-functions/default/handler.mjs";\nexport default {};\n');
run(["deploy", serverBundleEntry, "--dry-run", "--minify", "--outdir", serverDirectory]);
const serverEntry = ["server-entry.js", "server-entry.mjs"].find(name => fs.existsSync(path.join(serverDirectory, name)));
if (!serverEntry) throw new Error("Wrangler did not emit the prepared Next server");
fs.mkdirSync(lazyDirectory, { recursive: true });
const lazyServer = path.join(lazyDirectory, "lazy-server.mjs");
const publicPack = JSON.parse(fs.readFileSync(path.join(root, "registry/__generated__/content-served.json"), "utf8"));
const serverMap = path.join(serverDirectory, `${serverEntry}.map`);
const binaryPublic = prepareBinaryPublicContent(
  fs.readFileSync(path.join(serverDirectory, serverEntry), "utf8").replace(/sourceMappingURL=[^\s]+/, "sourceMappingURL=lazy-server.mjs.map"),
  publicPack,
  { sourceMap: fs.existsSync(serverMap) ? JSON.parse(fs.readFileSync(serverMap, "utf8")) : undefined },
);
const articleText = assertArticleText(path.join(root, ".open-next/assets"), JSON.parse(fs.readFileSync(path.join(root, "registry/__generated__/content-packed.json"), "utf8")));
console.log(`Article texts: ${articleText.files} static files, ${articleText.bytes} bytes outside the Worker`);
const registryPacks = loadRegistryContentPacks(root);
const binaryRegistry = prepareBinaryRegistryContent(binaryPublic.code, registryPacks, { sourceMap: binaryPublic.map ?? undefined });
// The adapter's inlined loadManifest otherwise allocates a fresh multi-MiB
// prerender manifest for every request. Share only verified immutable build JSON.
const readonlyManifests = cacheReadonlyNextManifests(binaryRegistry.code,
  loadReadonlyNextManifestSources(path.join(root, ".open-next/server-functions/default/.next")),
  { sourceMap: binaryRegistry.map ?? undefined });
fs.writeFileSync(lazyServer, readonlyManifests.code);
fs.writeFileSync(path.join(root, ".open-next/readonly-next-manifests.json"), JSON.stringify({
  loaders: readonlyManifests.loaders, manifests: readonlyManifests.manifests,
  uniqueManifestValues: readonlyManifests.uniqueManifestValues,
  finiteCacheLimit: readonlyManifests.finiteCacheLimit,
  beforeBytes: readonlyManifests.beforeBytes, afterBytes: readonlyManifests.afterBytes,
}, null, 2));
console.log(`Next manifests: ${readonlyManifests.manifests.length} complete source matches, ${readonlyManifests.finiteCacheLimit} bounded immutable values, ${readonlyManifests.manifests.filter(({ encoding }) => encoding).length} packed; ${readonlyManifests.beforeBytes} to ${readonlyManifests.afterBytes} bytes`);
const copied = copyPreparedServerAssets({
  preparedDirectory: serverDirectory,
  destination: lazyDirectory,
  serverEntry,
  serverSource: fs.readFileSync(lazyServer, "utf8"),
  sharedManifest: path.join(root, ".open-next", "cloudflare", "cache-assets-manifest.sql"),
});
if (copied.omittedManifest) console.log("Prepared server: omitted unused identical router cache manifest");
fs.writeFileSync(path.join(lazyDirectory, PUBLIC_CONTENT_BINARY), binaryPublic.binary);
fs.writeFileSync(path.join(lazyDirectory, REGISTRY_CONTENT_BINARY), binaryRegistry.binary);
const workerEntry = path.join(root, ".open-next", "worker.js");
const worker = fs.readFileSync(workerEntry, "utf8");
const serverImport = 'import("./server-functions/default/handler.mjs")';
if (!worker.includes(serverImport) && !worker.includes('import("./lazy-modules/lazy-server.mjs")')) {
  throw new Error("OpenNext's server import changed; refusing to lose the lazy boundary");
}
const middlewareImport = '"./middleware/handler.mjs"';
const compactMiddlewareImport = '"./middleware/handler.compact.mjs"';
if (!worker.includes(middlewareImport) && !worker.includes(compactMiddlewareImport)) {
  throw new Error("OpenNext's public middleware import changed; refusing to lose verified manifest packing");
}
fs.writeFileSync(workerEntry, worker
  .replace(serverImport, 'import("./lazy-modules/lazy-server.mjs")')
  .replace(middlewareImport, compactMiddlewareImport));

// Let Wrangler resolve the entrypoint and WASM modules exactly as for deployment.
run(["deploy", "--dry-run", "--minify", "--outdir", directory]);
const { default: compiledConfig } = await import(pathToFileURL(path.join(root, ".open-next/.build/open-next.config.mjs")).href);
const unusedManifest = omitUnusedCacheManifest({
  directory, config: compiledConfig,
  sharedManifest: path.join(root, ".open-next/cloudflare/cache-assets-manifest.sql"),
});
fs.writeFileSync(path.join(root, ".open-next/unused-cache-manifest.json"), JSON.stringify(unusedManifest, null, 2));
if (unusedManifest.omitted) console.log(`Prepared runtime: omitted ${unusedManifest.bytes} unused tag-cache SQL bytes; original preserved`);
if (readonlyManifests.map) fs.writeFileSync(path.join(directory, "lazy-modules/lazy-server.mjs.map"), JSON.stringify(readonlyManifests.map));
if (!fs.existsSync(path.join(directory, "lazy-modules/lazy-server.mjs")) ||
    fs.statSync(path.join(directory, "worker.js")).size >= 4 * 1024 * 1024) {
  throw new Error("The public Worker entrypoint lost its small lazy-server boundary");
}
const packed = assertBinaryPublicContentCopy(
  fs.readFileSync(path.join(directory, "lazy-modules/lazy-server.mjs"), "utf8"),
  fs.readFileSync(path.join(directory, "lazy-modules", PUBLIC_CONTENT_BINARY)), publicPack,
);
console.log(`Public content: one shared ${packed.binaryBytes}-byte binary payload (${binaryPublic.encodedBytesBefore} base64 bytes before)`);
const registryPacked = assertBinaryRegistryContentCopy(
  fs.readFileSync(path.join(directory, "lazy-modules/lazy-server.mjs"), "utf8"),
  fs.readFileSync(path.join(directory, "lazy-modules", REGISTRY_CONTENT_BINARY)), registryPacks, binaryRegistry.payloads,
);
console.log(`Registry source: ${Object.keys(registryPacks).length} indexed packs, ${registryPacked.binaryBytes} shared binary bytes (${binaryRegistry.encodedBytesBefore} base64 bytes before)`);
fs.writeFileSync(path.join(root, ".open-next/registry-content-binary.json"), JSON.stringify({ ...registryPacked, indexedPacks: Object.keys(registryPacks).length, encodedBytesBefore: binaryRegistry.encodedBytesBefore }, null, 2));
fs.mkdirSync(archive, { recursive: true });
let total = 0;
for (const name of filesIn(directory).filter((file) => file.endsWith(".map"))) {
  const file = path.join(directory, name), bytes = fs.readFileSync(file);
  fs.mkdirSync(path.dirname(path.join(archive, name)), { recursive: true });
  fs.writeFileSync(path.join(archive, name), bytes);
  const { map, omitted } = compactGeneratedSourceMap(JSON.parse(bytes.toString()));
  const compact = Buffer.from(JSON.stringify(map));
  fs.writeFileSync(file, compact);
  const size = gzipSync(compact).length;
  total += size;
  console.log(`source maps: ${name}, ${size} gzipped bytes, ${omitted} compiled source copies omitted`);
}
if (total >= 15_000_000) throw new Error(`Source maps exceed Cloudflare's 15 MB limit: ${total} bytes`);

// Check the same uncompressed modules Cloudflare counts before uploading any
// assets. Source maps have their own budget above and are not runtime modules.
const runtimeBytes = filesIn(directory)
  .filter((name) => /\.(?:js|mjs|wasm|txt|sql|bin)$/.test(name))
  .reduce((sum, name) => sum + fs.statSync(path.join(directory, name)).size, 0);
console.log(`Worker runtime: ${runtimeBytes} bytes (64 MiB limit)`);
if (runtimeBytes >= 64 * 1024 * 1024) throw new Error(`Worker exceeds Cloudflare's 64 MiB limit: ${runtimeBytes} bytes`);

// Prebundled code is unchanged. Avoid regenerating the oversized map on upload.
const entry = path.join(directory, "worker.js");
if (!/\/\/# sourceMappingURL=/.test(fs.readFileSync(entry, "utf8"))) {
  fs.appendFileSync(entry, "\n//# sourceMappingURL=worker.js.map\n");
}
const verifiedDirectory = path.join(root, ".open-next", "deploy-verified");
run(["deploy", entry, "--no-bundle", "--dry-run", "--outdir", verifiedDirectory]);
const verifiedServer = fs.readFileSync(path.join(verifiedDirectory, "lazy-modules/lazy-server.mjs"), "utf8");
if (verifiedServer !== readonlyManifests.code) throw new Error("Final no-bundle server lost the verified readonly manifest preparation");
assertBinaryPublicContentCopy(verifiedServer, fs.readFileSync(path.join(verifiedDirectory, "lazy-modules", PUBLIC_CONTENT_BINARY)), publicPack);
assertBinaryRegistryContentCopy(verifiedServer, fs.readFileSync(path.join(verifiedDirectory, "lazy-modules", REGISTRY_CONTENT_BINARY)), registryPacks, binaryRegistry.payloads);
const verifiedEntryBytes = fs.statSync(path.join(verifiedDirectory, "worker.js")).size;
const verifiedRuntimeBytes = filesIn(verifiedDirectory).filter((name) => /\.(?:js|mjs|wasm|txt|sql|bin)$/.test(name))
  .reduce((sum, name) => sum + fs.statSync(path.join(verifiedDirectory, name)).size, 0);
if (verifiedEntryBytes >= 4 * 1024 * 1024 || verifiedRuntimeBytes >= 64 * 1024 * 1024) throw new Error("Final no-bundle artifact exceeds the unchanged Worker limits");
console.log(`Final no-bundle runtime: ${verifiedRuntimeBytes} bytes (64 MiB limit)`);
// Every check has passed by now, so a failure here is the upload itself. On 26 December 2026 Cloudflare
// answered its upload request with "An unknown error has occurred" and a finished 15-minute build was lost.
// The upload sends only what is missing, so trying it again is safe.
if (!process.argv.includes("--dry-run")) {
  for (let attempt = 1; ; attempt++) {
    try { run(["deploy", entry, "--no-bundle"]); break; } catch (error) {
      if (attempt === 3) throw error;
      console.warn(`Upload ${attempt} of 3 failed. Trying again in ${attempt * 20} seconds.`);
      await new Promise((resolve) => setTimeout(resolve, attempt * 20_000));
    }
  }
}
