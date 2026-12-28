# Blog content and SEO

Editorial source lives in the private `richawo/Design-for-AI` repository:
`_site/blog/*.md`, `_site/config.json`, and `_site/i18n/{strings,slugs}/*.json`.
The public site reads its ignored `registry/pro/` checkout at build time.
Generated content and social cards stay out of the public Git index.

The readable generated `content.json` and complete `content-packed.json` remain
available for audits. Runtime routes use `content-served.json`: public article
metadata and documentation stay in the Worker; complete article bodies live in
content-hashed static partitions under `public/article-text/`. The ignored
`@design-yaps/public-content-runtime` package is server external so compiled
routes share the same metadata payload. Development reads the generated served
bundle. Lists, feeds, sitemaps and language alternatives need only metadata.

`articleText()` reads the selected article partition through the Cloudflare
Assets binding, with a disk fallback during Node builds. Each decoded partition
stays below 2 MiB; the shared cache retains at most two completed partitions.
The final deployment requires every current asset to match the complete pack
byte for byte. Full corpus round trips preserve every original article and
language edition. These bodies are public article text; licensed component
source stays behind its separate authorization boundary.

The prepared Worker keeps the compressed metadata and documentation payload in
one internal binary module. A selected payload recreates its unchanged base64
decoder input on demand. Final runtime accounting includes that internal binary,
all runtime modules and routing/cache metadata. Public `.article` assets stay
outside the attached Worker modules and use immutable content-hash caching with
`noindex`; HTML and build provenance retain their existing cache policies.

Registry component sources have their own internal binary module. Repeated
compiled source declarations share the same compressed bytes; the selected
component still materializes and decodes its existing source pack on demand.
This does not move licensed source into public assets or change any article,
translation, component code, prompt, authorization check or package limit.

Packs of at least 1 MiB use Brotli quality 11 at build time; smaller packs retain gzip.
The runtime reads both formats, including older gzip artifacts. Full-content
round-trip tests and the unchanged final module-size guard apply to both.

Use Node 24, matching production. Run `npm run blog:translate` after changing
editorial copy. It uses the same translation provider and token protection as
Post Yaps: complete sentences retain inline formatting, code is opaque, and
names, links and identifiers survive unchanged. Runs checkpoint into the private
repository and resume from existing translations. `--locales fr,de` limits a
run; `--dry-run` reports missing units; `--seed-dir <directory>` reuses matching
translations from an existing dictionary. Published localized slugs never change
when their titles are retranslated.

For a throttled translation run, use `--workers 1 --interval-ms 1500` to reduce
parallel requests and increase spacing. Existing checkpoints resume without
retranslating completed units. If the provider still returns HTTP 429, allow a
cooldown before retrying rather than increasing request volume. The documented browser
translation workbench can preserve the same source and token checks. Clear the
provider input and verify it matches the work item; keep its unique job marker
in the copied response so the workbench rejects results from another item.

English retains `/blog/<slug>`. The other 29 languages use their own prefix.
Latin-script languages have translated ASCII slugs; other scripts retain the
English slug, following Post Yaps. Arabic uses right-to-left layout. Incomplete
editions are omitted rather than published under a misleading language URL.

Every edition renders its language and direction on the server. Its HTML has a
self canonical, reciprocal language alternates including `x-default`, translated
search snippets, Open Graph and Twitter cards, and article, FAQ and breadcrumb
structured data. Source-language aliases redirect to the stable local URL.
Language navigation and related article links work without JavaScript.

`/sitemap.xml` indexes one XML sitemap per language under `/sitemaps/`. Only
indexable HTML pages enter those files. Entries include truthful modification
dates, image URLs and language alternates. `/sitemap.md` indexes the Markdown
companions. Blog hubs, topics, pagination and articles support both `.md` URLs
and `Accept: text/markdown`; feeds live at `/blog/rss.xml` and each localised
equivalent, with `/rss.xml` retained for existing subscribers. Social images are
generated as real 1200 by 630 PNGs, with a separate 512px publisher logo.

The hub paginates after 12 articles. Each page has its own canonical. Invalid
articles, locales, topics and page numbers return a real 404. A public-only
checkout builds successfully with the blog unavailable; production builds
require the private source and complete translation coverage.

Agents can discover every language through `llms.txt` and `/sitemap.md`. The
remote MCP `get_page` tool reads the same localized hubs and articles as their
Markdown routes, including canonical provenance.

## Visual examples

Give each guide a visual that helps a reader make its main decision. Match
the format to the question. Use a component recording for a workflow, an
interactive example for state or timing, and a diagram, comparison table or
runnable snippet for architecture and implementation. Place it near the
passage it explains. A cover helps readers browse the archive and share the
guide.

A direct link to a relevant catalogue item can supply its public poster and
recording. Keep the recording behind an explicit Play control. Article
fixtures use small, self-contained examples and public component links.
Keep their displayed results consistent with the guide's code, and keep
standalone source, identifiers and sample literals intact.

Review the finished guide at desktop and phone widths, including 375px and
an RTL edition. Verify the visual, its meaningful text equivalent, keyboard
controls, reduced-motion behaviour and a useful static state without
JavaScript. Check that any code copies as shown and that the initial article
loads without fetching a recording or mounting a live component preview.

## Source-bound editorial publication

