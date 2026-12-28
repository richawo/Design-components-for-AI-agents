import "server-only";
import { cataloguePath } from "./catalogue-path";
import { BLOCK_COLLECTIONS } from "./block-collections.mjs";
import { BLOCK_DESCRIPTIONS, BLOCK_LABELS } from "./block-types.mjs";
import { allDocs, allPosts, getDoc } from "./content";
import { HOME_FAQ, PRICING_FAQ, planFeatures, YEARLY_RELEASE_ACCESS_NOTE } from "./copy";
import { installText } from "./install";
import { LAUNCH_STEPS, planById } from "./pricing";
import {
  allBlocks,
  categoriesWithCounts,
  componentsIn,
  getComponent,
  stats,
} from "./registry";
import {
  CATEGORIES,
  type Category,
  type RegistryEntry,
} from "./registry-types";
import { absoluteUrl, site } from "./site";
import { blogMarkdown, markdownSitemap, sitemapLocales } from "./blog/feeds";
import { localeByCode } from "./blog/locales.mjs";

/**
 * Markdown twins of the site's pages, for agents and anyone who'd rather
 * read than browse: append `.md` to any URL (`/pricing.md`, `/docs/agents.md`,
 * `/categories/charts.md`, `/index.md` for the home page). Component pages and
 * blog posts have their own routes with the full source and article.
 */

const front = (title: string, path: string, description?: string) =>
  [
    "---",
    `title: ${JSON.stringify(title)}`,
    ...(description ? [`description: ${JSON.stringify(description)}`] : []),
    `canonical: ${absoluteUrl(path)}`,
    "---",
    "",
  ].join("\n");

const row = (e: RegistryEntry) =>
  `- [${e.name}](${absoluteUrl(`${cataloguePath(e)}.md`)}) \`${e.slug}\` · ${e.tier === "pro" ? "Pro" : "Free"}${e.platform === "mobile" ? " · React Native" : ""}: ${e.description}`;

const faq = (items: { q: string; a: string }[]) =>
  items.flatMap((x) => [`### ${x.q}`, "", x.a, ""]);

const quickStart = () => [
  "## Install",
  "",
  "```bash",
  "# One component with the shadcn CLI (free components)",
  `npx shadcn@latest add ${absoluteUrl("/r/chart-portfolio.json")}`,
  "",
  "# Search, read and add components from the terminal",
  "npx https://design.yaps.ai/cli.tgz search pricing",
  "npx https://design.yaps.ai/cli.tgz add chart-portfolio",
  "",
  "# Connect your agent over MCP (Claude Code shown; any MCP client works)",
  "# It signs in through your browser: run /mcp in Claude Code and choose Authenticate",
  `claude mcp add --transport http design-for-ai ${absoluteUrl("/mcp/pro")}`,
  "```",
  "",
  `Pro components need a licence. Agents connected to \`${absoluteUrl("/mcp/pro")}\` sign in through the browser, so no key is copied. Elsewhere, set \`DESIGN_FOR_AI_LICENSE\` (CLI, local MCP server) or send \`Authorization: Bearer <key>\` (API, \`/mcp\`, shadcn registry). More in [Installation](${absoluteUrl("/docs/installation.md")}) and [AI agents & MCP](${absoluteUrl("/docs/agents.md")}).`,
  "",
];

async function home() {
  const s = stats();
  return [
    front(`${site.name}: ${site.tagline}`, "/", site.description),
    `# ${site.tagline}`,
    "",
    site.description,
    "",
    `${s.total} components and ${s.blocks} complete blocks: ${s.free} free (MIT) and ${s.pro} Pro, ${s.mobile} of them React Native. Every component ships three ways: a single self-contained source file, a design prompt written like a design director's brief, and the same brief as a JSON prompt.`,
    "",
    ...quickStart(),
    `Browse complete workflows: [all blocks](${absoluteUrl("/blocks.md")}).`,
    "",
    "## Browse by category",
    "",
    ...categoriesWithCounts().map(
      (c) =>
        `- [${c.label}](${absoluteUrl(`/categories/${c.key}.md`)}) (${c.count}): ${c.blurb}`,
    ),
    "",
    `Everything in one list: [all components](${absoluteUrl("/components.md")}). For a map built for language models, see [llms.txt](${absoluteUrl("/llms.txt")}).`,
    "",
    "## Frequently asked questions",
    "",
    ...faq(HOME_FAQ),
  ].join("\n");
}

