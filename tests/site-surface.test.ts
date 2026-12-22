import { expect, it } from "vitest";
import { surfaceProp } from "../lib/site-surface";
import { SITE_THEME_BOOTSTRAP, SITE_THEME_KEY } from "../lib/site-theme-bootstrap";

const control = (prop: string, options: string[]) => ({ prop, label: prop, kind: "segmented" as const, options: options.map((value) => ({ value, label: value })), default: options[0] });

it("finds the control that turns a component light or dark", () => {
  expect(surfaceProp([control("theme", ["dark", "light"])] as never)).toBe("theme");
  expect(surfaceProp([control("size", ["light", "dark"]), control("tone", ["dark", "light"])] as never)).toBe("tone");
  expect(surfaceProp([control("tone", ["calm", "loud"])] as never)).toBeUndefined();
  expect(surfaceProp(undefined)).toBeUndefined();
});

it("opens light unless the visitor chose dark, even with storage blocked", () => {
  const open = (stored: string | null, blocked = false) => {
    const document = { documentElement: { dataset: {} as Record<string, string> } };
    const localStorage = { getItem: (key: string) => { if (blocked) throw new Error("blocked"); return key === SITE_THEME_KEY ? stored : null; } };
    new Function("document", "localStorage", SITE_THEME_BOOTSTRAP)(document, localStorage);
    return document.documentElement.dataset.theme;
  };
  expect(open(null)).toBeUndefined();
  expect(open("light")).toBeUndefined();
  expect(open("dark")).toBe("dark");
  expect(open("dark", true)).toBeUndefined();
});
