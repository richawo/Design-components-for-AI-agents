import { SiteI18n } from "@/components/site/site-i18n";
import { siteAlternates } from "@/lib/i18n/metadata";
import { formatLocale } from "@/lib/i18n/routing";
import { serverI18n, siteCopy } from "@/lib/i18n/server";
import { SiteLink as Link } from "@/components/site/site-link";
import type { Metadata } from "next";
import { ComponentCard } from "@/components/site/component-card";
import { HeroStage } from "@/components/site/hero-stage";
import { HomeCatalogue } from "@/components/site/home-catalogue";
import { CopyButton } from "@/components/site/copy-button";
import { Faq, faqJsonLd } from "@/components/site/faq";
import { HOME_FAQ } from "@/lib/copy";
import { JsonLd } from "@/components/site/json-ld";
import { LaunchNote, ProPrice } from "@/components/site/sale";
import { getComponent, stats, toCard } from "@/lib/registry";
import { SCREEN_ORDER } from "@/lib/block-collections.mjs";
import { absoluteUrl, site } from "@/lib/site";
import totals from "@/registry/__generated__/totals.json";
import { homeFeature, showcaseCollections } from "@/lib/showcase-collections.mjs";

export const metadata: Metadata = {
  title: { absolute: "Design for AI: design components for AI agents" },
  description: site.description,
  alternates: { canonical: "/", languages: siteAlternates("/") },
};

function cardsFor(slugs: string[]) {
  return slugs.flatMap((slug) => {
    const entry = getComponent(slug);
    if (!entry) return [];
    const card = toCard(entry);
    return card.thumb ? [card] : [];
  });
}

