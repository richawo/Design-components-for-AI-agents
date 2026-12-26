import { ComponentStyleProvider } from "./component-style";
import { siteAlternates } from "@/lib/i18n/metadata";
import { SiteLink as Link } from "@/components/site/site-link";
import type { Metadata } from "next";
import { cataloguePath, BLOCK_LABELS, blockSection } from "@/lib/catalogue-path";
import type { RegistryEntry } from "@/lib/registry-types";
import {
  Chip,
  ComponentCard,
  TierBadge,
} from "@/components/site/component-card";
import { ComponentInstall } from "@/components/site/component-install";
import { CopyButton } from "@/components/site/copy-button";
import { Toc } from "@/components/site/toc";
import { componentGuide } from "@/lib/component-guidance";
import { JsonLd } from "@/components/site/json-ld";
import { PreviewFrame } from "@/components/site/preview-frame";
import { SourceTabs } from "@/components/site/source-tabs";
import { highlight } from "@/lib/highlight";
import { fileNameFor, installText } from "@/lib/install";
import { getComponent, readSource, stats, thumbnailFor, toCard } from "@/lib/registry";
import { CATEGORIES } from "@/lib/registry-types";
import { absoluteUrl, site } from "@/lib/site";
import { siteCopy, siteDictionary } from "@/lib/i18n/server";
import { entryCopy } from "@/lib/i18n/server";
import { treeLocalizer } from "@/lib/i18n/tree";
import { ArrowRight } from "lucide-react";
import { SiteI18n } from "./site-i18n";
import { ProOffer } from "./pro-offer";

function seoTitle(e: NonNullable<ReturnType<typeof getComponent>>) {
  if (e.blockType === "app")
    return `${e.name}: complete React Native app for phone and tablet`;
  if (e.kind === "block")
    return `${e.name}: complete React + Tailwind ${e.blockType ?? "page"} block`;
  return e.platform === "mobile"
    ? `${e.name}: React Native component with AI prompt`
    : `${e.name}: ${CATEGORIES[e.category].noun} for React + Tailwind, with AI prompt`;
}

export function componentMetadata(e: RegistryEntry): Metadata {
  return {
    title: seoTitle(e),
    description: e.description,
    keywords: [
      ...e.tags,
      e.platform === "mobile" ? "react native" : "react",
      "tailwind",
      "ai prompt",
      "component",
      "ai agent",
    ],
    alternates: {
      canonical: cataloguePath(e),
      languages: siteAlternates(cataloguePath(e)),
      types: { "text/markdown": `${cataloguePath(e)}.md` },
    },
    openGraph: {
      type: "article",
      title: `${e.name} · ${site.name}`,
      description: e.description,
      url: absoluteUrl(cataloguePath(e)),
    },
  };
}

