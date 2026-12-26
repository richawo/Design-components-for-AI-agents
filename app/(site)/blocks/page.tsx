import { SiteI18n } from "@/components/site/site-i18n";
import { siteAlternates } from "@/lib/i18n/metadata";
import { serverI18n, siteCopy } from "@/lib/i18n/server";
import { SiteLink as Link } from "@/components/site/site-link";
import type { Metadata } from "next";
import { ComponentCard, cardEntrance } from "@/components/site/component-card";
import { JsonLd } from "@/components/site/json-ld";
import { ProPrice } from "@/components/site/sale";
import { ScrollRow } from "@/components/site/scroll-row";
import { allBlocks, getComponent, toCard } from "@/lib/registry";
import { BLOCK_COLLECTIONS } from "@/lib/block-collections.mjs";
import { cataloguePath } from "@/lib/catalogue-path";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "React blocks and full screens for internal tools",
  description:
    "Whole React screens and working flows for company software: inbox, team chat, approvals, admin, retention, purchase and cancellation, imports, two-factor and more.",
  alternates: { canonical: "/blocks", languages: siteAlternates("/blocks"), types: { "text/markdown": "/blocks.md" } },
};

export default async function BlocksPage({ params }: { params: Promise<{ locale?: string }> }) {
  const { locale = "en" } = await params;
  const { localize } = await serverI18n(locale);
  const blocks = allBlocks();
  const screens = blocks.filter((block) => block.blockType === "screen");
  const apps = blocks.filter((block) => block.blockType === "app");
  const pages = blocks.filter((block) => block.blockType !== "screen" && block.blockType !== "app");
  const flows = BLOCK_COLLECTIONS.map((group) => ({ ...group, entries: group.slugs.flatMap((slug) => getComponent(slug) ?? []) }));
  const listed = [...screens, ...apps, ...flows.flatMap((group) => group.entries), ...pages];
  const contents = [{ id: "screens", title: "Screens" }, ...(apps.length ? [{ id: "apps", title: "Phone and tablet" }] : []), ...flows, { id: "pages", title: "More whole pages" }];

  return (
    localize(<SiteI18n inherit locale={locale} dictionary={await siteCopy(locale, "cards", listed.map((entry) => entry.name))}><div className="mx-auto max-w-[86rem] px-5 pb-28 sm:px-8">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Design for AI blocks",
          url: absoluteUrl("/blocks"),
          mainEntity: {
            "@type": "ItemList",
            numberOfItems: listed.length,
            itemListElement: listed.map((entry, index) => ({ "@type": "ListItem", position: index + 1, name: entry.name, url: absoluteUrl(cataloguePath(entry)) })),
          },
        }}
      />
      <header className="pb-10 pt-14 lg:pb-12 lg:pt-20">
        <h1 className="site-in text-[clamp(2.75rem,1.9rem+3.6vw,5rem)] font-semibold leading-[0.98] tracking-[-0.055em]"><span className="block">Whole screens.</span> <span className="block">Working flows.</span></h1>
        <p className="site-in mt-6 max-w-[56ch] text-[17px] leading-[1.6] text-site-fg-2 [--i:1]">The tools that companies build for themselves: the inbox, the approvals, the admin area, the import that has to be right. Each one works end to end, with undo, keyboard shortcuts and a phone layout. Connect your data and it’s yours.</p>
        <div className="site-in mt-8 flex flex-wrap gap-3 [--i:2]">
          <Link href="/pricing" className="site-btn site-btn-primary h-12 px-6 text-[15px]"><span>Get Pro</span> <ProPrice was /></Link>
          <Link href="/components" className="site-btn site-btn-secondary h-12 px-6 text-[15px]">Browse components</Link>
        </div>
      </header>
      <ScrollRow label="On this page">
        {contents.map((group) => <a key={group.id} href={`#${group.id}`} className="site-btn site-btn-secondary h-9 shrink-0 px-4 text-[13.5px]">{group.title}</a>)}
      </ScrollRow>

      <section id="screens" aria-labelledby="screens-title" className="scroll-mt-24 pt-12 lg:pt-16">
        <GroupHead id="screens-title" title="Screens">Open one and use it. Every button does something.</GroupHead>
        <div className="mt-8 grid gap-x-5 gap-y-10 md:grid-cols-2">
          {screens.map((entry, index) => {
            const wide = index === 0 && screens.length % 2 === 1, entrance = cardEntrance(index, 3);
            return <div key={entry.slug} className={`${entrance.className} ${wide ? "md:col-span-2" : ""}`} style={entrance.style}><ComponentCard c={toCard(entry)} priority={index === 0} imageSizes={wide ? "(min-width: 1440px) 1310px, 100vw" : "(min-width: 1440px) 645px, (min-width: 768px) 50vw, 100vw"} /></div>;
          })}
        </div>
      </section>

      {apps.length > 0 && (
        <section id="apps" aria-labelledby="apps-title" className="scroll-mt-24 pt-20 lg:pt-28">
          <GroupHead id="apps-title" title="Phone and tablet apps">Whole apps in React Native, for iOS and Android. On a tablet the list and what it opens stand side by side, and turning it over changes the layout again.</GroupHead>
          <div className="mt-8 grid gap-x-5 gap-y-10 md:grid-cols-2">
            {apps.map((entry, index) => {
              const wide = index === 0 && apps.length % 2 === 1;
              return <div key={entry.slug} className={`site-reveal ${wide ? "md:col-span-2" : ""}`}><ComponentCard c={toCard(entry)} imageSizes={wide ? "(min-width: 1440px) 1310px, 100vw" : "(min-width: 1440px) 645px, (min-width: 768px) 50vw, 100vw"} /></div>;
            })}
          </div>
        </section>
      )}

      {flows.map((group) => (
        <section key={group.id} id={group.id} aria-labelledby={`${group.id}-title`} className="scroll-mt-24 pt-20 lg:pt-28">
          <GroupHead id={`${group.id}-title`} title={group.title}>{group.description}</GroupHead>
          <CardGrid entries={group.entries} />
        </section>
      ))}

      <section id="pages" aria-labelledby="pages-title" className="scroll-mt-24 pt-20 lg:pt-28">
        <GroupHead id="pages-title" title="More whole pages">Dashboards, reports and a landing page, put together from components in the library.</GroupHead>
        <CardGrid entries={pages} />
      </section>
    </div></SiteI18n>)
  );
}

function GroupHead({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <div className="site-reveal">
      <h2 id={id} className="text-[clamp(1.75rem,1.4rem+1.4vw,2.5rem)] font-semibold leading-[1.05] tracking-[-0.045em]">{title}</h2>
      <p className="mt-3 max-w-[60ch] text-[16px] leading-[1.55] text-site-fg-2">{children}</p>
    </div>
  );
}

function CardGrid({ entries }: { entries: ReturnType<typeof allBlocks> }) {
  return (
    <div className="mt-8 grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
      {entries.map((entry) => <div key={entry.slug} className="site-reveal"><ComponentCard c={toCard(entry)} imageSizes="(min-width: 1440px) 425px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" /></div>)}
    </div>
  );
}
