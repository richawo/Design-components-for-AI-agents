import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import MagicString from "magic-string";
import { TraceMap, originalPositionFor } from "@jridgewell/trace-mapping";
import { cacheReadonlyNextManifests, findInlinedManifestLoaders } from "../scripts/lib/readonly-next-manifests.mjs";

const route = { version: 3, rewrites: { beforeFiles: [{ source: "/blog/:slug.md", destination: "/md/blog/en/:slug" }] } };
const prerender = { version: 4, routes: { "/blog/a": { initialRevalidateSeconds: false, initialHeaders: { "cache-control": "public, max-age=0, must-revalidate" } } }, dynamicRoutes: {} };
const expected = { "/routes-manifest.json": route, "/prerender-manifest.json": prerender };
const loader = (name = "read") => `function ${name}(p,c=true,m=new Map(),skip=false){p=p.replaceAll("\\\\","/");if(p.endsWith(".next/BUILD_ID"))return "same-build";if(p.endsWith("/routes-manifest.json"))return${JSON.stringify(route)};if(p.endsWith("/prerender-manifest.json"))return JSON.parse(${JSON.stringify(JSON.stringify(prerender))});if(p.endsWith("optional"))return {};throw Error(\`Unexpected loadManifest(\${p}) call!\`)}`;
const execute = (source: string) => new Function(source + ";return{read,cache:typeof __dfa_next_manifest_values==='undefined'?undefined:__dfa_next_manifest_values}")();

