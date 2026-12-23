export type GlassComponent = { slug: string; tier: "free" | "pro"; meta: Record<string, unknown>; code: string; themed: boolean; themeProp?: string; theme: "light" | "dark" };
export function glassLibrary(root: string): Map<string, GlassComponent>;
export function glassDir(root: string): string;
