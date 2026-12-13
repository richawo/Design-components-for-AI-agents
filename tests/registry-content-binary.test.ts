import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SourceMap } from "node:module";
import MagicString from "magic-string";
import { describe, expect, it } from "vitest";
import { packContent, unpackContent } from "../scripts/lib/content-pack.mjs";
import type { PackedContent } from "../scripts/lib/content-pack.mjs";
import { loadRegistryContentPacks, prepareBinaryRegistryContent, assertBinaryRegistryContentCopy } from "../scripts/lib/registry-content-binary.mjs";

const fixture = () => ({
  "free-example": packContent({ code: 'export const Free = "source";', prompt: "Editable brief", json: { name: "Free" } }),
  "pro-example": packContent({ code: 'export const Pro = "licensed source";', prompt: "Licensed brief", json: { name: "Pro" } }),
});
const serialized = (packed: unknown) => `JSON.parse(${JSON.stringify(JSON.stringify(packed))})`;
function execute(output: ReturnType<typeof prepareBinaryRegistryContent>, bufferClass: object = Buffer) {
  const code = output.code.split("\n").slice(2).join("\n").replace("export default ", "return ");
  const bytes = output.binary.buffer.slice(output.binary.byteOffset, output.binary.byteOffset + output.binary.byteLength);
  return new Function("__dfa_registry_binary", "__dfa_registry_buffer", code)(bytes, bufferClass) as Record<string, () => PackedContent>;
}

