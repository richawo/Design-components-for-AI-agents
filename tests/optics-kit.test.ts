import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { embedOptics, opticsBlock } from "../scripts/lib/optics-kit.mjs";

const root = path.resolve(import.meta.dirname, "..");
const engine = fs.readFileSync(path.join(root, "lib/optics.tsx"), "utf8");

it("keeps every glass component on the current engine", () => {
  const stale: string[] = [];
  let copies = 0;
  for (const tier of ["free", "pro"]) {
    const base = path.join(root, "registry", tier);
    if (!fs.existsSync(base)) continue;
    for (const slug of fs.readdirSync(base)) {
      const file = path.join(base, slug, `${slug}.tsx`);
      if (!fs.existsSync(file)) continue;
      const code = fs.readFileSync(file, "utf8");
      if (!code.includes("/* @optics start */")) continue;
      copies++;
      if (embedOptics(code, opticsBlock(engine)) !== code) stale.push(slug);
    }
  }
  expect(stale, "run node scripts/sync-optics.mjs").toEqual([]);
  expect(copies).toBeGreaterThanOrEqual(4);
});

it("replaces only what sits between the markers, without exporting it", () => {
  const block = opticsBlock(engine);
  expect(block).not.toMatch(/^export /m);
  const code = "before\n/* @optics start */\nold\n/* @optics end */\nafter\n";
  const next = embedOptics(code, block);
  if (next === null) throw new Error("markers not found");
  expect(next.startsWith("before\n/* @optics start */")).toBe(true);
  expect(next.endsWith("/* @optics end */\nafter\n")).toBe(true);
  expect(next).not.toContain("\nold\n");
});
