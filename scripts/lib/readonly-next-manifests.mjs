import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { parseExpression } from "@babel/parser";
import MagicString from "magic-string";
import remapping from "@jridgewell/remapping";
import { packContent, unpackContent } from "./content-pack.mjs";

const marker = "Unexpected loadManifest(";
const helperName = "__dfa_readonly_next_manifest";
const helper = `const __dfa_next_manifest_values=new Map();
function __dfa_freeze_next_manifest(value){if(value&&typeof value==="object"&&!Object.isFrozen(value)){for(const child of Object.values(value))__dfa_freeze_next_manifest(child);Object.freeze(value)}return value}
function ${helperName}(key,read,shouldCache){if(!shouldCache)return read();if(!__dfa_next_manifest_values.has(key))__dfa_next_manifest_values.set(key,__dfa_freeze_next_manifest(read()));return __dfa_next_manifest_values.get(key)}
`;
// Route lists repeat the same words thousands of times, so a big one is stored
// compressed and unpacked by its own reader. A small one isn't worth the call.
const PACK_FROM = 64 * 1024;
const unpackers = { "brotli-base64": ["__dfa_manifest_brotli", "brotliDecompressSync"], "gzip-base64": ["__dfa_manifest_gunzip", "gunzipSync"] };
const sha = value => createHash("sha256").update(value).digest("hex");

export function loadReadonlyNextManifestSources(directory) {
  const result = {};
  const visit = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile() && /(?:-manifest|required-server-files|prefetch-hints|preview-props)\.json$/.test(entry.name)) {
        result["/" + path.relative(directory, file).split(path.sep).join("/")] = JSON.parse(fs.readFileSync(file, "utf8"));
      }
    }
  };
  visit(directory);
  return result;
}

function data(node) {
  if (node.type === "ObjectExpression") return Object.fromEntries(node.properties.map(p => {
    if (p.type !== "ObjectProperty" || p.computed || p.shorthand || p.method) throw Error("Manifest contains executable properties");
    const key = p.key.type === "Identifier" ? p.key.name : ["StringLiteral", "NumericLiteral"].includes(p.key.type) ? String(p.key.value) : null;
    if (key === null || key === "__proto__") throw Error("Invalid manifest property");
    return [key, data(p.value)];
  }));
  if (node.type === "ArrayExpression") return node.elements.map(data);
  if (["StringLiteral", "NumericLiteral", "BooleanLiteral"].includes(node.type)) return node.value;
  if (node.type === "NullLiteral") return null;
  if (node.type === "UnaryExpression" && node.argument.type === "NumericLiteral") {
    if (node.operator === "-") return -node.argument.value;
    if (node.operator === "!") return !node.argument.value;
  }
  if (node.type === "CallExpression" && !node.optional && node.arguments.length === 1 && node.arguments[0].type === "StringLiteral" && node.callee.type === "MemberExpression" && !node.callee.computed && node.callee.object.name === "JSON" && node.callee.property.name === "parse") return JSON.parse(node.arguments[0].value);
  throw Error("Manifest contains a non-JSON expression");
}

/** Parse only each bounded generated loader, not the whole Next server. */
export function findInlinedManifestLoaders(source) {
  const result = []; let at = -1;
  while ((at = source.indexOf(marker, at + 1)) !== -1) {
    const start = source.lastIndexOf("function ", at);
    if (start < 0) throw Error("Generated manifest loader is not a named function");
    let end = source.indexOf("}", at), parsed;
    for (let attempt = 0; attempt < 8 && end >= 0 && end < at + 512; attempt++, end = source.indexOf("}", end + 1)) {
      try {
        const expression = parseExpression(source.slice(start, end + 1));
        if (expression.type === "FunctionExpression" && expression.end === end + 1 - start) { parsed = expression; break; }
      } catch { /* A template interpolation may close before its function. */ }
    }
    if (!parsed || !parsed.id || parsed.params[0]?.type !== "Identifier" || parsed.params[1]?.type !== "AssignmentPattern" || parsed.params[1].left.type !== "Identifier" || data(parsed.params[1].right) !== true) throw Error("Generated manifest loader contract changed");
    result.push({ start, end: start + parsed.end, node: parsed });
    at = start + parsed.end - 1;
  }
  if (!result.length) throw Error("No generated Next manifest loader found");
  return result;
}

