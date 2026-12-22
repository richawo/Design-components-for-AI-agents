import "server-only";
import {restoreStyleSource,type StyleDelta} from "@/scripts/lib/style-delta.mjs";
import { unpackContent, type PackedContent } from "@/scripts/lib/content-pack.mjs";
import { styledLoaders, loadSharedStyle } from "@/registry/__generated__/visual-styles";
import type { ComponentSource, RegistryEntry } from "./registry-types";
import { readSource } from "./registry";
import { fileNameFor } from "./install";
import type { VisualStyle } from "./visual-styles";

export type StyledSource = ComponentSource & { visualStyle: "glass"; styleCss: string };
/** Call only after checking paid entitlement for every non-original style. */
export async function readVisualSource(slug: string, style: VisualStyle): Promise<ComponentSource | StyledSource | null> {
  if (style === "original") return readSource(slug);
  const load = Object.hasOwn(styledLoaders, slug) ? styledLoaders[slug] : undefined;
  if (!load) return null;
  const [packed, base, shared] = await Promise.all([load(), readSource(slug), loadSharedStyle()]);
  if (!base) return null;
  return restoreStyleSource(base, unpackContent(packed.default as PackedContent) as StyleDelta, unpackContent(shared.default as PackedContent) as Record<string, string>) as StyledSource;
}
export function styleRegistryItem(entry: RegistryEntry, source: ComponentSource) {
  return {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    name: entry.slug,
    type: "registry:component",
    title: entry.name + " · Glass",
    description: entry.description,
    dependencies: entry.dependencies,
    registryDependencies: ["https://design.yaps.ai/r/theme.json"],
    files: [{ path: fileNameFor(entry), target: fileNameFor(entry), type: "registry:component", content: source.code }],
  };
}