export async function ComponentDetail({ locale = "en", entry: e }: { entry: RegistryEntry; locale?: string }) {
  const selectedCopy = await entryCopy(locale, e.slug);
  const { localize, t } = treeLocalizer(locale, { ...await siteDictionary(locale), ...selectedCopy });

  const slug = e.slug;
  const block = e.kind === "block";
  const group = block ? "Blocks" : "Components";
  const groupPath = block ? "/blocks" : "/components";
  const install = installText(e);
  const [installHtml, usageHtml] = await Promise.all([
    highlight(install, "bash"),
    highlight(e.usage, "tsx"),
  ]);

  // Keep highlighted source out of the navigation payload. The source panel
  // fetches the prebuilt free payload as it approaches the viewport.
  const prompt =
    e.tier === "free" ? ((await readSource(slug))?.prompt ?? null) : null;

  const originalGuide = componentGuide(slug);
  const guide = { ...originalGuide, useWhen: t(originalGuide.useWhen), avoidWhen: t(originalGuide.avoidWhen), integration: originalGuide.integration.map(t) };
  const related = guide.related
    .map(getComponent)
    .filter((c): c is NonNullable<typeof c> => !!c);
  const headings = [
    ["preview", "Preview"],
    ...(e.components?.length ? [["built-from", "Built from"]] : []),
    ["when-to-use", "When to use"],
    ["when-not-to-use", "When not to use"],
    ["installation", "Installation"],
    ["usage", "Usage"],
    ["integration", "Integration notes"],
    ["api", "API reference"],
    ["source", "Source and briefs"],
    ["ai-reference", "Notes for AI"],
    ...(related.length ? [["related", "Related"]] : []),
  ].map(([id, text]) => ({ id, text: t(text), level: 2 as const }));
  const cat =
    block && e.blockType
      ? { label: BLOCK_LABELS[e.blockType] }
      : CATEGORIES[e.category];
  const thumb = thumbnailFor(slug);
  const card = toCard(e), glass = card.styleMedia?.glass, day = card.daylight?.glass;
  const film = glass && typeof glass !== "string" && glass.thumb && glass.video ? { poster: glass.thumb, video: glass.video.mp4, day: day && { poster: day.thumb, video: day.mp4 } } : null;

  return (
    localize(<SiteI18n locale={locale} inherit dictionary={{ ...await siteCopy(locale, "detail", [e.name, ...related.map(entry => entry.name), ...(e.components ?? []).flatMap(slug => { const entry = getComponent(slug); return entry ? [entry.name] : []; })]), ...Object.fromEntries((e.controls ?? []).flatMap((control) => [control.label, control.group, ...(control.options ?? []).map((option) => typeof option === "object" ? option.label : typeof option === "string" ? option : undefined)]).filter((key): key is string => !!key).map((key) => [key, selectedCopy[key] ?? key])) }}><ComponentStyleProvider slug={slug} styles={e.visualStyles} tier={e.tier} recorded={!!glass}><div className="mx-auto max-w-[86rem] px-5 pb-28 sm:px-8">
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "SoftwareSourceCode",
            name: e.name,
            description: e.description,
            url: absoluteUrl(cataloguePath(e)),
            programmingLanguage: "TypeScript",
            runtimePlatform: e.platform === "mobile" ? "React Native" : "React",
            keywords: e.tags.join(", "),
            dateCreated: e.added,
            dateModified: guide.updated ?? e.added,
            image: thumb ? absoluteUrl(thumb) : undefined,
            license:
              e.tier === "free"
                ? "https://opensource.org/licenses/MIT"
                : absoluteUrl("/docs/license"),
            isAccessibleForFree: e.tier === "free",
            codeRepository:
              e.tier === "free"
                ? `${site.github}/tree/main/registry/free/${slug}`
                : undefined,
            author: { "@type": "Organization", name: site.name, url: site.url },
          },
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              {
                "@type": "ListItem",
                position: 1,
                name: group,
                item: absoluteUrl(groupPath),
              },
              {
                "@type": "ListItem",
                position: 2,
                name: cat.label,
                item: absoluteUrl(
                  block
                    ? blockSection(e)
                    : `/categories/${e.category}`,
                ),
              },
              {
                "@type": "ListItem",
                position: 3,
                name: e.name,
                item: absoluteUrl(cataloguePath(e)),
              },
            ],
          },
        ]}
      />

      <nav
        aria-label="Breadcrumb"
        className="site-in pt-8 text-[13px] text-site-fg-3"
      >
        <ol className="flex flex-wrap items-center gap-2">
          <li>
            <Link
              href={groupPath}
              className="rounded-sm transition-colors duration-150 hover:text-site-fg"
            >
              {group}
            </Link>
          </li>
          <li aria-hidden="true" className="opacity-60">
            /
          </li>
          <li>
            <Link
              href={
                block ? blockSection(e) : `/categories/${e.category}`
              }
              className="rounded-sm transition-colors duration-150 hover:text-site-fg"
            >
              {cat.label}
            </Link>
          </li>
          <li aria-hidden="true" className="opacity-60">
            /
          </li>
          <li aria-current="page" className="text-site-fg-2">
            {e.name}
          </li>
        </ol>
      </nav>

      <header className="flex flex-col gap-6 pb-8 pt-5 lg:flex-row lg:items-end lg:justify-between lg:gap-16">
        <div className="min-w-0">
          <h1 className="site-in text-[clamp(2.25rem,1.5rem+2.6vw,3.5rem)] font-semibold leading-[1] tracking-[-0.052em] [--i:1]">{e.name}</h1>
          <p className="site-in mt-4 max-w-[58ch] text-[17px] leading-[1.55] text-site-fg-2 [--i:2]">
            {e.description}
          </p>
        </div>
        <div className="site-in shrink-0 [--i:3]">
          {e.tier === "pro" ? (
            <ProOffer slug={slug} name={t(e.name)} others={stats().pro - 1} />
          ) : (
            <div className="flex flex-col items-start gap-2.5 lg:items-end">
              <CopyButton text={install} label="Copy install command" variant="light" className="!h-11 !px-6 !text-[14px]" />
              <p className="text-[13px] text-site-fg-3">Free and MIT licensed. No account.</p>
            </div>
          )}
        </div>
      </header>

      <section
        id="preview"
        aria-label={`${e.name} live preview`}
        className="site-in scroll-mt-24 [--i:4]"
      >
        {e.hasSource ? (
          <PreviewFrame
            key={slug}
            slug={slug}
            name={e.name}
            height={e.previewHeight}
            platform={e.platform}
            tablet={e.tablet}
            theme={e.theme}
            glassTheme={e.glassTheme}
            tier={e.tier}
            hasDemo={!!e.demo}
            film={film}
            controls={e.controls}
            usage={e.usage}
            props={e.props}
            prompt={prompt}
          />
        ) : (
          <div className="relative overflow-hidden rounded-[20px] border border-site-ink/[0.08] bg-site-raised">
            {thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumb} alt={`${e.name} preview`} className="w-full" />
            ) : (
              <div className="site-dots flex h-80 items-center justify-center text-[14px] text-site-fg-3">
                Live preview available on {site.url.replace("https://", "")}
              </div>
            )}
          </div>
        )}
      </section>

      <div className="mt-14 grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_220px] lg:gap-16">
        <article className="min-w-0 space-y-12 sm:space-y-16">
          {block && !!e.components?.length && (
            <section id="built-from" className="scroll-mt-24">
              <SectionTitle>Built from</SectionTitle>
              <p className="mt-4 text-[15px] leading-relaxed text-site-fg-2">
                These components install with the block. Each keeps its own API,
                so you can change one part of the page without rebuilding the
                composition.
              </p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {(e.components ?? [])
                  .map((id) => getComponent(id))
                  .filter(Boolean)
                  .map((child) => (
                    <Link
                      key={child!.slug}
                      href={cataloguePath(child!)}
                      className="group rounded-xl border border-site-line bg-site-raised p-4 transition-colors hover:border-site-line-2 hover:bg-site-raised-2"
                    >
                      <span className="flex items-center justify-between gap-3 text-sm font-medium">
                        {child!.name}
                        <ArrowRight className="size-4 shrink-0 text-site-fg-3 transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100 motion-reduce:!translate-none" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <span className="mt-2 block text-xs leading-relaxed text-site-fg-2">
                        {child!.description}
                      </span>
                    </Link>
                  ))}
              </div>
            </section>
          )}

          <section id="when-to-use" className="scroll-mt-24">
            <SectionTitle>When to use</SectionTitle>
            <p className="mt-4 max-w-[72ch] text-[15px] leading-[1.85] text-site-fg-2">
              {guide.useWhen}
            </p>
          </section>
          <section id="when-not-to-use" className="scroll-mt-24">
            <SectionTitle>When not to use</SectionTitle>
            <p className="mt-4 max-w-[72ch] text-[15px] leading-[1.85] text-site-fg-2">
              {guide.avoidWhen}
            </p>
          </section>
          <section id="installation" className="scroll-mt-24">
            <SectionTitle>Installation</SectionTitle>
            <div className="mt-5">
              <ComponentInstall
                slug={slug}
                name={e.name}
                tier={e.tier}
                text={install}
                html={installHtml}
                dependencies={e.dependencies}
                platform={e.platform}
                kind={e.kind}
              />
            </div>
          </section>
          <section id="usage" className="scroll-mt-24">
            <SectionTitle>Usage</SectionTitle>
            <p className="mt-4 text-[15px] leading-relaxed text-site-fg-2">
              Import the named export into your page. The default export powers
              this library's preview.
            </p>
            <div className="mt-5 overflow-hidden rounded-2xl border border-site-line bg-site-raised">
              <div className="flex items-center justify-between gap-3 border-b border-site-line px-4 py-3">
                <span className="font-mono text-xs text-site-fg-3">
                  example.tsx
                </span>
                <CopyButton text={e.usage} label="Copy usage" />
              </div>
              <div
                tabIndex={0}
                role="region"
                aria-label={`${e.name} usage example`}
                className="overflow-auto p-4 text-[13px] leading-[1.8] sm:p-5 [&_pre]:!bg-transparent"
                dangerouslySetInnerHTML={{ __html: usageHtml }}
              />
            </div>
          </section>
          <section id="integration" className="scroll-mt-24">
            <SectionTitle>Integration notes</SectionTitle>
            <ul className="mt-4 space-y-4 text-[15px] leading-[1.85] text-site-fg-2">
              {guide.integration.map((line) => (
                <li key={line} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-3 h-px w-3 shrink-0 bg-site-fg-3"
                  />
                  <span>{inlineCode(line)}</span>
                </li>
              ))}
            </ul>
          </section>
          <section id="api" className="scroll-mt-24">
            <SectionTitle>API reference</SectionTitle>
            <p className="mt-4 text-[15px] leading-relaxed text-site-fg-2">
              Props for the production component. Callbacks and data stay under
              your application's control.
            </p>
            <div
              tabIndex={0}
              role="region"
              aria-label={`${e.name} props table`}
              className="mt-5 overflow-x-auto rounded-2xl border border-site-line bg-site-raised"
            >
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-site-line font-mono text-[11px] text-site-fg-3">
                    <th scope="col" className="px-4 py-4 font-medium">
                      Prop
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Type
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Default
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Description
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {e.props.map((p) => (
                    <tr
                      key={p.name}
                      className="border-b border-site-line last:border-0"
                    >
                      <th
                        scope="row" translate="no"
                        className="px-4 py-4 font-mono text-[13px] font-normal text-site-fg"
                      >
                        {p.name}
                      </th>
                      <td translate="no" className="px-4 py-4 font-mono text-xs text-site-fg-2">
                        {p.type}
                      </td>
                      <td translate="no" className="px-4 py-4 font-mono text-xs text-site-fg-3">
                        {p.default ?? "None"}
                      </td>
                      <td className="min-w-[240px] px-4 py-4 leading-relaxed text-site-fg-2">
                        {p.description}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section id="source" className="scroll-mt-24">
            <SectionTitle>Source and design briefs</SectionTitle>
            <p className="mt-4 text-[15px] leading-relaxed text-site-fg-2">
              Use the source directly, or give your agent the design brief and
              JSON prompt to adapt it to your product.
            </p>
            <div className="mt-5">
              <SourceTabs
                platform={e.platform}
                slug={slug}
                name={e.name}
                tier={e.tier}
                fileName={fileNameFor(e)}
                initial={null}
                installText={install}
                installHtml={installHtml}
              />
            </div>
          </section>
          <section id="ai-reference" className="scroll-mt-24">
            <SectionTitle>Notes for AI</SectionTitle>
            <p className="mt-4 text-[15px] leading-[1.85] text-site-fg-2">
              Give your coding agent the Markdown reference. It includes this
              guidance, installation instructions, the usage example and prop
              contract. Pro source and briefs require your licence through the
              registry or MCP server.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <CopyButton
                text={absoluteUrl(`${cataloguePath(e)}.md`)}
                label="Copy Markdown URL"
              />
              <Link
                href={`${cataloguePath(e)}.md`}
                className="rounded-sm text-sm text-site-fg-2 underline decoration-site-line-2 underline-offset-4 transition-colors hover:text-site-fg"
              >
                Read Markdown
              </Link>
              <Link
                href="/docs/agents"
                className="rounded-sm text-sm text-site-fg-2 underline decoration-site-line-2 underline-offset-4 transition-colors hover:text-site-fg"
              >
                Connect your agent
              </Link>
            </div>
          </section>
          {related.length > 0 && (
            <section id="related" className="scroll-mt-24">
              <div className="flex items-end justify-between gap-4">
                <SectionTitle>
                  {block ? "Related blocks" : "Related components"}
                </SectionTitle>
                <Link
                  href={
                    block
                      ? blockSection(e)
                      : `/categories/${e.category}`
                  }
                  className="rounded-sm text-sm text-site-fg-2 transition-colors hover:text-site-fg"
                >
                  Browse {cat.label.toLowerCase()} <ArrowRight className="inline size-3.5 align-[-0.15em] rtl:-scale-x-100" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </div>
              <div className="mt-6 grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
                {related.map((r) => (
                  <ComponentCard key={r.slug} c={toCard(r)} />
                ))}
              </div>
            </section>
          )}
        </article>
        <aside className="order-first lg:sticky lg:top-24 lg:order-last">
          <div className="hidden lg:block">
            <Toc headings={headings} />
          </div>
          <nav
            aria-label="Component sections"
            className="flex flex-wrap gap-x-5 gap-y-3 border-y border-site-line py-4 text-sm text-site-fg-2 lg:hidden"
          >
            {headings.slice(1).map((h) => (
              <a
                key={h.id}
                href={`#${h.id}`}
                className="rounded-sm transition-colors hover:text-site-fg"
              >
                {h.text}
              </a>
            ))}
          </nav>
          <div className="mt-7 hidden border-t border-site-line pt-6 lg:block">
            <p className="text-xs leading-relaxed text-site-fg-3">
              {e.tier === "free"
                ? "MIT licensed source."
                : "Source included with Pro."}{" "}
              Code, design brief and JSON prompt.
            </p>
            <dl className="mt-4 space-y-1.5 text-xs text-site-fg-3">
              <div className="flex gap-2"><dt>Added</dt><dd className="text-site-fg-2">{new Date(e.added).toLocaleDateString(locale === "en" ? "en-GB" : locale, { day: "numeric", month: "short", year: "numeric" })}</dd></div>
              {e.dependencies.length > 0 && <div className="flex gap-2"><dt>Needs</dt><dd translate="no" className="text-site-fg-2">{e.dependencies.join(", ")}</dd></div>}
            </dl>
            <Link
              href="/docs/license"
              className="mt-3 inline-block rounded-sm text-xs text-site-fg-2 underline decoration-site-line-2 underline-offset-4"
            >
              Licence details
            </Link>
          </div>
        </aside>
      </div>
    </div></ComponentStyleProvider></SiteI18n>)
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[22px] font-medium leading-snug tracking-[-0.035em] sm:text-2xl">
      {children}
    </h2>
  );
}

function inlineCode(text: string) {
  return text.split(/(`[^`]+`)/).map((part, index) =>
    part.startsWith("`") ? (
      <code
        key={index}
        className="rounded bg-site-raised-2 px-1.5 py-0.5 font-mono text-[12px] text-site-fg"
      >
        {part.slice(1, -1)}
      </code>
    ) : (
      part
    ),
  );
}
