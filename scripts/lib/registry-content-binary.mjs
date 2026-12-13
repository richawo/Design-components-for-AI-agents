import fs from "node:fs";
import path from "node:path";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { parse } from "@babel/parser";
import MagicString from "magic-string";
import remapping from "@jridgewell/remapping";

export const REGISTRY_CONTENT_BINARY = "registry-content-payloads.bin";
const binaryName = "__dfa_registry_binary", bufferName = "__dfa_registry_buffer";
const imports = `import ${binaryName} from "./${REGISTRY_CONTENT_BINARY}";\nimport { Buffer as ${bufferName} } from "node:buffer";\n`;
const getter = ({ offset, bytes }) => `get data(){return ${bufferName}.from(${binaryName},${offset},${bytes}).toString("base64");}`;
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const encodings = new Set(["gzip-base64", "brotli-base64"]);

/** Require the complete generated catalogue, including every licensed source. */
export function loadRegistryContentPacks(root) {
  const directory = path.join(root, "registry/__generated__");
  const index = JSON.parse(fs.readFileSync(path.join(directory, "index.json"), "utf8"));
  const slugs = index.map((entry) => entry.slug).sort();
  if (!slugs.length || new Set(slugs).size !== slugs.length || slugs.some((slug) => typeof slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))) throw new Error("Invalid registry source index");
  const files = fs.readdirSync(path.join(directory, "source-packs")).sort();
  if (JSON.stringify(files) !== JSON.stringify(slugs.map((slug) => `${slug}.json`).sort())) throw new Error("Registry source packs do not match the complete catalogue");
  return Object.fromEntries(slugs.map((slug) => [slug, JSON.parse(fs.readFileSync(path.join(directory, "source-packs", `${slug}.json`), "utf8"))]));
}

function layout(packs) {
  const payloads = new Map();
  let offset = 0;
  if (!packs || !Object.keys(packs).length) throw new Error("Registry source packs are required");
  for (const [slug, packed] of Object.entries(packs).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    if (!packed || JSON.stringify(Object.keys(packed)) !== '["encoding","data"]' || !encodings.has(packed.encoding) || typeof packed.data !== "string") throw new Error("Unsupported registry source payload");
    const bytes = Buffer.from(packed.data, "base64");
    if (!bytes.length || bytes.toString("base64") !== packed.data) throw new Error("Invalid canonical registry source payload");
    const previous = payloads.get(packed.data);
    if (previous) {
      if (previous.encoding !== packed.encoding) throw new Error("Conflicting registry payload encoding");
      previous.slugs.push(slug);
    } else {
      payloads.set(packed.data, { offset, bytes: bytes.length, encoding: packed.encoding, sha256: sha(bytes), slugs: [slug], value: bytes });
      offset += bytes.length;
    }
  }
  return { payloads, binary: Buffer.concat([...payloads.values()].map((payload) => payload.value)) };
}

const propertyKey = (property) => property.type === "ObjectProperty" && !property.computed && !property.shorthand
  ? property.key.type === "Identifier" ? property.key.name : property.key.type === "StringLiteral" ? property.key.value : null : null;
const jsonParseCall = (node) => node.type === "CallExpression" && !node.optional && node.arguments.length === 1 && node.arguments[0].type === "StringLiteral"
  && node.callee.type === "MemberExpression" && !node.callee.computed && !node.callee.optional
  && node.callee.object.type === "Identifier" && node.callee.object.name === "JSON"
  && node.callee.property.type === "Identifier" && node.callee.property.name === "parse";
function parsedPayload(value) {
  if (!value.startsWith("{")) return null;
  try { return JSON.parse(value); } catch { return null; }
}

