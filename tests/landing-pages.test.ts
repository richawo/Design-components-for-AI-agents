// The whole landing pages: one file each, every section a prop, and nothing on
// them that a customer could mistake for real proof.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import index from "@/registry/__generated__/index.json";

const pages = [
  { slug: "landing-glass-ai", sections: ["proof", "compare", "dates", "privacy", "reply", "pricing", "questions", "closing"] },
  { slug: "landing-developer-tool", sections: ["proof", "retries", "sleep", "fair", "log", "pricing", "questions", "closing"] },
  { slug: "landing-mobile-app", sections: ["story", "week", "fridge", "serve", "reviews", "pricing", "questions", "closing"] },
];
const folder = (slug: string) => path.join("registry/pro", slug);
// The private source isn't there in a public checkout.
const present = pages.filter(({ slug }) => fs.existsSync(folder(slug)));

describe.skipIf(!present.length).each(present)("$slug", ({ slug, sections }) => {
  const read = (name: string) => fs.readFileSync(path.join(folder(slug), name), "utf8");
  const source = read(`${slug}.tsx`), meta = JSON.parse(read("meta.json")), prompt = read("prompt.md");
  const propsType = source.slice(source.indexOf(`Props = {`), source.indexOf("\n};", source.indexOf("Props = {")));

  it("is published as a whole landing page", () => {
    expect(meta).toMatchObject({ kind: "block", blockType: "landing-page", tier: "pro" });
    expect(index.some((entry) => entry.slug === slug)).toBe(true);
  });

  it("lives in one file and brings no other packages", () => {
    const from = [...source.matchAll(/from "([^"]+)"/g)].map((match) => match[1]);
    expect(from.filter((name) => !["react", "motion/react", "lucide-react", "three"].includes(name))).toEqual([]);
  });

  it("passes every section in as a prop, and lets null remove it", () => {
    for (const section of sections) {
      expect(propsType, section).toMatch(new RegExp(`\\b${section}\\?: .*\\| null;$`, "m"));
      expect(source, section).toContain(`{${section} && <`);
      expect(prompt, section).toContain(`\`${section}\``);
    }
  });

  it("documents every prop it takes, and only those", () => {
    const taken = [...propsType.matchAll(/^ {2}(\w+)\??:/gm)].map((match) => match[1]).sort();
    expect(meta.props.map((prop: { name: string }) => prop.name).sort()).toEqual(taken);
  });

  it("marks its sample proof as a placeholder", () => {
    expect(source).toMatch(/placeholder: true/);
    expect(source).toMatch(/placeholder && .*<Placeholder/);
  });

  it("speaks plainly, and claims nothing it can't show", () => {
    expect(source).not.toMatch(/supercharge|unleash|revolution|seamless|game.?chang|cutting.edge|next.gen|trusted by|loved by|lorem/i);
    expect(source).not.toMatch(/\d[\d,.]*\s?(\+|k\+|million|m\+)\s?(users|teams|customers|downloads|reviews)/i);
    expect(source + prompt + read("prompt.json") + read("meta.json")).not.toContain("\u2014");
  });

  it("loads nothing from elsewhere", () => {
    expect(source).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
    expect(source).not.toMatch(/\bfetch\(/);
  });
});
