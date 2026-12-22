type StyleMedia = { thumb: string; video: { mp4: string; webm: null } | null; conveyorVideo?: { mp4: string; webm: null } };
export function stylePreviewManifest(root: string, variants: Record<string, string[]>, options?: { required?: boolean; previewVersion?:number }): Record<string, Record<string, StyleMedia>>;
export function daylightManifest(root: string, slugs: string[], options?: { previewVersion?: number }): Record<string, Partial<Record<"original" | "glass", { thumb: string; mp4: string; conveyor?: string }>>>;