Normal daily publication, including weekends, uses the existing public-repository
Cloudflare integration, independently of GitHub Actions billing. The private hook is a
manual fallback. The public request contains hashes and owner slugs only.

Complete private source, all affected dictionaries, original evidence, current
editorial verdicts and five to ten substantive leading-page reviews per owner.
Target five distinct new owners per daily run. Replace duplicate or unsuitable
topics from the verified queue; five remains the ceiling and checks remain mandatory.
Record the reason and unresolved gate when fewer than five can pass.
Commit `_site/publication/approved-batch.json` with scope `prepublication` and
source-bound reviews. A clean authenticated checkout runs
`npm run publication:request`, then commits and pushes only
`publication/content-request.json` to request the production pipeline.

Version-2 requests fingerprint sorted publication paths and their Git blob
identities with SHA-256. Hosted authors can derive the same value from a complete
pinned private Git tree using `publicationInputsFromGitTree`. Cloudflare computes
it from every actual blog, dictionary, asset and configuration file. Missing
large binary payloads in the author shell do not require omitting source.

Registry generation rejects changed inputs, stale approvals/rules, missing or
failed verdicts, pending editorial checks, incomplete peer review sets and a
sixth new owner dated on the same London day. Uncertain delivery resumes the same
request. Preserve original publication dates and count already published owners.
New scheduled requests use `mode: daily`. Legacy `weekday` requests remain valid
on every day for compatibility; their identities and dates must stay unchanged.

Current R39 approvals also require complete linguistic review of all 29 additional
language editions per selected owner. Read every title, description, paragraph,
heading, list, table cell, FAQ, source note and technical explanation against the
English source with a lightweight sense check for obvious or glaring errors. Fix clear
meaning, broken-text, number, licence and technical problems without polishing minor
style, then briefly reread each affected edition once for the current receipt contract.
Reject substantial English clauses as well as whole sentences. Token checks and samples
do not replace the reading. Describe AI review accurately; it is not native professional review.

Each private article review supplies `translationReviews`, one reference per
current non-English locale, with `locale`, private `review` path and `reviewSha256`.
The version-1 `complete-translation-text` receipt records `slug`, `locale`, exact
English `sourceSha256`, complete bundled `translatedTextSha256`, reviewer, review
date, `nativeProfessionalReview`, `fullTextRead`, `completeCorrectedEditionReread`,
semantic findings and status `pass`. `coverage` includes every field exported by
`FULL_TRANSLATION_COVERAGE` in `scripts/lib/translation-review.mjs`. `unitReviews`
contains a passing source-unit hash and current target hash for every `postUnits`
entry. Retain findings and resolved corrections privately. Missing, duplicated,
partial, damaged or stale receipts block strict generation. Unchanged full-edition
reviews can be reused only with identical English and translated-text hashes.
Historical pinned rulebooks retain their original publication contract.

`cf:build` runs the source/locales audit, strict generation, types, tests and
production build sequentially under Node 24. Only success writes a receipt bound
to the exact sources, rulebook and request. `cf:deploy` refuses an editorial
request without that matching receipt, then applies the unchanged package guards.
Cloudflare's existing private read-only deploy key materializes the full source.

R29 can await the explicit mandatory build phase. R30/R37 remain pending only in
the delivery phase with a complete verification and failure plan. Those pending
statuses are not completed checks. Other pending checks block release. Retain
the immutable pre-publication review and a separate final delivery record.

Match the request in `/.well-known/design-build.json` and verify actual editions,
metadata, assets, links, discovery routes, MCP and licence boundaries before
marking delivered. See the hosted procedure in
`registry/pro/_site/skills/design-yaps-articles/references/cloud-publishing.md`.

`npm run cf:deploy` deploys the built Worker and submits indexable sitemap URLs
to IndexNow after verifying the live build and public key file. `npm run
blog:index -- --all --dry-run` previews the URL count. The public repository's
manual IndexNow workflow can retry a failed submission. Requests retry transient
network, timeout, 429 and server failures at most three times, respecting bounded
Retry-After guidance. Post-deploy mode first requires the exact public commit and
private request marker. A transient notification outage then records a deferred
receipt in `.open-next/indexnow-notification.json` without failing an already
confirmed Worker deployment. Retry only `blog:index`, never the deployment for
that purpose. A wrong or unavailable serving marker, invalid key, malformed
sitemap or permanent rejection still fails. Ordinary manual `blog:index` remains
strict. IndexNow receipt confirms notification, not inclusion in a search index.

For rendered translation review, inspect 375px phone layouts as well as desktop and affected RTL editions. Compare each heading’s own scroll width with its text column, even if the page width fits. Keep correct compound words and permit emergency wrapping; verify actual table scrolling.

Run `npm run blog:audit -- --require-source --require-locales` before a production
deployment. Errors cover missing metadata, invalid publication dates, unknown
authors or topics, duplicate titles and slugs, extra H1s and broken article links.
Warnings prompt editorial review of citations, primary queries and completeness.
Dates use the owner's London calendar. Never add filler to satisfy a word count.

Keep `dateModified` truthful, provide image alt text, use H2/H3 sections, and end
FAQ sections with one H3 question per answer. Drafts must not enter feeds or
search sitemaps. Topic hubs with fewer than three posts are kept out of the index.
