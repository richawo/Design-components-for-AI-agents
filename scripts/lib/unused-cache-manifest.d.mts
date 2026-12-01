type Handler = { override?: { tagCache?: unknown } };
export function omitUnusedCacheManifest(input: {
  directory: string;
  sharedManifest: string;
  config?: { default?: Handler; middleware?: Handler; functions?: Record<string, Handler> };
}): { omitted: false; reason: string } | {
  omitted: true;
  bytes: number;
  sha256: string;
  auditedModules: number;
  tagCache: "dummy";
  originalPreserved: true;
};
