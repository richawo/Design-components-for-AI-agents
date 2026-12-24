export function findInlinedManifestLoaders(source: string): Array<{ start: number; end: number; node: any }>;
export function loadReadonlyNextManifestSources(directory: string): Record<string, unknown>;
export function cacheReadonlyNextManifests(source: string, expected: Record<string, unknown>, options?: { sourceMap?: any; file?: string }): { code: string; map: any; loaders: number; manifests: Array<{ suffix: string; sha256: string; jsonBytes: number; loader: string }>; uniqueManifestValues: number; finiteCacheLimit: number; beforeBytes: number; afterBytes: number };
