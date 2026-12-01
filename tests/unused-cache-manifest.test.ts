import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { omitUnusedCacheManifest } from "../scripts/lib/unused-cache-manifest.mjs";

const directories: string[] = [];
afterEach(() => { for (const directory of directories.splice(0)) fs.rmSync(directory, { recursive: true, force: true }); });
const fixture = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "unused-cache-manifest-"));
  directories.push(root);
  const directory = path.join(root, "runtime"), sharedManifest = path.join(root, "original.sql");
  fs.mkdirSync(path.join(directory, "cloudflare"), { recursive: true });
  fs.writeFileSync(sharedManifest, "CREATE TABLE tags (tag TEXT); INSERT INTO tags VALUES ('kept');");
  fs.copyFileSync(sharedManifest, path.join(directory, "cloudflare/cache-assets-manifest.sql"));
  fs.writeFileSync(path.join(directory, "worker.js"), 'export default {fetch(){return new Response("public cache");}};');
  fs.writeFileSync(path.join(directory, "needed.wasm"), "kept");
  return { directory, sharedManifest, config: { default: { override: { tagCache: "dummy" } }, middleware: { override: { tagCache: "dummy" } } } };
};

describe("unused tag-cache SQL", () => {
  it("omits only the identical unused upload copy and preserves the original and other modules", () => {
    const input = fixture(), before = fs.readFileSync(input.sharedManifest);
    const result = omitUnusedCacheManifest(input);
    expect(result).toMatchObject({ omitted: true, bytes: before.length, auditedModules: 1, originalPreserved: true });
    expect(fs.readFileSync(input.sharedManifest)).toEqual(before);
    expect(fs.existsSync(path.join(input.directory, "cloudflare/cache-assets-manifest.sql"))).toBe(false);
    expect(fs.readFileSync(path.join(input.directory, "needed.wasm"), "utf8")).toBe("kept");
  });

  it.each([undefined, "d1", () => ({ name: "future-cache" })])("keeps the manifest when a handler's tag cache is %s", tagCache => {
    const input = fixture();
    (input.config.middleware.override as {tagCache: unknown}).tagCache = tagCache;
    expect(omitUnusedCacheManifest(input).omitted).toBe(false);
  });

  it("checks additional function handlers and preserves nonidentical or missing originals", () => {
    const input = fixture();
    expect(omitUnusedCacheManifest({ ...input, config: { ...input.config, functions: { extra: { override: { tagCache: "d1" } } } } }).omitted).toBe(false);
    fs.writeFileSync(input.sharedManifest, "different");
    expect(omitUnusedCacheManifest(input).omitted).toBe(false);
    fs.unlinkSync(input.sharedManifest);
    expect(omitUnusedCacheManifest(input).omitted).toBe(false);
  });

  it.each([
    'import sql from "./cloudflare/cache-assets-manifest.sql"; export default sql;',
    'export const load = () => import("./cloudflare/cache-assets-manifest.sql");',
    'import sql from "./cloudflare/cache-\\u0061ssets-manifest.sql"; export default sql;',
    'export const name = "cache-assets-manifest.sql";',
  ])("keeps a manifest referenced by runtime JavaScript: %s", source => {
    const input = fixture();
    fs.writeFileSync(path.join(input.directory, "worker.js"), source);
    expect(omitUnusedCacheManifest(input).omitted).toBe(false);
    expect(fs.existsSync(path.join(input.directory, "cloudflare/cache-assets-manifest.sql"))).toBe(true);
  });

  it("refuses to prune after a JavaScript parse failure", () => {
    const input = fixture();
    fs.writeFileSync(path.join(input.directory, "worker.js"), "export default ???");
    expect(() => omitUnusedCacheManifest(input)).toThrow();
    expect(fs.existsSync(path.join(input.directory, "cloudflare/cache-assets-manifest.sql"))).toBe(true);
  });
});
