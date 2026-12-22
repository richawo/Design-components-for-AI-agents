import { expect, it } from "vitest";
import { renameRetired } from "../scripts/lib/retired-names.mjs";

it("shows the current name in every edition and leaves the reviewed source alone", () => {
  const source = { ui: { fr: 1 }, blog: { "style.md": "The optional Crayon style requires Pro.", "tools.md": "Pencils" }, localizedBlog: { ko: { "style.md": "선택 사항인 Crayon 스타일" }, fr: { "tools.md": "Crayon gras" } } };
  expect(renameRetired(source)).toEqual({ ui: { fr: 1 }, blog: { "style.md": "The optional Glass style requires Pro.", "tools.md": "Pencils" }, localizedBlog: { ko: { "style.md": "선택 사항인 Glass 스타일" }, fr: { "tools.md": "Crayon gras" } } });
  expect(source.blog["style.md"]).toContain("Crayon");
});
