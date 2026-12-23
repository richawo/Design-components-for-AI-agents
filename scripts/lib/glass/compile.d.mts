import type { GlassPack } from "./css.mjs";

type Meta = { slug: string; platform: string } & Record<string, unknown>;
type Source = { code: string; prompt: string; promptJson: string };
export type GlassSource<S extends Source = Source> = S & {
  codeEdits: { at: number; end: number; text: string }[];
  visualStyle: "glass";
  styleCss: string;
};
export function themeOf(meta: Record<string, unknown>): { themeProp: string | undefined; themed: boolean };
export function themeBinding(fn: unknown, prop?: string): string | null;
export function styleRoots(meta: Meta, code: string): { root: unknown; theme: string | null }[];
/** The standalone Glass file for one component, or null when Glass does not cover it. */
export function makeStyledSource<S extends Source>(meta: Meta, source: S, pack: GlassPack & { prompt: string; material?: unknown }): GlassSource<S> | null;
