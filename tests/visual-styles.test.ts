import { expect, it } from "vitest";
import { openingTheme, parseStyleChoice, parseVisualStyle, shownStyle, styleInstallText, stylePageQuery, supportsVisualStyle, visualStyleQuery, VISUAL_STYLE_IDS } from "../lib/visual-styles";

it("opens the original without a choice, and Glass for the style it replaced", () => {
  expect(parseVisualStyle("crayon")).toBe("glass");
  for (const value of [undefined, null, "", "original"]) expect(parseVisualStyle(value)).toBe("original");
  expect(parseVisualStyle("glass")).toBe("glass");
  for (const value of ["Glass", "../glass", {}, 3]) expect(parseVisualStyle(value)).toBeNull();
  expect(VISUAL_STYLE_IDS).toEqual(["original", "glass"]);
});
it("carries the style alone in links and installs", () => {
  expect(visualStyleQuery("original")).toBe("");
  expect(visualStyleQuery("glass")).toBe("?visualStyle=glass");
  const text = styleInstallText({ slug: "hero-terminal-agent" });
  expect(text).toContain("https://design.yaps.ai/r/styles/glass/{name}.json");
  expect(text).toContain("npx shadcn@latest add @design-for-ai-glass/hero-terminal-agent");
  expect(text).not.toContain("theme");
});
it("only offers a style where the component has it", () => {
  expect(supportsVisualStyle({ visualStyles: ["original"] }, "glass")).toBe(false);
  expect(supportsVisualStyle({ visualStyles: ["original", "glass"] }, "glass")).toBe(true);
  expect(supportsVisualStyle({}, "original")).toBe(true);
});

it("opens Pro components in Glass and free ones in Original until someone chooses", () => {
  expect(shownStyle(null, { tier: "pro", recorded: true })).toBe("glass");
  expect(shownStyle(null, { tier: "free", recorded: true })).toBe("original");
  // No recording yet, or a component that keeps its own look.
  expect(shownStyle(null, { tier: "pro", recorded: false })).toBe("original");
  expect(shownStyle(null, { tier: "pro", supported: false, recorded: true })).toBe("original");
});
it("applies a choice to every component that supports it", () => {
  for (const tier of ["free", "pro"] as const) {
    expect(shownStyle("glass", { tier })).toBe("glass");
    expect(shownStyle("original", { tier, recorded: true })).toBe("original");
    expect(shownStyle("glass", { tier, supported: false })).toBe("original");
  }
});
it("treats a missing or unknown choice as not chosen, and keeps a saved Crayon choice as Glass", () => {
  expect(parseStyleChoice("crayon")).toBe("glass");
  for (const value of [null, undefined, "", "constructor", "../glass"]) expect(parseStyleChoice(value)).toBeNull();
  expect(parseStyleChoice("original")).toBe("original");
});
it("opens some components light in Glass and never changes the original", () => {
  expect(openingTheme({ theme: "dark", glassTheme: "light" }, "glass")).toBe("light");
  expect(openingTheme({ theme: "dark", glassTheme: "light" }, "original")).toBe("dark");
  expect(openingTheme({ theme: "dark" }, "glass")).toBe("dark");
});
it("links to a page that opens in the style it describes", () => {
  expect(stylePageQuery("original", "pro")).toBe("?visualStyle=original");
  expect(stylePageQuery("glass", "pro")).toBe("");
  expect(stylePageQuery("glass", "free")).toBe("?visualStyle=glass");
  expect(stylePageQuery("original", "free")).toBe("");
});
