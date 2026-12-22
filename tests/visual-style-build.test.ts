import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { makeStyledSource, styleRoots } from "../scripts/lib/glass/compile.mjs";
import { glassCss, parseGlassKey } from "../scripts/lib/glass/css.mjs";
import { inksFor, readable } from "../scripts/lib/glass/ink.mjs";
import { luminance } from "../scripts/lib/glass/tune.mjs";

const lights = { dusk: { scene: "dark", tint: "27 30 66", image: "data:image/avif;base64,ZGFyaw==" }, pearl: { scene: "light", tint: "250 250 254", image: "data:image/avif;base64,cGFsZQ==" } } as const;
const entry = { light: "dusk", pale: "pearl", tone: "dark" as const, themed: true, dark: { density: 0.7 }, lightTone: { density: 0.6 }, rules: { pane: [".bg-\\(--w-surface\\)"], stage: [".bg-black"], "dark/step:0.06": [".bg-\\(--w-raised\\)"], "light/step:-0.04": [".bg-\\(--w-raised\\)"], "step:0.08@(hover: hover)": [".hover\\:bg-\\(--w-raised\\):hover"] } };
const pack = { css: "/* licensed fixture */", prompt: "Keep the keyboard interaction.", material: { blur: "28px" }, lights, map: { test: entry } };
const meta = { slug: "test", platform: "web", usage: "<Widget />" };
const source = (code: string) => ({ slug: "test", code, prompt: "Base brief.", promptJson: '{"purpose":"Test"}' });

