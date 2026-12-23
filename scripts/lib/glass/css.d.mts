export type GlassEntry = {
  light: string;
  pale: string;
  /** "light" or "dark": the surface the component starts with. */
  tone: string;
  themed: boolean;
  /** Glass opens this component on its light surface. */
  prefer?: string;
  fixed?: boolean;
  /** The theme switch has a System setting. */
  system?: boolean;
  dark: { density?: number; veil?: number; column?: number; milk?: number };
  lightTone: { density?: number; veil?: number; column?: number; smoke?: number };
  rules: Record<string, string[]>;
  /** Text colours moved just far enough to read on glass, for each surface. */
  ink?: Record<string, { vars?: Record<string, { value: string; where?: string[] }>; rules?: (string | null)[][]; text?: Record<string, string[]> }>;
  extra?: string;
};
export type GlassPack = { css: string; lights: Record<string, { scene: string; tint: string; image: string }>; map: Record<string, GlassEntry> };
export const GLASS_ROLES: Record<string, (value: string) => string>;
export function parseGlassKey(key: string): { tone: string; role: string; firm: boolean; value: string | null; media: string | null };
export function glassCss(entry: GlassEntry, pack: Pick<GlassPack, "css" | "lights">): { css: string; isLight: boolean };