/** Memoize finite, verified build-time JSON only, large values compressed. No request, auth or content cache. */
export function cacheReadonlyNextManifests(source, expected, { sourceMap, file = "lazy-server.mjs", packFrom = PACK_FROM } = {}) {
  if (!Number.isSafeInteger(packFrom) || packFrom < 0) throw Error("Invalid manifest packing threshold");
  if (source.includes(helperName) || source.includes("__dfa_next_manifest_values") || source.includes("__dfa_manifest_")) throw Error("Next manifest cache helper collision");
  const loaders = findInlinedManifestLoaders(source), edited = new MagicString(source), manifests = [], used = new Set();
  for (const loader of loaders) {
    const path = loader.node.params[0].name, shouldCache = loader.node.params[1].left.name;
    let count = 0;
    for (const statement of loader.node.body.body) {
      if (statement.type !== "IfStatement" || statement.test.type !== "CallExpression") continue;
      const test = statement.test;
      if (test.callee.type !== "MemberExpression" || test.callee.computed || test.callee.object.name !== path || test.callee.property.name !== "endsWith" || test.arguments.length !== 1 || test.arguments[0].type !== "StringLiteral") continue;
      const suffix = test.arguments[0].value;
      if (!suffix.startsWith("/") || !suffix.endsWith(".json")) continue;
      const returned = statement.consequent.type === "ReturnStatement" ? statement.consequent : statement.consequent.type === "BlockStatement" && statement.consequent.body.length === 1 && statement.consequent.body[0].type === "ReturnStatement" ? statement.consequent.body[0] : null;
      if (!returned?.argument) throw Error("Generated JSON manifest return changed");
      const value = data(returned.argument), json = JSON.stringify(value);
      if (!Object.hasOwn(expected, suffix) || !isDeepStrictEqual(value, expected[suffix]) || json !== JSON.stringify(expected[suffix])) throw Error("Inlined Next manifest differs from its complete build source: " + suffix);
      const start = loader.start + returned.argument.start, end = loader.start + returned.argument.end;
      const literal = source.slice(start, end), key = sha(json);
      let read = literal, encoding = null;
      if (Buffer.byteLength(json) >= packFrom) {
        const packed = packContent(value), unpacker = unpackers[packed.encoding];
        if (!unpacker || JSON.stringify(unpackContent(packed)) !== json) throw Error("Packed Next manifest lost data: " + suffix);
        const smaller = `JSON.parse(${unpacker[0]}(__dfa_manifest_buffer.from(${JSON.stringify(packed.data)},"base64")).toString("utf8"))`;
        if (smaller.length < Buffer.byteLength(literal)) { read = smaller; encoding = packed.encoding; used.add(encoding); }
      }
      edited.overwrite(start, end, `(${helperName}(${JSON.stringify(suffix)},()=>(${read}),${shouldCache}))`);
      manifests.push({ suffix, sha256: key, jsonBytes: Buffer.byteLength(json), storedBytes: Buffer.byteLength(read), encoding, loader: loader.node.id.name });count++;
    }
    if (!count) throw Error("Generated loader has no verified JSON manifests");
  }
  const imports = used.size ? `import { ${[...used].map(name => `${unpackers[name][1]} as ${unpackers[name][0]}`).join(", ")} } from "node:zlib";\nimport { Buffer as __dfa_manifest_buffer } from "node:buffer";\n` : "";
  edited.prepend(imports + helper);
  const code = edited.toString();
  const map = sourceMap ? remapping([JSON.parse(edited.generateMap({ file, source: file, includeContent: false, hires: "boundary" }).toString()), sourceMap], () => null) : null;
  return { code, map, loaders: loaders.length, manifests, uniqueManifestValues: new Set(manifests.map(x => x.sha256)).size, finiteCacheLimit: new Set(manifests.map(x => x.suffix)).size, beforeBytes: Buffer.byteLength(source), afterBytes: Buffer.byteLength(code) };
}
