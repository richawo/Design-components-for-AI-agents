import { SiteLink as Link } from "@/components/site/site-link";
import { SiteI18n } from "@/components/site/site-i18n";
import { siteAlternates } from "@/lib/i18n/metadata";
import { serverI18n, siteCopy } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { CountUp } from "@/components/site/count-up";
import { Faq, faqJsonLd } from "@/components/site/faq";
import { PRICING_FAQ } from "@/lib/copy";
import { JsonLd } from "@/components/site/json-ld";
import { PricingPlans } from "@/components/site/pricing-plans";
import { LAUNCH_STEPS, planById, PLANS } from "@/lib/pricing";
import { stats } from "@/lib/registry";
import { absoluteUrl, site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Pricing: free and open source, or Pro once and for good",
  description:
    "Design for AI is free and MIT licensed. Pro adds showpiece components, Pro prompts and the private registry with one payment for life, for one person or a team of 10.",
  alternates: { canonical: "/pricing", languages: siteAlternates("/pricing") },
};

export default async function PricingPage({ params }: { params: Promise<{ locale?: string }> }) {

  const { locale = "en" } = await params;
  const { localize } = await serverI18n(locale);
  const s = stats();
  const prices = Object.fromEntries(PLANS.map((p) => [p.id, p.price]));
  return (
    localize(<SiteI18n inherit locale={locale} dictionary={await siteCopy(locale, "pricing")}><div className="relative isolate mx-auto max-w-[86rem] px-5 pb-28 sm:px-8">
      <div aria-hidden="true" className="site-light absolute -top-16 left-1/2 -z-10 h-[46rem] w-screen -translate-x-1/2 opacity-60 sm:opacity-70 [mask-image:linear-gradient(180deg,#000_30%,transparent)]" />
      <JsonLd
        data={[
          faqJsonLd(PRICING_FAQ),
          {
            "@context": "https://schema.org",
            "@type": "Product",
            name: "Design for AI Pro",
            description: site.description,
            brand: { "@type": "Brand", name: site.name },
            url: absoluteUrl("/pricing"),
            // Today's price moves with sales, so a cached page states the range it moves in.
            offers: {
              "@type": "AggregateOffer",
              lowPrice: LAUNCH_STEPS[0]["pro-lifetime"],
              highPrice: planById("team-lifetime")!.price,
              priceCurrency: "USD",
              availability: "https://schema.org/InStock",
              url: absoluteUrl("/pricing"),
            },
          },
        ]}
      />
      <section className="mx-auto max-w-3xl pb-8 pt-6 text-center sm:pb-14 sm:pt-16 lg:pt-24">
        <h1 className="site-in text-balance text-[clamp(2.5rem,1.5rem+4vw,4.5rem)] font-semibold leading-[0.98] tracking-[-0.055em] [--i:1]">
          Free to start. Pay once for the rest.
        </h1>
        <p className="site-in mx-auto mt-5 max-w-[54ch] text-balance text-[16px] sm:mt-6 leading-relaxed text-site-fg [--i:2]">
          <CountUp value={s.free} delay={0.3} /> components are free and always will be. Pro unlocks the other <CountUp value={s.pro} delay={0.35} />, their prompts and the private registry with one payment that covers every future release.
        </p>
      </section>

      <PricingPlans counts={s} prices={prices} />

      <p className="site-in mt-10 text-center text-[13px] text-site-fg-3 [--i:8]">Prices in USD · VAT where applicable · 14-day refunds · <Link href="/docs/terms" className="underline decoration-site-ink/20 underline-offset-4 transition-colors hover:text-site-fg">Terms</Link></p>

      <section className="mx-auto mt-28 grid max-w-6xl gap-12 lg:grid-cols-12">
        <div className="site-reveal lg:col-span-4">
          <p className="text-[13px] text-site-fg-3">FAQ</p>
          <h2 className="mt-4 text-[clamp(1.75rem,1.2rem+2vw,2.5rem)] font-semibold leading-[1.05] tracking-[-0.045em]">Questions, answered.</h2>
        </div>
        <div className="lg:col-span-8">
          <Faq locale={locale} items={PRICING_FAQ} />
        </div>
      </section>
    </div></SiteI18n>)
  );
}
