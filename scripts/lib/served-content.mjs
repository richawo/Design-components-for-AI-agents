// What the running site needs from the public corpus. The article texts are most
// of it, and a Worker may hold 64 MiB in all, so they're published as ordinary
// static files, one per partition, and read when an article is asked for. Titles,
// dates and the rest of the front matter stay in the Worker: lists, feeds and
// sitemaps never open a text.
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { packContent, unpackContent } from "./content-pack.mjs";

export const ARTICLE_TEXT_DIRECTORY = "article-text";
const FIELDS = ["slug", "sourceSlug", "title", "seoTitle", "description", "seoDescription", "excerpt", "category", "categoryKey", "author", "keywords", "heroImage", "heroImageAlt"];
const day = (value) => value instanceof Date ? value.toISOString().slice(0, 10) : String(value);

/** The front matter an article list shows, and how long the text is. */
export function articleHead(raw) {
  const { data, content } = matter(raw, {});
  const head = Object.fromEntries(FIELDS.filter((key) => data[key] !== undefined && data[key] !== null).map((key) => [key, data[key]]));
  for (const key of ["date", "dateModified"]) if (data[key] !== undefined && data[key] !== null) head[key] = day(data[key]);
  for (const key of ["draft", "noindex"]) if (data[key] === true) head[key] = true;
  if (data.heroAsset) head.heroAsset = true;
  return { ...head, words: content.split(/\s+/).filter(Boolean).length };
}

/** Splits a complete v2 pack into the part the Worker carries and the files beside it. */
export function servePublicContent(packed) {
  if (packed.encoding !== "partitioned-public-v2") throw new Error("Only a complete partitioned pack can be served");
  const files = new Map(), locales = {};
  for (const [locale, entry] of Object.entries(packed.locales)) {
    const heads = {};
    const partitions = entry.partitions.map((part) => {
      for (const [name, raw] of Object.entries(unpackContent(part.packed))) heads[name] = articleHead(raw);
      const bytes = Buffer.from(part.packed.data, "base64");
      const format = part.packed.encoding === "brotli-base64" ? "br" : "gz";
      // Not .bin, .txt or .html: Wrangler takes those for modules and packs them into the Worker.
      const asset = `/${ARTICLE_TEXT_DIRECTORY}/${locale}.${createHash("sha256").update(bytes).digest("hex").slice(0, 32)}.${format}.article`;
      files.set(asset, bytes);
      return { files: part.files, asset, compression: part.packed.encoding };
    });
    locales[locale] = { files: entry.files, partitions, heads: packContent(heads) };
  }
  return { served: { encoding: "served-public-v1", fields: packed.fields, core: packed.core, locales }, files };
}

/** Only the current texts are published. A page from the last release asks the last release's files. */
export function writeArticleText(root, files) {
  const directory = path.join(root, "public", ARTICLE_TEXT_DIRECTORY), keep = new Set([...files.keys()].map((asset) => path.basename(asset)));
  fs.mkdirSync(directory, { recursive: true });
  for (const [asset, bytes] of files) {
    const file = path.join(root, "public", asset);
    if (fs.existsSync(file) && fs.readFileSync(file).equals(bytes)) continue;
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, bytes);
    fs.renameSync(temporary, file);
  }
  for (const name of fs.readdirSync(directory)) if (!keep.has(name) && !name.endsWith(".tmp")) fs.rmSync(path.join(directory, name));
}

/** Before an upload: every text the Worker will ask for is there, whole, and nothing else is. */
export function assertArticleText(assetsRoot, packed) {
  const { files } = servePublicContent(packed), directory = path.join(assetsRoot, ARTICLE_TEXT_DIRECTORY);
  const present = fs.existsSync(directory) ? fs.readdirSync(directory).sort() : [];
  if (JSON.stringify(present) !== JSON.stringify([...files.keys()].map((asset) => path.basename(asset)).sort())) throw new Error("The published article texts don't match the content pack");
  let bytes = 0;
  for (const [asset, expected] of files) {
    if (!fs.readFileSync(path.join(assetsRoot, asset)).equals(expected)) throw new Error(`A published article text is damaged: ${asset}`);
    bytes += expected.length;
  }
  return { files: files.size, bytes };
}
