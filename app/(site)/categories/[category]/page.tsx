import { SiteI18n } from "@/components/site/site-i18n";
import { siteAlternates } from "@/lib/i18n/metadata";
import { serverI18n, siteCopy } from "@/lib/i18n/server";
import { SiteLink as Link } from "@/components/site/site-link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cardEntrance, ComponentCard, FIRST_VIEW_CARDS } from "@/components/site/component-card";
import { CountUp } from "@/components/site/count-up";
import { JsonLd } from "@/components/site/json-ld";
import { allBlocks, categoriesWithCounts, componentsIn, toCard } from "@/lib/registry";
import { CATEGORIES, type Category } from "@/lib/registry-types";
import { absoluteUrl } from "@/lib/site";

export const dynamicParams = false;

export function generateStaticParams() {
  return categoriesWithCounts().map((c) => ({ category: c.key }));
}

const isCategory = (c: string): c is Category => c in CATEGORIES;

export async function generateMetadata({ params }: { params: Promise<{ category: string; locale?: string }> }): Promise<Metadata> {
  const { category } = await params;
  if (!isCategory(category)) return {};
  const c = CATEGORIES[category];
  const n = componentsIn(category).length;
  const stack = category === "mobile" ? "React Native" : "React and Tailwind";
  return {
    title: `${n} ${c.label.toLowerCase()} components for ${stack}, with AI prompts`,
    description: `${c.blurb} ${n} ${c.noun} components for ${stack}, each with code, a prompt and a JSON prompt for AI agents.`,
    alternates: { canonical: `/categories/${category}`, languages: siteAlternates(`/categories/${category}`) },
  };
}

export default async function CategoryPage({ params }: { params: Promise<{ category: string; locale?: string }> }) {

  const { category, locale = "en" } = await params;
  const { localize } = await serverI18n(locale);
  if (!isCategory(category)) notFound();
  const c = CATEGORIES[category];
  const items = componentsIn(category);
  if (!items.length) notFound();
  // Whole native apps live with the blocks, but this is where someone building for a phone looks first.
  const apps = category === "mobile" ? allBlocks().filter((entry) => entry.blockType === "app") : [];
  const others = categoriesWithCounts().filter((x) => x.key !== category);
  return (
    localize(<SiteI18n inherit locale={locale} dictionary={await siteCopy(locale, "cards", [...apps, ...items].map(item => item.name))}><div className="mx-auto max-w-[80rem] px-5 pb-28 sm:px-8">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: `${c.label} components`,
          url: absoluteUrl(`/categories/${category}`),
          mainEntity: {
            "@type": "ItemList",
            itemListElement: [...apps, ...items].map((e, i) => ({ "@type": "ListItem", position: i + 1, url: absoluteUrl(`/${e.blockType ? "blocks" : "components"}/${e.slug}`), name: e.name })),
          },
        }}
      />
      <nav aria-label="Breadcrumb" className="site-in pt-10 text-[13px] text-site-fg-3">
        <ol className="flex flex-wrap items-center gap-2">
          <li>
            <Link href="/components" className="rounded-sm transition-colors duration-150 hover:text-site-fg">
              Components
            </Link>
          </li>
          <li aria-hidden="true" className="opacity-60">
            /
          </li>
          <li aria-current="page" className="text-site-fg-2">
            {c.label}
          </li>
        </ol>
      </nav>
      <section className="grid gap-6 pb-12 pt-6 lg:grid-cols-12 lg:items-end lg:pb-14">
        <h1 className="site-in text-[clamp(2.25rem,1.4rem+3.4vw,4rem)] font-semibold leading-[1] tracking-[-0.05em] [--i:1] lg:col-span-7">
          <span className="site-silver-text">{c.label}</span>
          <CountUp value={apps.length + items.length} pad={2} delay={0.3} className="ml-3 align-top font-mono text-sm font-normal tracking-normal text-site-fg-3" />
        </h1>
        <p className="site-in max-w-[48ch] text-[16px] leading-relaxed text-site-fg-2 [--i:2] lg:col-span-5">
          {c.blurb} Every {c.noun} comes with its code, a prompt and a JSON prompt.
        </p>
      </section>
      {apps.length > 0 && (
        <section aria-labelledby="apps-title" className="pb-16">
          <h2 id="apps-title" className="text-[clamp(1.4rem,1.2rem+0.8vw,1.9rem)] font-semibold tracking-[-0.035em]">Whole apps</h2>
          <p className="mt-2 max-w-[56ch] text-[15px] leading-relaxed text-site-fg-2">One file each, laid out for a phone, a tablet and a tablet on its side.</p>
          <div className="mt-6 grid gap-x-5 gap-y-8 md:grid-cols-2">
            {apps.map((e, i) => <div key={e.slug} className="flex"><ComponentCard c={toCard(e)} priority={i < 2} imageSizes="(min-width: 1280px) 600px, (min-width: 768px) 50vw, 100vw" /></div>)}
          </div>
          <h2 className="mt-16 text-[clamp(1.4rem,1.2rem+0.8vw,1.9rem)] font-semibold tracking-[-0.035em]">Screens and parts</h2>
        </section>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((e, i) => {
          const entrance = cardEntrance(i, 3);
          return (
            <div key={e.slug} className={`flex ${entrance.className}`} style={entrance.style}>
              <ComponentCard c={toCard(e)} priority={!apps.length && i < FIRST_VIEW_CARDS} />
            </div>
          );
        })}
      </div>
      <section className="site-reveal mt-20 border-t border-site-ink/[0.07] pt-10">
        <h2 className="text-[13px] text-site-fg-3">Other categories</h2>
        <ul className="mt-5 flex flex-wrap gap-2">
          {others.map((o) => (
            <li key={o.key}>
              <Link href={`/categories/${o.key}`} className="site-btn site-btn-secondary h-9 gap-2 px-4 text-[13px] font-normal text-site-fg-2 hover:text-site-fg">
                {o.label} <span className="font-mono text-[10px] tabular-nums text-site-fg-3">{o.count}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div></SiteI18n>)
  );
}
