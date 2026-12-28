import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { expect, it as test } from "vitest";
import { APP_KIT_FILE, GAME_KIT_FILE, embedScreenKit, hasScreenKit, screenParts } from "../scripts/lib/screen-kit.mjs";

/** The kit is private. A public checkout has nothing to compare. */
const it = test.runIf(hasScreenKit());
const root = path.resolve(import.meta.dirname, "..");

it("keeps every screen on the current shared parts", () => {
  const stale: string[] = [];
  for (const tier of ["free", "pro"]) {
    const base = path.join(root, "registry", tier);
    if (!fs.existsSync(base)) continue;
    for (const slug of fs.readdirSync(base)) {
      const file = path.join(base, slug, `${slug}.tsx`);
      if (!fs.existsSync(file)) continue;
      const code = fs.readFileSync(file, "utf8");
      const next = embedScreenKit(code);
      if (next !== null && next !== code) stale.push(slug);
    }
  }
  expect(stale, "run node scripts/sync-screen-kit.mjs").toEqual([]);
});

it("carries the named parts and what they need, and nothing else", () => {
  const next = embedScreenKit("a\n/* @screen-kit IconButton */\nold\n/* @screen-kit end */\nb\n");
  expect(next).toContain("function IconButton(");
  expect(next).toContain("function Kbd(");
  expect(next).toContain("SCREEN_TONES");
  expect(next).not.toContain("function Modal(");
  expect(next).not.toMatch(/^export /m);
  expect(next).not.toContain("old");
  expect(next?.endsWith("/* @screen-kit end */\nb\n")).toBe(true);
  expect(() => embedScreenKit("/* @screen-kit Nope */\n/* @screen-kit end */")).toThrow(/Nope/);
});

it("only depends on parts that exist", () => {
  for (const source of [undefined, ...[APP_KIT_FILE, GAME_KIT_FILE].map((file) => fs.readFileSync(path.join(root, file), "utf8"))]) {
    const parts = screenParts(source) as Map<string, { needs: string[] }>;
    expect(parts.size).toBeGreaterThan(5);
    for (const [name, part] of parts) for (const need of part.needs) expect(parts.has(need), `${name} needs ${need}`).toBe(true);
  }
});

it("gives a native app the native parts", () => {
  const next = embedScreenKit("/* @app-kit Sheet */\n/* @app-kit end */\n");
  expect(next).toContain("function Sheet(");
  expect(next).toContain("function Glass(");
  expect(next).not.toContain("function Swipe(");
  expect(next).not.toContain("SCREEN_TONES");
});

test("keeps the shared parts out of the public repository", () => {
  expect(fs.existsSync(path.join(root, "lib/screen-kit.tsx"))).toBe(false);
  const tracked = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" });
  expect(tracked).not.toMatch(/(screen|app)-kit\.tsx/);
});
