import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { checkPassed, PASSED_CHECKS } from "../scripts/lib/passed-checks.mjs";
import { raiseUploads, UPLOADS_AT_ONCE } from "../scripts/patch-wrangler.mjs";

const root = path.resolve(__dirname, "..");

describe("keeping the production build inside Cloudflare's thirty minutes", () => {
  it("skips only a check that has passed, and none by default", () => {
    expect(checkPassed("types", {})).toBe(false);
    expect(checkPassed("types", { [PASSED_CHECKS]: "source-locales,strict-registry" })).toBe(false);
    expect(checkPassed("types", { [PASSED_CHECKS]: "strict-registry,types" })).toBe(true);
    expect(checkPassed("type", { [PASSED_CHECKS]: "strict-registry,types" })).toBe(false);
  });

  it("still finds the upload setting in the installed Wrangler", () => {
    const wrangler = fs.readFileSync(path.join(root, "node_modules/wrangler/wrangler-dist/cli.js"), "utf8");
    const { source, state } = raiseUploads(wrangler);
    expect(state).not.toBe("missing");
    expect(source).toMatch(new RegExp(`^\\s*BULK_UPLOAD_CONCURRENCY = ${UPLOADS_AT_ONCE};$`, "m"));
    expect(raiseUploads(source).state).toBe("ready");
  });

  it("leaves an unfamiliar Wrangler alone", () => {
    expect(raiseUploads("nothing here")).toEqual({ source: "nothing here", state: "missing" });
  });
});
