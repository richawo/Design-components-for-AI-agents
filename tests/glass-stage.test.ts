import fs from "node:fs";
import path from "node:path";
import { parse } from "@babel/parser";
import { expect, it } from "vitest";

/* eslint-disable @typescript-eslint/no-explicit-any -- a loose walk over a syntax tree */
const root = path.resolve(import.meta.dirname, "..");

/** What every function in a file calls and renders, by name. */
function functionsOf(code: string) {
  const found = new Map<string, { calls: Set<string>; tags: Set<string> }>();
  const read = (name: string, node: any) => {
    const calls = new Set<string>(), tags = new Set<string>();
    const walk = (at: any) => {
      if (Array.isArray(at)) return at.forEach(walk);
      if (!at || typeof at.type !== "string") return;
      if (at.type === "CallExpression" && at.callee.type === "Identifier") calls.add(at.callee.name);
      if (at.type === "JSXOpeningElement" && at.name.type === "JSXIdentifier") tags.add(at.name.name);
      Object.values(at).forEach((next) => next && typeof next === "object" && walk(next));
    };
    walk(node);
    found.set(name, { calls, tags });
  };
  for (const raw of parse(code, { sourceType: "module", plugins: ["typescript", "jsx"] }).program.body as any[]) {
    const node = raw.type.startsWith("Export") ? raw.declaration : raw;
    if (node?.type === "FunctionDeclaration" && node.id) read(node.id.name, node);
    if (node?.type === "VariableDeclaration") for (const one of node.declarations) if (one.init && one.id.type === "Identifier") read(one.id.name, one.init);
  }
  return found;
}

/** Components that ask for glass in the same breath as they render the stage. The hook finds no stage there, and draws plain blur. */
function stageless(code: string) {
  const all = functionsOf(code), glass = new Set(["useGlass"]);
  for (let pass = 0; pass < 4; pass++) for (const [name, { calls }] of all) if (/^use[A-Z]/.test(name) && [...calls].some((call) => glass.has(call))) glass.add(name);
  return [...all].filter(([name, { calls, tags }]) => name !== "GlassStage" && tags.has("GlassStage") && [...calls].some((call) => glass.has(call))).map(([name]) => name);
}

it("notices glass asked for outside its stage", () => {
  expect(stageless("function A() { const g = useGlass({}); return <GlassStage><p ref={g} /></GlassStage>; }")).toEqual(["A"]);
  expect(stageless("function useSlab() { return useGlass({}); } function A() { const g = useSlab(); return <GlassStage><p ref={g} /></GlassStage>; }")).toEqual(["A"]);
  expect(stageless("function P() { const g = useGlass({}); return <p ref={g} />; } function A() { return <GlassStage><P /></GlassStage>; }")).toEqual([]);
});

it("draws every pane as real glass", () => {
  const wrong: string[] = [];
  for (const tier of ["free", "pro"]) {
    const base = path.join(root, "registry", tier);
    if (!fs.existsSync(base)) continue;
    for (const slug of fs.readdirSync(base)) {
      const file = path.join(base, slug, `${slug}.tsx`);
      if (!fs.existsSync(file)) continue;
      const code = fs.readFileSync(file, "utf8");
      if (code.includes("/* @optics start */")) wrong.push(...stageless(code).map((name) => `${slug}: ${name}`));
    }
  }
  expect(wrong, "call useGlass in a component inside GlassStage").toEqual([]);
});
