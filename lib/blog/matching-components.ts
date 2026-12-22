import { individualComponents, toCard, type CardData } from "@/lib/registry";
import type { RegistryEntry } from "@/lib/registry-types";

/** The tallest preview, in pixels, that still reads as part of an article. */
const LIVE_HEIGHT = 720;
/** Words that appear in most guides and say nothing about which component suits one. */
const COMMON = new Set("a an and the for with to of in on how what why your you vs or best guide react components component ui design tailwind css shadcn ai agent agents coding code build using use make app apps web alternatives library libraries free pro 2026 2027 dev com next js nextjs native".split(" "));
const words = (text: string) => new Set(text.toLowerCase().split(/[^a-z0-9]+/).flatMap((word) => (word.length < 3 || COMMON.has(word) ? [] : [word, word.replace(/(?:ies)$/, "y").replace(/s$/, "")])));

/**
 * Three components to try from an article: the closest matches to its subject.
 * The first is free and runs live in the article, so it must be a web component
 * that fits a reading column. Guides about the library in general get the flagships.
 */
export function matchingComponents(sourceSlug: string, exclude?: string): { live: RegistryEntry | null; cards: CardData[] } {
  const subject = words(sourceSlug);
  const ranked = individualComponents().filter((entry) => entry.slug !== exclude).map((entry, order) => {
    const name = words(`${entry.slug} ${entry.name}`), topics = words(`${entry.category} ${entry.tags.join(" ")}`);
    let score = 0;
    for (const word of subject) score += name.has(word) ? 3 : topics.has(word) ? 2 : 0;
    return { entry, order, score };
  }).sort((a, b) => b.score - a.score || a.order - b.order);
  const free = ranked.filter(({ entry }) => entry.tier === "free");
  const live = free.find(({ entry }) => entry.platform === "web" && entry.hasSource && entry.previewHeight <= LIVE_HEIGHT)?.entry ?? null;
  const next = free.filter(({ entry }) => entry !== live).slice(0, 1);
  const pro = ranked.filter(({ entry }) => entry.tier === "pro").slice(0, 1);
  return { live, cards: [...next, ...pro].map(({ entry }) => toCard(entry)) };
}