async function componentsIndex() {
  const s = stats();
  return [
    front(
      "All components",
      "/components",
      `${s.total} components, every one with code, a prompt and a JSON prompt.`,
    ),
    `# ${s.total} components`,
    "",
    `${s.free} free and open source, ${s.pro} Pro, ${s.mobile} React Native. Each links to its Markdown page with install command, props, prompt and (for free components) the full source.`,
    "",
    ...categoriesWithCounts().flatMap((c) => [
      `## ${c.label}`,
      "",
      c.blurb,
      "",
      ...componentsIn(c.key).map(row),
      "",
    ]),
  ].join("\n");
}

async function category(key: Category) {
  const c = CATEGORIES[key];
  const list = componentsIn(key);
  const apps = key === "mobile" ? allBlocks().filter((entry) => entry.blockType === "app") : [];
  return [
    front(c.label, `/categories/${key}`, c.blurb),
    `# ${c.label}`,
    "",
    c.blurb,
    "",
    ...(apps.length ? [`${apps.length} whole apps, each laid out for a phone and a tablet:`, "", ...apps.map(row), ""] : []),
    `${list.length} ${list.length === 1 ? c.noun : `${c.noun}s`}:`,
    "",
    ...list.map(row),
    "",
    "## Install any of them",
    "",
    "```bash",
    ...list.slice(0, 3).map((e) => installText(e)),
    "```",
    "",
  ].join("\n");
}

async function pricing() {
  const s = stats();
  const price = (id: string) => planById(id)!.price;
  const once = planFeatures(s, "lifetime");
  return [
    front(
      "Pricing",
      "/pricing",
      "Free and open source, or Pro once and for good.",
    ),
    "# Pricing",
    "",
    `${s.free} components are free and always will be. Pro unlocks the other ${s.pro}, their prompts and the private registry with one payment that covers every future release.`,
    "",
    "One payment, no subscription. The price starts low and steps up as copies sell:",
    "",
    "| Lifetime licences sold | Pro (1 person) | Team (up to 10) |",
    "| --- | --- | --- |",
    ...LAUNCH_STEPS.map((step, i) => `| ${i ? `${LAUNCH_STEPS[i - 1].until + 1} to ${step.until}` : `First ${step.until}`} | $${step["pro-lifetime"]} | $${step["team-lifetime"]} |`),
    `| After that | $${price("pro-lifetime")} | $${price("team-lifetime")} |`,
    "",
    `Today's price, and how many are left at it: ${absoluteUrl("/api/sale")}`,
    "",
    "## Free",
    "",
    ...once.free.map((f) => `- ${f}`),
    "",
    "## Pro",
    "",
    ...once.pro.map((f) => `- ${f}`),
    `- ${YEARLY_RELEASE_ACCESS_NOTE}`,
    "",
    "## Team",
    "",
    ...once.team.map((f) => `- ${f}`),
    "",
    `Buy at ${absoluteUrl("/pricing")}.`,
    "",
    "## Frequently asked questions",
    "",
    ...faq(PRICING_FAQ),
  ].join("\n");
}

async function doc(slug: string) {
  const d = await getDoc(slug);
  if (!d) return null;
  const path = slug === "introduction" ? "/docs" : `/docs/${slug}`;
  const others = allDocs().filter((x) => x.slug !== slug);
  return [
    front(d.meta.title, path, d.meta.description),
    `# ${d.meta.title}`,
    "",
    d.markdown.trim(),
    "",
    "## More docs",
    "",
    ...others.map(
      (x) =>
        `- [${x.title}](${absoluteUrl(x.slug === "introduction" ? "/docs.md" : `/docs/${x.slug}.md`)}): ${x.description}`,
    ),
    "",
  ].join("\n");
}

