import type { PackedContent } from "./content-pack.mjs";
import type { PartitionedPublicContent } from "./public-content-partitions.mjs";
export const ARTICLE_TEXT_DIRECTORY: string;
export type ServedPublicContent = {
  encoding: "served-public-v1"; fields: string[]; core: PackedContent;
  locales: Record<string, { files: string[]; heads: PackedContent; partitions: { files: string[]; asset: string; compression: string }[] }>;
};
export function articleHead(raw: string): Record<string, unknown> & { words: number };
export function servePublicContent(packed: PackedContent | PartitionedPublicContent): { served: ServedPublicContent; files: Map<string, Buffer> };
export function writeArticleText(root: string, files: Map<string, Buffer>): void;
export function assertArticleText(assetsRoot: string, packed: PackedContent | PartitionedPublicContent): { files: number; bytes: number };