describe("shared internal storage for selected registry sources", () => {
  it("deduplicates direct and serialized declarations without changing code or either prompt", () => {
    const packs = fixture();
    const source = `export default {free:()=>(${JSON.stringify(packs["free-example"])}),pro:()=>${serialized(packs["pro-example"])},duplicate:()=>${serialized(packs["pro-example"])}};`;
    const out = prepareBinaryRegistryContent(source, packs), restored = execute(out);
    expect(JSON.stringify(restored.free())).toBe(JSON.stringify(packs["free-example"]));
    expect(JSON.stringify(restored.pro())).toBe(JSON.stringify(packs["pro-example"]));
    expect(unpackContent(restored.duplicate())).toEqual(unpackContent(packs["pro-example"]));
    expect(out.payloads.map((payload) => payload.copies)).toEqual([1, 2]);
    expect(out.binaryBytes).toBeLessThan(out.encodedBytesBefore);
  });

  it("does not materialize another component's encoded source when a selected component is read", () => {
    const packs = fixture(), source = `export default {free:()=>${serialized(packs["free-example"])},pro:()=>${serialized(packs["pro-example"])}};`;
    const out = prepareBinaryRegistryContent(source, packs), offsets: number[] = [];
    const restored = execute(out, { from: (bytes: ArrayBuffer, offset: number, length: number) => { offsets.push(offset); return Buffer.from(bytes, offset, length); } });
    expect(Object.keys(restored)).toEqual(["free", "pro"]);
    expect(offsets).toEqual([]);
    const selected = restored.free();
    expect(offsets).toEqual([]);
    expect(unpackContent(selected)).toEqual(unpackContent(packs["free-example"]));
    expect(offsets).toEqual([out.payloads[0].offset]);
  });

  it("retains identical logical packs while storing their compressed bytes once", () => {
    const pack = packContent({ code: "same exact source", prompt: "same exact brief" });
    const packs = { first: pack, second: pack };
    const out = prepareBinaryRegistryContent(`export default {first:()=>${serialized(pack)},second:()=>${serialized(pack)}};`, packs);
    expect(out.payloads).toHaveLength(1);
    expect(out.payloads[0].slugs).toEqual(["first", "second"]);
    expect(out.payloads[0].copies).toBe(2);
    expect(unpackContent(execute(out).second())).toEqual(unpackContent(pack));
  });

  it("rejects missing, opaque, changed or unexpectedly duplicated declarations", () => {
    const packs = fixture(), free = packs["free-example"], pro = packs["pro-example"];
    const valid = `export default {free:()=>${serialized(free)},pro:()=>${serialized(pro)}};`;
    expect(() => prepareBinaryRegistryContent(`export default {free:()=>${serialized(free)}};`, packs)).toThrow();
    expect(() => prepareBinaryRegistryContent(`export default ${JSON.stringify(JSON.stringify(packs))};`, packs)).toThrow();
    expect(() => prepareBinaryRegistryContent(valid + `const opaque=${JSON.stringify(JSON.stringify(pro))};`, packs)).toThrow();
    expect(() => prepareBinaryRegistryContent(`export default {free:()=>${serialized(free)},pro:()=>${serialized({ ...pro, extra: true })}};`, packs)).toThrow();
    expect(() => prepareBinaryRegistryContent(`export default {free:()=>${serialized(free)},pro:()=>${serialized({ ...pro, encoding: "unknown" })}};`, packs)).toThrow();
    expect(() => prepareBinaryRegistryContent(valid + `const twice=${serialized(pro)},third=${serialized(pro)};`, packs)).toThrow();
    const out = prepareBinaryRegistryContent(valid, packs);
    expect(() => prepareBinaryRegistryContent(out.code, packs)).toThrow();
  });

  it("fails closed for corrupt final bytes, missing imports, changed references or stale proofs", () => {
    const packs = fixture(), source = `export default {free:()=>${serialized(packs["free-example"])},pro:()=>${serialized(packs["pro-example"])}};`;
    const out = prepareBinaryRegistryContent(source, packs), changed = Buffer.from(out.binary); changed[0] ^= 1;
    expect(() => assertBinaryRegistryContentCopy(out.code, changed, packs, out.payloads)).toThrow();
    expect(() => assertBinaryRegistryContentCopy(out.code, out.binary.subarray(1), packs, out.payloads)).toThrow();
    expect(() => assertBinaryRegistryContentCopy(out.code + out.code, out.binary, packs, out.payloads)).toThrow();
    expect(() => assertBinaryRegistryContentCopy(out.code.replace("get data()", "get absent()"), out.binary, packs, out.payloads)).toThrow();
    expect(() => assertBinaryRegistryContentCopy(out.code, out.binary, packs, out.payloads.slice(1))).toThrow();
    expect(() => assertBinaryRegistryContentCopy(out.code, out.binary, packs, out.payloads.map((entry) => ({ ...entry, copies: entry.copies + 1 })))).toThrow();
  });

  it("preserves source-map locations after shortening both forms of generated declaration", () => {
    const packs = fixture(), before = `const a=${JSON.stringify(packs["free-example"])};const b=${serialized(packs["pro-example"])};\nexport const sentinel=42;`;
    const inputMap = JSON.parse(new MagicString(before).generateMap({ source: "original.mjs", includeContent: true, hires: "boundary" }).toString());
    const out = prepareBinaryRegistryContent(before, packs, { sourceMap: inputMap });
    const position = out.code.indexOf("sentinel"), lines = out.code.slice(0, position).split("\n");
    const entry = new SourceMap(out.map as ConstructorParameters<typeof SourceMap>[0]).findEntry(lines.length - 1, lines.at(-1)!.length);
    expect(entry).toMatchObject({ originalSource: expect.stringContaining("original.mjs"), originalLine: 1, originalColumn: 13 });
  });

  it("requires exactly the generated catalogue's complete source-pack file set", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dfa-registry-binary-")), generated = path.join(root, "registry/__generated__");
    fs.mkdirSync(path.join(generated, "source-packs"), { recursive: true });
    try {
      fs.writeFileSync(path.join(generated, "index.json"), JSON.stringify([{ slug: "free-example" }, { slug: "free-example-detail" }, { slug: "pro-example" }]));
      const initial = fixture(), packs = { ...initial, "free-example-detail": initial["free-example"] };
      for (const [slug, packed] of Object.entries(packs)) fs.writeFileSync(path.join(generated, "source-packs", slug + ".json"), JSON.stringify(packed));
      expect(loadRegistryContentPacks(root)).toEqual(packs);
      fs.writeFileSync(path.join(generated, "source-packs/extra.json"), "{}");
      expect(() => loadRegistryContentPacks(root)).toThrow();
      fs.unlinkSync(path.join(generated, "source-packs/extra.json"));
      fs.unlinkSync(path.join(generated, "source-packs/pro-example.json"));
      expect(() => loadRegistryContentPacks(root)).toThrow();
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("round-trips every current component source and both briefs from duplicated compiled packs", () => {
    const root = path.resolve(import.meta.dirname, ".."), packs = loadRegistryContentPacks(root);
    const source = `export default {${Object.entries(packs).flatMap(([slug, packed]) => [
      `${JSON.stringify(slug)}:()=>${serialized(packed)}`,
      `${JSON.stringify(slug + "-duplicate")}:()=>(${JSON.stringify(packed)})`,
    ]).join(",")}};`;
    const out = prepareBinaryRegistryContent(source, packs), restored = execute(out);
    expect(out.payloads.every((payload) => payload.copies === 2 * payload.slugs.length)).toBe(true);
    for (const slug of Object.keys(packs)) {
      const original = JSON.parse(fs.readFileSync(path.join(root, "registry/__generated__/sources", slug + ".json"), "utf8"));
      expect(unpackContent(restored[slug]())).toEqual(original);
      expect(unpackContent(restored[slug + "-duplicate"]())).toEqual(original);
    }
    expect(out.binaryBytes).toBeLessThan(out.encodedBytesBefore * 0.4);
    expect(assertBinaryRegistryContentCopy(out.code, out.binary, packs, out.payloads).binarySha256).toBe(out.binarySha256);
  }, 90_000);
});
