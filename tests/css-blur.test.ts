import fs from "node:fs";
import path from "node:path";
import { transform } from "lightningcss";
import { expect, it } from "vitest";

const files = ["app/globals.css", ...["components/site", "registry/pro/_styles/glass"].flatMap((dir) =>
  fs.existsSync(dir) ? fs.readdirSync(dir).filter((file) => file.endsWith(".css")).map((file) => path.join(dir, file)) : [])];
const targets = { chrome: 111 << 16, safari: (16 << 16) | (4 << 8), firefox: 111 << 16 };

/** Written after the standard property, the prefixed one replaces it in the build, and only Safari keeps its blur. */
it.each(files)("%s keeps its blur in every browser once minified", (file) => {
  const source = fs.readFileSync(file, "utf8");
  for (const [, body] of source.matchAll(/\{([^{}]*)\}/g)) {
    if (!/(?<!-)backdrop-filter\s*:/.test(body)) continue;
    const built = transform({ filename: file, code: Buffer.from(`.a{${body}}`), minify: true, targets, errorRecovery: true }).code.toString();
    expect(built, body.trim()).toMatch(/(?<!-)backdrop-filter:/);
  }
});
