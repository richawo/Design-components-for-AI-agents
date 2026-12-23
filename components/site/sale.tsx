"use client";

import { ArrowRight } from "lucide-react";
import { SiteLink as Link } from "./site-link";
import { useSiteI18n } from "./site-i18n";
import { planById } from "@/lib/pricing";
import type { ReactNode } from "react";
import { useSale } from "@/lib/use-sale";
import { track } from "@/lib/analytics/client";

const list = planById("pro-lifetime")!.price;

/** What Pro costs now. Holds its place, unseen, until the server has said. */
export function ProPrice({ was = false, className = "" }: { /** Show the full price struck through beside it. */ was?: boolean; className?: string }) {
  const sale = useSale();
  const price = sale?.prices["pro-lifetime"];
  return (
    <span className={`whitespace-nowrap tabular-nums transition-opacity duration-300 ${sale ? "" : "opacity-0"} ${className}`} aria-hidden={sale ? undefined : true}>
      {was && price !== undefined && price < list && <><s className="font-normal opacity-45">{`$${list}`}</s>{" "}</>}
      {`$${price ?? 49}`}
    </span>
  );
}

/** A sentence that ends in the price, so it waits for one. */
export function PriceLine({ children, className = "" }: { children: ReactNode; className?: string }) {
  const known = useSale() !== null;
  return <p className={className}><span className={`transition-opacity duration-300 ${known ? "" : "opacity-0"}`} aria-hidden={known ? undefined : true}>{children} <ProPrice was className="font-semibold text-site-fg" /></span></p>;
}

/** One line on what happens to the price next. Says nothing once the launch is over. */
export function LaunchNote({ plan = "pro-lifetime", className = "" }: { plan?: "pro-lifetime" | "team-lifetime"; className?: string }) {
  const { localize } = useSiteI18n();
  const launch = useSale()?.launch;
  return localize(
    <p className={`min-h-[1lh] transition-opacity duration-300 ${launch ? "" : "opacity-0"} ${className}`}>
      {launch && <><span>{launch.left === 1 ? "Last one at this price." : launch.left === launch.of ? `For the first ${launch.of} buyers.` : `${launch.left} of ${launch.of} left at this price.`}</span>{" "}<span>{`Then $${launch.next[plan]}.`}</span></>}
    </p>,
  );
}

/** Above the header on every page: it's one payment, and what it is today. */
export function SaleBar({ total }: { total: number }) {
  const { localize } = useSiteI18n();
  const sale = useSale();
  const launch = sale?.launch;
  return localize(
    <Link href="/pricing" onClick={() => track("sale_bar_clicked", { price: sale?.prices["pro-lifetime"] ?? null, left: launch?.left ?? null })} className="group relative z-[51] flex h-11 items-center justify-center gap-x-2.5 overflow-hidden whitespace-nowrap bg-(--site-sale) px-4 text-[14px] tracking-[-0.01em] text-white focus-visible:-outline-offset-4">
      <span className="font-medium max-sm:hidden">{`All ${total} components, one payment`}</span><span className="font-medium sm:hidden">One payment</span>
      <span className={`flex items-center gap-x-2.5 transition-opacity duration-300 ${sale ? "" : "opacity-0"}`}>
        <ProPrice was className="font-semibold" />
        {launch && <span className="opacity-70">{launch.left === 1 ? "last one at this price" : launch.left === launch.of ? `first ${launch.of} buyers` : `${launch.left} left at this price`}</span>}
      </span>
      <ArrowRight className="size-4 shrink-0 transition-transform duration-200 ease-site group-hover:translate-x-0.5 rtl:-scale-x-100 motion-reduce:!translate-none" strokeWidth={1.75} aria-hidden="true" />
    </Link>,
  );
}