describe("readonly generated Next manifests", () => {
  it("rejects the actual fresh-object behaviour before caching and shares complete JSON after", () => {
    const before = execute(loader()).read;
    expect(before("/.next/prerender-manifest.json")).not.toBe(before("/.next/prerender-manifest.json"));
    const result = cacheReadonlyNextManifests(loader(), expected), after = execute(result.code).read;
    const value = after("/.next/prerender-manifest.json");
    expect(value).toBe(after("/.next/prerender-manifest.json"));
    expect(value).toEqual(prerender);
    expect(Object.isFrozen(value.routes["/blog/a"].initialHeaders)).toBe(true);
    expect(result.finiteCacheLimit).toBe(2);
    expect(result.manifests.map(x => x.suffix)).toEqual(Object.keys(expected));
  });

  it("preserves explicitly uncached mutable calls without poisoning the shared value", () => {
    const { read } = execute(cacheReadonlyNextManifests(loader(), expected).code);
    const cached = read("/.next/routes-manifest.json"), a = read("/.next/routes-manifest.json", false), b = read("/.next/routes-manifest.json", false);
    expect(a).not.toBe(b);expect(Object.isFrozen(a)).toBe(false);
    a.version = 99;expect(cached.version).toBe(3);expect(read("/.next/routes-manifest.json")).toBe(cached);
  });

  it("bounds shared values by build JSON instead of caller paths and preserves unknown/optional paths", () => {
    const { read, cache } = execute(cacheReadonlyNextManifests(loader(), expected).code);
    for (let i = 0; i < 100; i++) expect(read(`/different-${i}/routes-manifest.json`)).toEqual(route);
    expect(cache.size).toBe(1);
    expect(read("/.next/BUILD_ID")).toBe("same-build");
    expect(read("/a/optional")).not.toBe(read("/a/optional"));
    expect(() => read("/.next/unknown.json")).toThrow(/Unexpected loadManifest/);
  });

  it("shares identical immutable JSON across duplicate adapter loaders", () => {
    const result = cacheReadonlyNextManifests(loader("read") + ";" + loader("other"), expected);
    const [a,b] = new Function(result.code + ";return[read,other]")();
    expect(result.loaders).toBe(2);expect(result.manifests).toHaveLength(4);expect(result.finiteCacheLimit).toBe(2);
    expect(a("/.next/routes-manifest.json")).toBe(b("/.next/routes-manifest.json"));
  });

  it("stores a large manifest compressed and reads back the same data", () => {
    const routes = Object.fromEntries(Array.from({ length: 9000 }, (_, i) => [`/fr/components/part-${i}`, { initialRevalidateSeconds: false, srcRoute: "/[locale]/[[...path]]", dataRoute: `/fr/components/part-${i}.rsc`, initialHeaders: { "x-é": `“${i}”` } }]));
    for (const [count, encoding, unpack] of [[600, "gzip-base64", "gunzipSync"], [9000, "brotli-base64", "brotliDecompressSync"]] as const) {
      const big = { ...prerender, routes: Object.fromEntries(Object.entries(routes).slice(0, count)) }, data = { ...expected, "/prerender-manifest.json": big };
      const source = loader().replace(JSON.stringify(JSON.stringify(prerender)), () => JSON.stringify(JSON.stringify(big)));
      const result = cacheReadonlyNextManifests(source, data), [small, large] = result.manifests;
      expect(small.encoding).toBeNull();
      expect(large.encoding).toBe(encoding);
      expect(result.afterBytes).toBeLessThan(result.beforeBytes / 4);
      const [first, second, ...rest] = result.code.split("\n");
      expect(first).toBe(`import { ${unpack} as __dfa_manifest_${encoding === "gzip-base64" ? "gunzip" : "brotli"} } from "node:zlib";`);
      expect(second).toBe('import { Buffer as __dfa_manifest_buffer } from "node:buffer";');
      const { read } = new Function("__dfa_manifest_gunzip", "__dfa_manifest_brotli", "__dfa_manifest_buffer", rest.join("\n") + ";return{read}")(gunzipSync, brotliDecompressSync, Buffer);
      const cached = read("/.next/prerender-manifest.json"), fresh = read("/.next/prerender-manifest.json", false);
      expect(JSON.stringify(cached)).toBe(JSON.stringify(big));
      expect(cached).toBe(read("/.next/prerender-manifest.json"));
      expect(Object.isFrozen(cached.routes)).toBe(true);
      expect(fresh).not.toBe(cached);
      expect(Object.isFrozen(fresh)).toBe(false);
      expect(() => cacheReadonlyNextManifests(source, expected)).toThrow(/differs/);
      expect(() => cacheReadonlyNextManifests(result.code, data)).toThrow(/collision/);
    }
  });

  it("fails closed for changed or missing complete source data", () => {
    expect(() => cacheReadonlyNextManifests(loader(), { ...expected, "/routes-manifest.json": { version: 99 } })).toThrow(/differs/);
    expect(() => cacheReadonlyNextManifests(loader(), {})).toThrow(/differs/);
  });

  it("rejects executable manifest expressions and loader contract changes", () => {
    expect(() => cacheReadonlyNextManifests(loader().replace(`return${JSON.stringify(route)}`, "return getSecret()"), expected)).toThrow(/non-JSON/);
    expect(() => cacheReadonlyNextManifests(loader().replace("c=true", "c=false"), expected)).toThrow(/contract changed/);
    expect(() => findInlinedManifestLoaders("const ordinary=1")).toThrow(/No generated/);
  });

  it("refuses to reprocess a prepared module or collide with its cache names", () => {
    const result = cacheReadonlyNextManifests(loader(), expected);
    expect(() => cacheReadonlyNextManifests(result.code, expected)).toThrow(/collision/);
    expect(() => cacheReadonlyNextManifests("const __dfa_next_manifest_values=0;" + loader(), expected)).toThrow(/collision/);
  });

  it("retains original source locations after adding the cache wrapper", () => {
    const source = loader();
    const sourceMap = JSON.parse(new MagicString(source).generateMap({ source: "next-generated.mjs", includeContent: true, hires: true }).toString());
    const result = cacheReadonlyNextManifests(source, expected, { sourceMap });
    const offset = result.code.indexOf("Unexpected loadManifest"), before = result.code.slice(0, offset), lines = before.split("\n");
    const original = originalPositionFor(new TraceMap(result.map), { line: lines.length, column: lines.at(-1)!.length });
    expect(original.source).toBe("next-generated.mjs");
    expect(original.line).toBe(1);
    expect(original.column).toBe(source.indexOf("Unexpected loadManifest"));
  });
});