/** Store each compressed source once; retain selected-module initialization and decoding. */
export function prepareBinaryRegistryContent(source, packs, { sourceMap, file = "lazy-server.mjs" } = {}) {
  if (source.includes(binaryName) || source.includes(bufferName)) throw new Error("Registry binary helper name collision");
  const { payloads, binary } = layout(packs), replacements = [], candidates = [], counts = new Map();
  const ast = parse(source, { sourceType: "module", attachComment: false }), pending = [ast];
  const remember = (start, end, payload, text) => {
    replacements.push({ start, end, payload, text });
    counts.set(payload.sha256, (counts.get(payload.sha256) ?? 0) + 1);
  };
  while (pending.length) {
    const node = pending.pop();
    if (node.type === "ObjectExpression") {
      const data = node.properties.find((property) => propertyKey(property) === "data");
      if (data?.value.type === "StringLiteral" && payloads.has(data.value.value)) {
        const payload = payloads.get(data.value.value), encoding = node.properties.find((property) => propertyKey(property) === "encoding");
        if (node.properties.length !== 2 || encoding?.value.type !== "StringLiteral" || encoding.value.value !== payload.encoding) throw new Error("Prepared registry source declaration changed");
        remember(data.start, data.end, payload, getter(payload));
      }
    } else if (jsonParseCall(node)) {
      const packed = parsedPayload(node.arguments[0].value), payload = packed && payloads.get(packed.data);
      if (payload) {
        if (JSON.stringify(Object.keys(packed)) !== '["encoding","data"]' || packed.encoding !== payload.encoding) throw new Error("Prepared serialized registry source declaration changed");
        remember(node.start, node.end, payload, `({encoding:${JSON.stringify(payload.encoding)},${getter(payload)}})`);
      }
    }
    if (node.type === "StringLiteral") {
      const serialized = parsedPayload(node.value);
      if (payloads.has(node.value) || (serialized && payloads.has(serialized.data))) candidates.push(node);
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (child && typeof child.type === "string") pending.push(child);
      } else if (value && typeof value.type === "string") pending.push(value);
    }
  }
  for (const node of candidates) if (!replacements.some((entry) => entry.start <= node.start && entry.end >= node.end)) throw new Error("Registry source payload is not an intact generated declaration");
  const references = [...payloads.values()].map(({ value, ...payload }) => ({ ...payload, copies: counts.get(payload.sha256) ?? 0 }));
  for (const payload of references) if (payload.copies < payload.slugs.length || payload.copies > 2 * payload.slugs.length) throw new Error("Registry source payload is missing or unexpectedly duplicated");
  const edited = new MagicString(source);
  for (const { start, end, text } of replacements) edited.overwrite(start, end, text);
  edited.prepend(imports);
  const code = edited.toString();
  const map = sourceMap ? remapping([
    JSON.parse(edited.generateMap({ file, source: file, includeContent: false, hires: "boundary" }).toString()), sourceMap,
  ], () => null) : null;
  const verification = assertBinaryRegistryContentCopy(code, binary, packs, references);
  return { code, binary, map, ...verification,
    encodedBytesBefore: [...payloads].reduce((total, [data, payload]) => total + data.length * counts.get(payload.sha256), 0),
    declarationBytesBefore: replacements.reduce((total, entry) => total + Buffer.byteLength(source.slice(entry.start, entry.end)), 0),
  };
}

/** Verify complete internal bytes and every retained reference after final no-bundle packaging. */
export function assertBinaryRegistryContentCopy(source, actualBinary, packs, references) {
  const { payloads, binary } = layout(packs);
  if (!Buffer.from(actualBinary).equals(binary)) throw new Error("Prepared registry binary differs from the complete source packs");
  if (source.split(imports).length !== 2) throw new Error("Prepared server lost its single registry binary import");
  if (!Array.isArray(references) || references.length !== payloads.size || new Set(references.map((entry) => entry.sha256)).size !== payloads.size) throw new Error("Registry source reference proof is incomplete");
  const verified = [];
  for (const [data, { value, ...payload }] of payloads) {
    const expected = references.find((entry) => entry.sha256 === payload.sha256);
    if (!expected || !Number.isInteger(expected.copies) || expected.copies < payload.slugs.length || expected.copies > 2 * payload.slugs.length
      || expected.offset !== payload.offset || expected.bytes !== payload.bytes || expected.encoding !== payload.encoding || JSON.stringify(expected.slugs) !== JSON.stringify(payload.slugs)) throw new Error("Registry source reference proof changed");
    if (source.includes(data) || source.split(getter(payload)).length - 1 !== expected.copies) throw new Error("Prepared server must preserve every registry payload reference with one binary copy");
    verified.push({ ...payload, copies: expected.copies });
  }
  return { binaryBytes: binary.length, binarySha256: sha(binary), payloads: verified };
}