async function account() {
  return [
    front("Your licence", "/account"),
    "# Your licence",
    "",
    `This page activates a Pro or Team licence in a browser and shows the key for agents. It's personal, so its live contents aren't available as Markdown.`,
    "",
    "- After checkout you land here with the licence active and the key shown. Copy it somewhere safe.",
    "- To use Pro on another device, open this page there and paste the key (it starts with `dfa_`).",
    `- To connect an agent without a key, add ${absoluteUrl("/mcp/pro")} as a remote MCP server and approve the browser sign-in. This page lists connected agents and can disconnect them.`,
    "- For the CLI and other tools, set `DESIGN_FOR_AI_LICENSE` to the key, or send `Authorization: Bearer <key>`.",
    "",
    `No licence yet? See [pricing](${absoluteUrl("/pricing.md")}).`,
    "",
  ].join("\n");
}

/** Every page path (without leading slash) that has a Markdown twin here. */
export function markdownPagePaths(): string[] {
  return [
    "index",
    "components",
    "blocks",
    "pricing",
    "docs",
    ...allDocs()
      .filter((d) => d.slug !== "introduction")
      .map((d) => `docs/${d.slug}`),
    ...(allPosts().length ? ["blog"] : []),
    "account",
    ...categoriesWithCounts().map((c) => `categories/${c.key}`),
  ];
}

export async function markdownForPage(path: string): Promise<string | null> {
  const p = path.replace(/^\/+|\/+$/g, "") || "index";
  const parts = p.split("/");
  const locale =
    localeByCode(parts[0]) && parts[1] === "blog" ? parts.shift()! : "en";
  if (parts[0] === "blog")
    return (await blogMarkdown([locale, ...parts.slice(1)]))?.body ?? null;
  if (p === "sitemap") return markdownSitemap();
  if (
    parts[0] === "sitemaps" &&
    parts.length === 2 &&
    sitemapLocales().includes(parts[1])
  )
    return markdownSitemap(parts[1]);
  if (p === "index") return home();
  if (p === "components") return componentsIndex();
  if (p === "blocks")
    return [
      front("Screens and working flows", "/blocks"),
      "# Screens and working flows",
      "",
      "Whole screens for internal tools, each one self-contained file, then working flows by the job they do, then pages composed from the catalogue. Installing a composed page includes its component dependencies.",
      "",
      "## Screens",
      "",
      ...allBlocks().filter((entry) => entry.blockType === "screen").map(row),
      "",
      "## Phone and tablet apps",
      "",
      BLOCK_DESCRIPTIONS.app,
      "",
      ...allBlocks().filter((entry) => entry.blockType === "app").map(row),
      "",
      ...BLOCK_COLLECTIONS.flatMap((group) => [`## ${group.title}`, "", group.description, "", ...group.slugs.flatMap((slug) => { const entry = getComponent(slug); return entry ? [row(entry)] : []; }), ""]),
      "## More whole pages",
      "",
      ...allBlocks().filter((entry) => entry.blockType !== "screen" && entry.blockType !== "app").flatMap((entry) => [
        row(entry),
        "",
        `Page type: ${entry.blockType ? BLOCK_LABELS[entry.blockType] : "Product page"}.`,
        "",
        ...(entry.components?.length ? ["Built from: " + entry.components.join(", "), ""] : ["One self-contained file.", ""]),
      ]),
    ].join("\n");
  if (p === "pricing") return pricing();
  if (p === "docs") return doc("introduction");
  if (p === "account") return account();
  const [section, slug, ...rest] = p.split("/");
  if (rest.length || !slug) return null;
  if (section === "docs") return doc(slug);
  if (
    section === "categories" &&
    slug in CATEGORIES &&
    componentsIn(slug as Category).length
  )
    return category(slug as Category);
  return null;
}
