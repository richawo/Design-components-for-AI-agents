import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { conveyorVideoManifest } from "./conveyor-videos.mjs";

/** Public pixels only. The licensed material and source stay in private packs. */
export function stylePreviewManifest(root, variants, { required = false, previewVersion = 1 } = {}) {
  if (!Number.isSafeInteger(previewVersion) || previewVersion < 1) throw new Error("Invalid preview version");
  const result = {}, missing = [];
  for (const [style, slugs] of Object.entries(variants)) {
    if (!/^[a-z][a-z0-9-]*$/.test(style)) throw new Error("Invalid preview style");
    const conveyors = conveyorVideoManifest(root, slugs, { visualStyle: style, previewVersion });
    for (const slug of slugs) {
      if (!/^[a-z][a-z0-9-]*$/.test(slug)) throw new Error("Invalid preview slug");
      const asset = extension => {
        const name = `${style}/v${previewVersion}/${slug}.${extension}`, file = path.join(root, "public/style-previews", name);
        if (!fs.existsSync(file)) { missing.push(name); return null; }
        const bytes = fs.readFileSync(file);
        if (!bytes.length) throw new Error(`Empty style preview: ${name}`);
        return `/style-previews/${name}?v=${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}`;
      };
      const thumb = asset("webp"), mp4 = asset("mp4"), conveyor = conveyors[slug];
      if (thumb) (result[slug] ??= {})[style] = { thumb, video: mp4 ? { mp4, webm: null } : null, ...(conveyor ? { conveyorVideo: { mp4: conveyor, webm: null } } : {}) };
    }
  }
  if (required && missing.length) throw new Error(`Missing style preview media (${missing.length}): ${missing.join(", ")}. Capture matched recordings and posters with scripts/record-demos.mjs --visual-style=${Object.keys(variants)[0]}.`);
  return result;
}

/** Light editions, by component and style. Optional: a card without one keeps its only recording. */
export function daylightManifest(root, slugs, { previewVersion = 1 } = {}) {
  const result = {};
  for (const [style, folder] of [["original", "previews/light"], ["glass", `style-previews/glass/v${previewVersion}/light`]]) {
    const conveyors = conveyorVideoManifest(root, slugs, { visualStyle: style, previewVersion, light: true });
    for (const slug of slugs) {
      const [thumb, mp4] = ["webp", "mp4"].map((extension) => {
        const file = path.join(root, "public", folder, `${slug}.${extension}`);
        return fs.existsSync(file) ? `/${folder}/${slug}.${extension}?v=${createHash("sha256").update(fs.readFileSync(file)).digest("hex").slice(0, 16)}` : null;
      });
      if (thumb && mp4) (result[slug] ??= {})[style] = { thumb, mp4, ...(conveyors[slug] ? { conveyor: conveyors[slug] } : {}) };
    }
  }
  return result;
}