export default async function HomePage({ params }: { params: Promise<{ locale?: string }> }) {

  const { locale = "en" } = await params;
  const { localize } = await serverI18n(locale);
  const s = stats();
  const collections = showcaseCollections.map((collection) => ({ ...collection, cards: cardsFor(collection.slugs) }));
  const featured = cardsFor(homeFeature);
  const screens = cardsFor(SCREEN_ORDER).slice(0, 4);
  const install = `npx shadcn@latest add ${site.url}/r/glass-control-panel.json`;
  const mcp = `claude mcp add --transport http design-for-ai ${site.url}/mcp`;

  return localize(<SiteI18n inherit locale={locale} dictionary={await siteCopy(locale, "home", [...collections.flatMap(group => group.cards.map(card => card.name)), ...featured.map(card => card.name), ...screens.map(card => card.name)])}><>
    <JsonLd data={[
      { "@context": "https://schema.org", "@type": "WebSite", name: site.name, url: site.url, description: site.description, potentialAction: { "@type": "SearchAction", target: `${absoluteUrl("/components")}?q={query}`, "query-input": "required name=query" } },
      { "@context": "https://schema.org", "@type": "Organization", name: site.name, url: site.url, logo: absoluteUrl("/icon.svg"), sameAs: [site.github] },
      faqJsonLd(HOME_FAQ),
    ]} />

    <HeroStage>
      <h1 id="home-title" className="site-in text-[clamp(2.9rem,6.4vw,5.6rem)] font-semibold leading-[0.96] tracking-[-0.058em] text-site-fg">The beautiful part is already built.</h1>
      <p className="site-in mt-6 max-w-[31rem] text-[17px] leading-[1.55] tracking-[-0.012em] text-site-lit sm:text-[18px] [--i:1]">{s.total} React and native components with the motion, states and small details already worked out. Your agent installs them. You keep your tokens, and the time.</p>
      <div className="site-in mt-8 flex flex-wrap items-center gap-3 [--i:2]">
        <Link href="/pricing" className="site-btn site-btn-primary h-[52px] px-7 text-[16px]"><span>Get Pro</span> <ProPrice was /></Link>
        <Link href="/components" className="site-btn site-btn-secondary h-[52px] px-6 text-[16px]">Explore the library</Link>
      </div>
      <div className="site-in mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px] text-site-lit [--i:3]"><Link href="/docs/agents" className="rounded-sm font-medium text-site-fg underline decoration-site-ink/25 underline-offset-4 transition-colors hover:decoration-site-ink/60">Set up your agent</Link><LaunchNote /></div>
    </HeroStage>

    {featured.length > 0 && <section aria-labelledby="new-title" className="mx-auto max-w-[86rem] px-5 pt-20 sm:px-8 lg:pt-28">
      <SectionHead id="new-title" title="Every detail, already argued over." href="/components" action="See everything">Springs that keep your velocity. Text that never stretches. Loading, empty and failed states that someone cared about. This is the newest work.</SectionHead>
      <div className="mt-10 grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-6 lg:mt-14">
        {featured.map((card, index) => <div key={card.slug} className={`site-reveal ${index % 5 < 2 ? "lg:col-span-3" : "lg:col-span-2"}`}><ComponentCard c={card} imageSizes={index % 5 < 2 ? "(min-width: 1440px) 660px, (min-width: 640px) 50vw, 100vw" : "(min-width: 1440px) 430px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"} /></div>)}
      </div>
    </section>}

    {screens.length > 0 && <section aria-labelledby="screens-title" className="mx-auto max-w-[86rem] px-5 pt-24 sm:px-8 lg:pt-36">
      <SectionHead id="screens-title" title="Whole screens, too." href="/blocks" action="See screens and flows">The inbox, the approvals, the admin area. Internal tools that already work, with undo, keyboard shortcuts and a phone layout.</SectionHead>
      <div className="mt-10 grid gap-x-5 gap-y-9 md:grid-cols-2 lg:mt-14">{screens.map((card) => <div key={card.slug} className="site-reveal"><ComponentCard c={card} imageSizes="(min-width: 1440px) 645px, (min-width: 768px) 50vw, 100vw" /></div>)}</div>
    </section>}

    <section aria-labelledby="saved-title" className="mx-auto max-w-[86rem] px-5 py-24 sm:px-8 lg:py-36">
      <h2 id="saved-title" className="site-reveal max-w-[19ch] text-[clamp(2.3rem,5vw,4.5rem)] font-semibold leading-[1] tracking-[-0.052em]">Spend your tokens on what only you can build.</h2>
      <dl className="mt-12 grid gap-10 sm:grid-cols-3 lg:mt-16">
        {[
          { figure: `${Math.floor(totals.tokens / 100_000) / 10}M`, label: "tokens of finished source, by our estimate, that your agent doesn't have to write" },
          { figure: totals.lines.toLocaleString(formatLocale(locale === "en" ? "en-GB" : locale)), label: "lines of React and React Native, each component in one readable file" },
          { figure: "3", label: "ways into every component: the code, a design prompt and a JSON brief" },
        ].map((item) => <div key={item.label} className="site-reveal border-t border-site-ink/10 pt-6"><dd className="text-[clamp(2.6rem,4.6vw,4rem)] font-semibold leading-none tabular-nums tracking-[-0.05em]">{item.figure}</dd><dt className="mt-4 max-w-[30ch] text-[15px] leading-relaxed text-site-fg-2">{item.label}</dt></div>)}
      </dl>
    </section>

    <section aria-label="More from the library" className="pb-24 lg:pb-32">
      <HomeCatalogue groups={collections} />
    </section>

    <section aria-labelledby="agent-title" className="mx-auto max-w-[86rem] px-5 pb-24 sm:px-8 lg:pb-32">
      <div className="site-reveal card-stage relative grid gap-10 overflow-hidden rounded-[32px] p-7 sm:p-12 lg:grid-cols-2 lg:items-center lg:gap-16 lg:p-16">
        <div>
          <h2 id="agent-title" className="text-[clamp(2rem,3.6vw,3.25rem)] font-semibold leading-[1.04] tracking-[-0.048em]">Ask for it by name.</h2>
          <p className="mt-5 max-w-[42ch] text-[17px] leading-[1.6] text-site-fg-2">Connect the library once. Your agent finds the right component, installs the source and adapts it to your brand. Works with Claude Code, Cursor, Codex and any MCP client.</p>
          <Link href="/docs/agents" className="site-btn site-btn-secondary mt-8 h-[52px] px-7 text-[16px]">Set up your agent</Link>
        </div>
        <div className="grid min-w-0 gap-3">
          <Command title="Connect your agent" text={mcp} label="Copy" />
          <Command title="Or install one yourself" text={install} label="Copy" />
        </div>
      </div>
    </section>

    <section aria-labelledby="pro-title" className="mx-auto max-w-[86rem] px-5 pb-24 sm:px-8 lg:pb-32">
      <div className="site-reveal site-light relative isolate overflow-hidden rounded-[32px] px-7 py-16 text-center sm:px-12 lg:py-28">
        <h2 id="pro-title" className="mx-auto max-w-[16ch] text-[clamp(2.3rem,5vw,4.5rem)] font-semibold leading-[1] tracking-[-0.052em] text-site-fg">One payment. Every component. For good.</h2>
        <p className="mx-auto mt-6 max-w-[44ch] text-[17px] leading-[1.6] text-site-lit">No subscription. Every Pro component, its prompts and everything we add next. Or start with {s.free} free ones.</p>
        <LaunchNote className="mt-6 text-[15px] text-site-lit" />
        <div className="mt-9 flex flex-wrap justify-center gap-3"><Link href="/pricing" className="site-btn site-btn-primary h-[52px] px-7 text-[16px]"><span>Get Pro</span> <ProPrice was /></Link><Link href="/components?tier=free" className="site-btn site-btn-secondary h-[52px] px-6 text-[16px]">Start free</Link></div>
      </div>
    </section>

    <section className="mx-auto grid max-w-[86rem] gap-8 px-5 pb-28 sm:px-8 lg:grid-cols-[1fr_1.7fr] lg:gap-16"><h2 className="text-[clamp(2rem,3.2vw,2.75rem)] font-semibold leading-[1.05] tracking-[-0.045em]">Questions</h2><Faq locale={locale} items={HOME_FAQ} /></section>
  </></SiteI18n>);
}

function SectionHead({ id, title, href, action, children }: { id: string; title: string; href: string; action: string; children: React.ReactNode }) {
  return <div className="site-reveal flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
    <div>
      <h2 id={id} className="max-w-[18ch] text-[clamp(2.1rem,4.2vw,3.75rem)] font-semibold leading-[1.02] tracking-[-0.05em]">{title}</h2>
      <p className="mt-5 max-w-[52ch] text-[17px] leading-[1.6] text-site-fg-2">{children}</p>
    </div>
    <Link href={href} className="site-btn site-btn-secondary h-11 px-5 text-[15px]">{action}</Link>
  </div>;
}

function Command({ title, text, label }: { title: string; text: string; label: string }) {
  return <div className="min-w-0 rounded-[20px] bg-site-well p-5 shadow-[inset_0_0_0_1px_var(--site-stage-line)]">
    <div className="flex items-center justify-between gap-3"><span className="text-[14px] font-medium text-site-fg">{title}</span><CopyButton text={text} label={label} /></div>
    <code dir="ltr" className="mt-3 block overflow-x-auto whitespace-nowrap font-mono text-[13px] leading-relaxed text-site-fg-2 [scrollbar-width:none]">{text}</code>
  </div>;
}
