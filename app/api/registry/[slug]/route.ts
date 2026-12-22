import { fileNameFor, installText } from "@/lib/install";
import { unauthorized } from "@/lib/license";
import { requireCommerceLicense } from "@/lib/commerce/licences";
import { trackRegistry } from "@/lib/analytics/agents";
import { getComponent } from "@/lib/registry";
import { readVisualSource } from "@/lib/visual-style-source";
import { parseStyleTheme, parseVisualStyle, supportsVisualStyle, styleInstallText, withStyleTheme } from "@/lib/visual-styles";

/**
 * Everything an agent needs for one component: metadata, install command,
 * code, prompt and JSON prompt. `?format=raw` returns just the .tsx file.
 * Pro components need `Authorization: Bearer <licence>`.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const entry = getComponent(slug);
  if (!entry) return Response.json({ error: "Not found" }, { status: 404 });
  const visualStyle = parseVisualStyle(new URL(req.url).searchParams.get("visualStyle"));
  const theme = parseStyleTheme(new URL(req.url).searchParams.get("theme"));
  if (!theme) return Response.json({ error: "Theme not available" }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  if (!visualStyle || !supportsVisualStyle(entry, visualStyle)) return Response.json({ error: "Style not available" }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  const paid = entry.tier === "pro" || visualStyle !== "original";
  const licence = paid ? await requireCommerceLicense(req) : null;
  if (licence && !licence.ok) {
    await trackRegistry(req, slug, licence, false);
    return unauthorized(licence.reason);
  }
  const cache = paid ? "private, no-store" : "public, max-age=300, s-maxage=3600";
  const src = await readVisualSource(slug, visualStyle, theme);
  if (!src) return Response.json({ error: "Source not available in this build" }, { status: 404, headers: { "Cache-Control": cache } });
  await trackRegistry(req, slug, licence, true);
  if (new URL(req.url).searchParams.get("format") === "raw") {
    return new Response(src.code, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": cache } });
  }
  const { hasSource: _h, ...meta } = visualStyle === "crayon" ? withStyleTheme(entry,theme) : entry;
  return Response.json(
    { ...meta, file: fileNameFor(entry), visualStyle, styleTier: visualStyle === "original" ? entry.tier : "pro", install: visualStyle === "original" ? installText(entry) : styleInstallText(entry,theme), code: src.code, prompt: src.prompt, promptJson: JSON.parse(src.promptJson) },
    { headers: { "Cache-Control": cache } },
  );
}
