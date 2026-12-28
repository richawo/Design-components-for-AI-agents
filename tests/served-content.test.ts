import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { unpackContent } from "../scripts/lib/content-pack.mjs";
import { packPublicContent } from "../scripts/lib/public-content-partitions.mjs";
import { articleHead, assertArticleText, servePublicContent, writeArticleText } from "../scripts/lib/served-content.mjs";
import { articleFiles, articleHeads, articleText, blogLocales } from "@/lib/blog/runtime";

const folders: string[] = [];
afterEach(() => { for (const folder of folders.splice(0)) fs.rmSync(folder, { recursive: true, force: true }); });
const folder = () => { const made = fs.mkdtempSync(path.join(os.tmpdir(), "dfa-served-")); folders.push(made); return made; };
const article = (title: string, body: string) => `---\ntitle: ${title}\ndate: 2026-12-01\nheroPrompt: never shown in a list\n---\n${body}`;
const fixture = () => packPublicContent({
  blog: { "a.md": article("First", "one two three") },
  localizedBlog: { ar: { "a.md": article("الأول", "نص المقال") } },
  docs: { "install.md": "# Install" },
});
const generated = (name: string) => JSON.parse(fs.readFileSync(new URL(`../registry/__generated__/${name}`, import.meta.url), "utf8"));

describe("article texts beside the Worker", () => {
  it("keeps front matter in the Worker and every text out of it", () => {
    const { served, files } = servePublicContent(fixture());
    expect(unpackContent(served.locales.en.heads)).toEqual({ "a.md": { title: "First", date: "2026-12-01", words: 3 } });
    const carried = JSON.stringify([served.core, ...Object.values(served.locales).map((entry) => entry.heads)].map(unpackContent));
    expect(carried).toContain("# Install");
    expect(carried).not.toContain("one two three");
    expect(carried).not.toContain("نص المقال");
    expect(files.size).toBe(2);
    // Wrangler packs files with these endings into the Worker wherever it finds them.
    for (const asset of files.keys()) expect(asset).not.toMatch(/\.(?:js|mjs|cjs|wasm|txt|html|sql|bin)$/);
  });

  it("reads dates as days, whichever way they were written", () => {
    expect(articleHead("---\ndate: 2026-12-01\ndateModified: \"2026-12-02\"\n---\n")).toMatchObject({ date: "2026-12-01", dateModified: "2026-12-02" });
  });

  it("stops an upload when a text is missing, damaged or left over", () => {
    const root = folder(), packed = fixture(), { files } = servePublicContent(packed), assets = path.join(root, "public");
    expect(() => assertArticleText(assets, packed)).toThrow();
    writeArticleText(root, files);
    expect(assertArticleText(assets, packed).files).toBe(2);
    const one = path.join(assets, [...files.keys()][0]), whole = fs.readFileSync(one);
    fs.writeFileSync(one, whole.subarray(1));
    expect(() => assertArticleText(assets, packed)).toThrow(/damaged/);
    writeArticleText(root, files);
    fs.writeFileSync(path.join(path.dirname(one), "old.article"), "x");
    expect(() => assertArticleText(assets, packed)).toThrow();
    writeArticleText(root, files);
    expect(assertArticleText(assets, packed).files).toBe(2);
  });

  it("carries far less than the texts it leaves out", () => {
    const served = generated("content-served.json"), bytes = JSON.stringify(served).length;
    if (!Object.keys(served.locales).length || !articleFiles().length) return;
    expect(bytes).toBeLessThan(JSON.stringify(generated("content-packed.json")).length / 5);
  });

  it("gives every article of every language back exactly, with its own front matter", async () => {
    const complete = generated("content.json");
    for (const { code } of blogLocales()) {
      const original = (code === "en" ? complete.blog : complete.localizedBlog[code]) as Record<string, string>, heads = articleHeads(code);
      expect(articleFiles(code)).toEqual(Object.keys(original));
      for (const [file, raw] of Object.entries(original)) {
        if (await articleText(file, code) !== raw) throw new Error(`${code}/${file} changed`);
        expect(heads[file]).toEqual(articleHead(raw));
      }
    }
    expect(await articleText("not-an-article.md")).toBeNull();
    expect(await articleText("a.md", "not-a-language")).toBeNull();
  }, 120_000);
});
