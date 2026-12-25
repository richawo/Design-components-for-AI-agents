import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Nobody holds these names on npm yet. A command that names them would run whatever a stranger publishes there.
const BARE = /\bnpx\s+(?:-y\s+|--yes\s+)?design-for-ai(?:-mcp)?\b/;
const files = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : files(file);
    return /\.(tsx?|mjs|md|json)$/.test(entry.name) ? [file] : [];
  });

describe("install commands", () => {
  it("catches the unowned package names", () => {
    expect("npx design-for-ai add x").toMatch(BARE);
    expect("npx -y design-for-ai-mcp").toMatch(BARE);
    expect("npx -y https://design.yaps.ai/cli.tgz add x").not.toMatch(BARE);
  });

  it("never tells anyone to run a package we don't own on npm", () => {
    const scanned = ["app", "components", "lib", "skills", "packages"].flatMap(files).concat("README.md");
    expect(scanned.length).toBeGreaterThan(100);
    expect(scanned.filter((file) => BARE.test(fs.readFileSync(file, "utf8")))).toEqual([]);
  });

  it("keeps the MCP registry description inside its 100-character limit", () => {
    expect(JSON.parse(fs.readFileSync("packages/mcp/server.json", "utf8")).description.length).toBeLessThanOrEqual(100);
  });
});
