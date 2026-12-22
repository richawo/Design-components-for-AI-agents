import { requireCommerceLicense } from "@/lib/commerce/licences";
import { trackRegistry } from "@/lib/analytics/agents";
import { unauthorized } from "@/lib/license";
import { getComponent } from "@/lib/registry";
import { readVisualSource, styleRegistryItem } from "@/lib/visual-style-source";
import { supportsVisualStyle } from "@/lib/visual-styles";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const raw = (await params).slug;
  if (!/^[a-z0-9-]+\.json$/.test(raw)) return Response.json({ error: "Not found" }, { status: 404 });
  const slug = raw.slice(0,-5), entry = getComponent(slug);
  if (!entry || !supportsVisualStyle(entry, "glass")) return Response.json({ error: "Not found" }, { status: 404 });
  const access = await requireCommerceLicense(req);
  if (!access.ok) {
    await trackRegistry(req, slug, access, false);
    return unauthorized(access.reason);
  }
  const source = await readVisualSource(slug,"glass");
  if (!source) return Response.json({ error: "Style not available in this build" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  await trackRegistry(req, slug, access, true);
  return Response.json(styleRegistryItem(entry,source), { headers: { "Cache-Control": "private, no-store" } });
}
