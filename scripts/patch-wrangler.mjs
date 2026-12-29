#!/usr/bin/env node
// Runs after `npm install`. Wrangler uploads three batches of static files at a
// time and has no setting for it. A release changes about 12,000 files, so that
// took eight of the thirty minutes Cloudflare allows a build. Wrangler already
// slows down when Cloudflare asks it to, so more at once is safe.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const UPLOADS_AT_ONCE = 9;
const setting = /^(\s*BULK_UPLOAD_CONCURRENCY = )(\d+);$/m;

export function raiseUploads(source) {
  const found = source.match(setting);
  if (!found) return { source, state: "missing" };
  if (Number(found[2]) >= UPLOADS_AT_ONCE) return { source, state: "ready" };
  return { source: source.replace(setting, `$1${UPLOADS_AT_ONCE};`), state: "raised" };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = path.resolve(import.meta.dirname, "../node_modules/wrangler/wrangler-dist/cli.js");
  if (fs.existsSync(file)) {
    const { source, state } = raiseUploads(fs.readFileSync(file, "utf8"));
    if (state === "raised") fs.writeFileSync(file, source);
    console.log(state === "missing"
      ? "patch-wrangler: the upload setting was not found; Wrangler changed, so releases will upload slowly"
      : `patch-wrangler: ${UPLOADS_AT_ONCE} uploads at once`);
  }
}
