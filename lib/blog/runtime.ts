import "server-only";
import { cache } from "react";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import packed from "@/registry/__generated__/content-served.json";
import productionPacked from "@design-yaps/public-content-runtime";
import { unpackContent, type PackedContent } from "../../scripts/lib/content-pack.mjs";
import { LOCALES, localeByCode } from "./locales.mjs";

export type BlogConfig = {
  title: string; seoTitle?: string; description: string; seoDescription?: string; heading: string; intro: string;
  author: { name: string; type: "Person" | "Organization"; url: string; bio: string; sameAs?: string[] };
  categories: Record<string, { name: string; description: string; seoTitle?: string; seoDescription?: string }>;
  cta: { heading: string; body: string };
};
export type BlogBundle = {
  docs: Record<string, string>;
  config?: BlogConfig; localizedConfig?: Record<string, BlogConfig>;
  ui?: Record<string, Record<string, string>>;
  blogImages?: Record<string, { width: number; height: number }>;
};
/** An article's front matter, as lists, feeds and sitemaps show it. */
export type ArticleHead = Partial<Record<"slug" | "sourceSlug" | "title" | "seoTitle" | "description" | "seoDescription" | "excerpt" | "category" | "categoryKey" | "author" | "keywords" | "heroImage" | "heroImageAlt" | "date" | "dateModified", string>> & { draft?: true; noindex?: true; heroAsset?: true; words: number };
type Partition = { files: string[]; asset: string; compression: PackedContent["encoding"] };
type Served = { core: PackedContent; locales: Record<string, { files: string[]; heads: PackedContent; partitions: Partition[] }> };

// The Worker carries front matter only. Each text is in a static file beside it,
// because the texts alone would take a third of what a Worker may hold.
const SERVED = (process.env.NODE_ENV === "production" ? productionPacked : packed) as Served;
export const BLOG_DATA = unpackContent(SERVED.core) as BlogBundle;
const edition = (locale: string) => Object.hasOwn(SERVED.locales, locale) ? SERVED.locales[locale] : undefined;
export const articleFiles = (locale = "en") => edition(locale)?.files ?? [];
export const articleHeads = (locale = "en"): Record<string, ArticleHead> => { const found = edition(locale); return found ? unpackContent(found.heads) as Record<string, ArticleHead> : {}; };

async function readPartition({ asset, compression }: Partition) {
  let assets: { fetch: typeof fetch } | undefined;
  try { assets = (getCloudflareContext().env as unknown as { ASSETS?: { fetch: typeof fetch } }).ASSETS; } catch { /* A Node build or dev server reads the same file from disk. */ }
  let bytes: Uint8Array;
  if (assets) {
    const response = await assets.fetch(new Request(`https://design.yaps.ai${asset}`));
    if (!response.ok) throw new Error(`Missing article text: ${asset}`);
    bytes = new Uint8Array(await response.arrayBuffer());
  } else {
    const { readFile } = await import("node:fs/promises");
    bytes = await readFile(`${process.cwd()}/public${asset}`);
  }
  return unpackContent({ encoding: compression, data: Buffer.from(bytes).toString("base64") }) as Record<string, string>;
}
// One request reads a partition once. Between requests, keep the last two (each
// below 2 MiB): an article can need its own edition and the English one. Only
// finished text is kept, because a Worker can't wait on another request's fetch.
const recent = new Map<string, Record<string, string>>();
const partitionText = cache(async (locale: string, index: number) => {
  const partition = SERVED.locales[locale].partitions[index];
  const files = recent.get(partition.asset) ?? await readPartition(partition);
  recent.delete(partition.asset);
  recent.set(partition.asset, files);
  if (recent.size > 2) recent.delete(recent.keys().next().value!);
  return files;
});
/** The whole Markdown file, front matter included. */
export async function articleText(file: string, locale = "en") {
  const index = edition(locale)?.partitions.findIndex((part) => part.files.includes(file)) ?? -1;
  return index < 0 ? null : (await partitionText(locale, index))[file] ?? null;
}
export const blogConfig = (locale = "en") => (locale === "en" ? BLOG_DATA.config : BLOG_DATA.localizedConfig?.[locale]) ?? BLOG_DATA.config;
export const blogUI = (locale = "en") => BLOG_DATA.ui?.[locale] ?? {};
export const blogText = (text: string, locale = "en") => blogUI(locale)[text] ?? text;
// Edition manifests are immutable. SEO calls this for every reciprocal
// alternate; enumerate the lazy file descriptors once, then return a snapshot.
const availableBlogLocales = LOCALES.filter((locale) => articleFiles(locale.code).length > 0);
export const blogLocales = () => [...availableBlogLocales];
export const localePrefix = (locale = "en") => locale === "en" ? "" : `/${locale}`;
export const blogPath = (locale = "en", slug?: string) => `${localePrefix(locale)}/blog${slug ? `/${slug}` : ""}`;
export const blogFeedPath = (locale = "en") => `${blogPath(locale)}/rss.xml`;
export const validBlogLocale = (locale: string) => !!localeByCode(locale) && blogLocales().some((l) => l.code === locale);
