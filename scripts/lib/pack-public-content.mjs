// Build only. Packs the public corpus on every core: zlib's asynchronous calls
// run on separate threads, where the synchronous ones take a single core nearly
// three minutes on Cloudflare. The bytes are the same either way.
import { Buffer } from "node:buffer";
import { promisify } from "node:util";
import { brotliCompress, gzip, constants } from "node:zlib";
import { packPublicContent } from "./public-content-partitions.mjs";

const brotliAsync = promisify(brotliCompress), gzipAsync = promisify(gzip);

/** Mirrors packContent. tests/pack-public-content.test.ts holds the two equal. */
async function packContentAsync(content) {
  const bytes = Buffer.from(JSON.stringify(content));
  return bytes.length >= 1024 * 1024
    ? { encoding: "brotli-base64", data: (await brotliAsync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })).toString("base64") }
    : { encoding: "gzip-base64", data: (await gzipAsync(bytes, { level: 9 })).toString("base64") };
}

export async function packPublicContentInParallel(content) {
  const jobs = [];
  const packed = packPublicContent(content, (part) => {
    const place = {};
    jobs.push(packContentAsync(part).then((result) => Object.assign(place, result)));
    return place;
  });
  await Promise.all(jobs);
  return packed;
}