describe("Glass compilation", () => {
  it("marks named and demo exports while preserving callbacks, imports and values", () => {
    const value = makeStyledSource(meta, source('"use client";\nimport { useState } from "react";\nexport function Widget({ onClick, theme = "dark" }: { onClick: () => void; theme?: "light" | "dark" }) { return <button className="bg-(--w-surface)" onClick={onClick}>Run</button>; }\nexport default function Demo() { return <div className="bg-black"><Widget onClick={() => {}} /></div>; }'), pack)!;
    expect(value.code.startsWith('"use client";\nimport { useState } from "react";')).toBe(true);
    expect(value.code).toContain('onClick={onClick} data-dfa-style="glass" data-dfa-tone={theme}>Run');
    expect(value.code).toContain('<div className="bg-black" data-dfa-style="glass">');
    expect(value.code.match(/<style>\{DFA_GLASS_CSS\}<\/style>/g)).toHaveLength(2);
    expect(value.prompt).toBe("Base brief.\n\n## Glass visual style (Pro)\n\nKeep the keyboard interaction.");
    expect(JSON.parse(value.promptJson)).toMatchObject({ purpose: "Test", visualStyle: { id: "glass", tier: "pro" } });
  });
  it("adds no script, font, dependency or outside request", () => {
    const base = source('export function Widget() { return <section>Hello</section>; }'), value = makeStyledSource(meta, base, pack)!;
    const added = value.code.replace(base.code, "");
    expect(added).not.toMatch(/\bimport\b|useEffect|@font-face|https?:|<script/);
    for (const url of value.styleCss.match(/url\([^)]*\)/g) ?? []) expect(url).toMatch(/^url\("data:image\//);
  });
  it("leaves empty states, nested functions and source media intact", () => {
    const value = makeStyledSource(meta, source('export function Widget(){ if (!open) return null; const helper=()=> <span>Helper</span>; return <section><img src="/real-product.png" />{helper()}</section> }'), pack)!;
    expect(value.code.match(/data-dfa-style="glass"/g)!.length).toBe(1);
    expect(value.code).toContain("return null;");
    expect(value.code).toContain('src="/real-product.png"');
    expect(value.code).toContain("()=> <span>Helper</span>");
  });
  it("covers SVG, portals, aliased exports and custom component roots", () => {
    expect(styleRoots(meta, "export function Widget(){return <svg/>}")).toHaveLength(1);
    expect(styleRoots(meta, "export function Widget(){return createPortal(<div/>, document.body)}")).toHaveLength(1);
    expect(styleRoots(meta, "function Widget(){return <Provider><div/></Provider>} export {Widget};")).toHaveLength(1);
    expect(makeStyledSource(meta, source("function Widget(){return <Provider><div/></Provider>} export {Widget};"), pack)!.code).toContain('<div data-dfa-style="glass" style={{display:"contents"}}><Provider>');
  });
  it("follows a theme held on a props object, and states a light component's tone", () => {
    expect(makeStyledSource(meta, source("export function Widget(props:{theme?:string}){const dark=props.theme!=='light';return <div>{String(dark)}</div>}"), pack)!.code).toContain("data-dfa-tone={props.theme}");
    expect(makeStyledSource(meta, source("export function Widget(){return <div/>}"), { ...pack, map: { test: { ...entry, tone: "light", themed: false } } })!.code).toContain('data-dfa-tone="light"');
  });
  it("opens a component light by changing its own default, and refuses when it cannot", () => {
    const light = { ...pack, map: { test: { ...entry, prefer: "light" } } }, code = 'export function Widget({ theme = "dark" }: { theme?: "light" | "dark" }) { return <div>{theme}</div>; }\nexport default function Demo(props: { theme?: string }) { const theme = props.theme ?? "dark"; return <Widget theme={theme === "dark" ? "dark" : "light"} />; }';
    const value = makeStyledSource(meta, source(code), light)!;
    expect(value.code).toContain('Widget({ theme = "light" }'); expect(value.code).toContain('props.theme ?? "light"'); expect(value.code).toContain('theme === "dark" ? "dark"');
    expect(JSON.parse(value.promptJson).visualStyle.opens).toBe("light");
    expect(() => makeStyledSource(meta, source("export function Widget(){return <div/>}"), light)).toThrow("no theme default");
  });
  it("offers nothing for native components or any outside the reviewed map", () => {
    expect(makeStyledSource({ ...meta, platform: "mobile" }, source("export function Widget(){return <View/>}"), pack)).toBeNull();
    expect(makeStyledSource({ ...meta, slug: "unreviewed" }, source("export function Widget(){return <div/>}"), pack)).toBeNull();
  });
});

describe("Glass stylesheet", () => {
  const { css } = glassCss(entry, pack);
  it("scopes every rule to a Glass root", () => {
    for (const rule of css.replace(pack.css, "").replace(/url\("[^"]*"\)/g, "url()").matchAll(/(?:^|\}|\{)\s*([^{}@]+)\{/g)) expect(rule[1]).toContain('[data-dfa-style="glass"]');
  });
  it("orders resting paint before hover, so hover always wins", () => {
    expect(css.indexOf(":hover")).toBeGreaterThan(css.lastIndexOf(".bg-\\(--w-raised\\))"));
  });
  it("gives each tone its own light and steps, and a single-theme component one light", () => {
    expect(css).toContain(lights.dusk.image); expect(css).toContain(lights.pearl.image);
    const one = glassCss({ ...entry, themed: false }, pack).css;
    expect(one).toContain(lights.dusk.image); expect(one).not.toContain(lights.pearl.image);
  });
  it("keeps focus rings and lets people replace the backdrop", () => {
    expect(css).toMatch(/box-shadow:var\(--tw-ring-shadow,/);
    expect(css).toContain("var(--glass-stage,");
  });
  it("lifts only the colours that need it, and keeps a faded variable following its tile", () => {
    const inks = { painted: ["--w-ink"], vars: { "--w-ink": { color: [244, 244, 242, 1], inline: true }, "--w-red": { color: [220, 60, 50, 1], inline: true } }, rules: [
      { sel: ".text-ink", media: null, prop: "color", raw: "var(--w-ink)", firm: false, color: [244, 244, 242, 1], container: false },
      { sel: ".text-ink-60", media: null, prop: "color", raw: "color-mix(in oklab, var(--w-ink) 40%, transparent)", firm: false, color: [244, 244, 242, 0.4], container: false },
    ] };
    const out = inksFor({ inks, code: 'text-ink text-ink-60 style={{ color: "var(--w-red)" }}', tone: "dark", ground: 0.05 });
    // A white tile inside a dark card swaps --w-ink, so neither rule may freeze its colour.
    expect(out.rules.find((r) => r[0] === ".text-ink")?.[1]).toBe("color:var(--w-ink)");
    expect(out.rules.find((r) => r[0] === ".text-ink-60")?.[1]).toMatch(/^color:color-mix\(in oklab,var\(--w-ink\) [4-9]\d%,transparent\)$/);
    // The accent keeps painting its dots: only text set in it changes.
    expect(out.vars["--w-red"]).toBeUndefined(); expect(out.text["var(--w-red)"]).toBeDefined();
    const chip = inksFor({ inks, code: 'text-ink style={{ color: "var(--w-red)" }}', tone: "dark", ground: 0.05, marks: [{ color: [220, 60, 50], ground: 0.12 }] });
    const lift = (hex: string) => luminance([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
    expect(lift(chip.text["var(--w-red)"][1])).toBeGreaterThan(lift(out.text["var(--w-red)"][1]));
  });
  it("strengthens quiet text without touching the colours of white buttons, and keeps hover in charge", () => {
    const muted = readable([139, 139, 147, 1], "dark", 0.05, [12, 12, 15])!;
    expect((luminance(muted) + 0.05) / 0.1).toBeGreaterThanOrEqual(4.5);
    expect(luminance(readable([92, 92, 100, 1], "dark", 0.05, [12, 12, 15])!)).toBeLessThanOrEqual(luminance(muted));
    expect(readable([10, 10, 11, 1], "dark", 0.05, [12, 12, 15])).toBeNull();
    const styled = glassCss({ ...entry, ink: { dark: { vars: { "--w-muted": { value: "#b4b4bb" } }, rules: [[".text-x", "color:#b4b4bb", null], [".hover\\:text-white:hover", "color:#ffffff", "(hover: hover)"]] } } }, pack).css;
    expect(styled).toContain('--w-muted:#b4b4bb!important'); expect(styled.indexOf(".hover\\:text-white:hover")).toBeGreaterThan(styled.indexOf(".text-x"));
  });
  it("rejects unknown rules and lights", () => {
    expect(() => parseGlassKey("sparkle")).toThrow("Unknown Glass rule");
    expect(() => glassCss({ ...entry, light: "pearl" }, pack)).toThrow("unknown light");
  });
});

const dir = path.resolve("registry/pro/_styles/glass");
describe.skipIf(!fs.existsSync(path.join(dir, "map.json")))("reviewed Glass material", () => {
  const read = (name: string) => fs.readFileSync(path.join(dir, name), "utf8");
  it("keeps every light small and offers real variety", () => {
    const all = Object.values(JSON.parse(read("lights.json"))) as { scene: string; image: string }[];
    expect(all.filter((l) => l.scene === "dark").length).toBeGreaterThanOrEqual(6);
    for (const light of all) expect(Buffer.from(light.image.split(",")[1], "base64").length).toBeLessThanOrEqual(4096);
  });
  it("compiles every entry, with fallbacks for reduced transparency and missing blur", () => {
    const real = { css: read("style.css"), lights: JSON.parse(read("lights.json")) }, map = JSON.parse(read("map.json"));
    expect(Object.keys(map).length).toBeGreaterThan(200);
    for (const [slug, e] of Object.entries(map)) { const { css } = glassCss(e as never, real); expect(css.replace(/url\([^)]*\)/g, ""), slug).not.toMatch(/undefined|NaN|§/); }
    expect(real.css).toContain("prefers-reduced-transparency:reduce");
    expect(real.css).toContain("prefers-contrast:more");
    expect(real.css).toContain("@supports not");
  });
});

it("keeps styled source and material out of public files", () => {
  const files = fs.readdirSync(path.resolve("public/r")).filter((f) => f.endsWith(".json"));
  expect(files.length).toBeGreaterThan(50);
  for (const name of files) expect(fs.readFileSync(path.resolve("public/r", name), "utf8"), name).not.toMatch(/DFA_GLASS_CSS|--glass-density|data-dfa-tone/);
});
