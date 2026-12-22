import { SiteLink as Link } from "@/components/site/site-link";
import { cataloguePath, BLOCK_LABELS } from "@/lib/catalogue-path";
import type { CSSProperties } from "react";
import { CATEGORIES } from "@/lib/registry-types";
import type { CardData } from "@/lib/registry";
import { CardMedia } from "./card-media";
import { SiteText } from "./site-i18n";

/** Cards that can be on screen at first paint. They arrive with the page; the rest reveal on scroll. */
export const FIRST_VIEW_CARDS = 6;

/** Entrance for the card at `index` in a grid, its stagger continuing from `step` (the blocks above it). */
export function cardEntrance(index: number, step: number): { className: string; style?: CSSProperties } {
  if (index >= FIRST_VIEW_CARDS) return { className: "site-reveal" };
  return { className: "site-in", style: { "--i": index + step } as CSSProperties };
}

const CHIP = "inline-flex h-[22px] items-center rounded-full px-2.5 text-[12px] font-medium tracking-[-0.01em]";

/** Small quiet label. */
export function Chip({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <span className={`${CHIP} bg-site-ink/[0.06] text-site-fg-2 ${className}`}><SiteText>{children}</SiteText></span>;
}

export function TierBadge({ tier, className = "" }: { tier: "free" | "pro"; className?: string }) {
  return tier === "pro" ? (
    <span className={`${CHIP} site-pro ${className}`}>Pro</span>
  ) : (
    <Chip className={className}>Free</Chip>
  );
}

export function ComponentCard({ c, priority = false, imageSizes = "100vw" }: { c: CardData; priority?: boolean; imageSizes?: string }) {
  return (
    <Link
      href={cataloguePath(c)}
      className="component-card group relative flex w-full flex-col rounded-[22px] transition-[scale] duration-200 ease-site focus-visible:outline-offset-4 active:scale-[0.985] motion-reduce:!scale-100 active:duration-75"
    >
      <div className="card-stage relative aspect-[16/10] overflow-hidden rounded-[22px]">
        <CardMedia tier={c.tier} name={c.name} thumb={c.thumb} srcSet={c.thumbSrcSet} sizes={imageSizes} video={c.video} focus={c.focus} styleFocus={c.styleFocus} platform={c.platform} priority={priority} stylePreviews={c.stylePreviews} styleMedia={c.styleMedia} daylight={c.daylight} />
      </div>
      <div className="flex items-start justify-between gap-3 px-1.5 pb-1 pt-3.5">
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-medium tracking-[-0.015em] text-site-fg">{c.name}</h3>
          <p className="mt-0.5 truncate text-[13px] text-site-fg-3">
            {c.kind === "block" && c.blockType ? BLOCK_LABELS[c.blockType] : CATEGORIES[c.category].label}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 pt-px">
          {c.platform === "mobile" && <Chip>Native</Chip>}
          <TierBadge tier={c.tier} />
        </div>
      </div>
    </Link>
  );
}
