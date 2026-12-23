"use client";

import { useEffect, useSyncExternalStore } from "react";
import { SiteLink as Link } from "@/components/site/site-link";
import { useSiteI18n } from "@/components/site/site-i18n";
import { licenceSeen, onLicenceSeen } from "@/lib/pro-source-client";
import { rememberWanted } from "@/lib/wanted-component";
import { LaunchNote, ProPrice } from "./sale";
import { track } from "@/lib/analytics/client";

/** Pricing link that remembers which component the visitor wants. */
export function ProLink({ slug, surface, className = "", children }: { slug: string; surface: "header" | "controls"; className?: string; children: React.ReactNode }) {
  return (
    <Link href={`/pricing?ref=${slug}`} onClick={() => track("pro_offer_clicked", { surface, component: slug })} className={className}>
      {children}
    </Link>
  );
}

/** The Pro half of a component's header: what it costs and what comes with it. */
export function ProOffer({ slug, name, others }: { slug: string; name: string; others: number }) {
  const { localize } = useSiteI18n();
  const licensed = useSyncExternalStore(onLicenceSeen, licenceSeen, () => false);
  useEffect(() => rememberWanted({ slug, name }), [slug, name]);
  return localize(
    <div className="flex flex-col items-start gap-2.5 lg:items-end">
      {licensed ? (
        <a href="#source" className="site-btn site-btn-primary h-11 px-6 text-[14px]">Get the source</a>
      ) : (
        <ProLink slug={slug} surface="header" className="site-btn site-btn-primary h-11 gap-2 px-6 text-[14px]">
          <span>Get Pro</span>
          <span className="opacity-60"><ProPrice /> <span>once</span></span>
        </ProLink>
      )}
      <p className="text-[13px] text-site-fg-3">{licensed ? "Included in your licence" : `This and ${others} more, yours for good`}</p>
      {!licensed && <LaunchNote className="-mt-1.5 text-[13px] text-site-fg-3" />}
    </div>,
  );
}
