import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { glassDir, glassLibrary } from "../scripts/lib/glass/library.mjs";

const root = process.cwd(), file = path.join(glassDir(root), "map.json");
type Entry = { rules?: Record<string, string[]> };

/** The class names one selector asks for, as they are written in source. */
const classes = (selector: string) => [...selector.matchAll(/\.((?:\\.|[\w-])+)/g)].map((m) => m[1].replace(/\\(.)/g, "$1"));

/**
 * Glass finds surfaces by the classes their source gives them. Repaint or
 * reflow a component and its rule matches nothing: the lit stage goes black, or
 * a pane turns opaque, with no error anywhere. The cure is in docs/COMPONENT_STYLES.md.
 */
describe.skipIf(!fs.existsSync(file))("the Glass map", () => {
  it("only names classes its components still have", () => {
    const library = glassLibrary(root), map = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, Entry>;
    const lost: string[] = [];
    for (const [slug, entry] of Object.entries(map)) {
      const code = library.get(slug)?.code;
      if (!code) continue;
      for (const [role, selectors] of Object.entries(entry.rules ?? {})) for (const selector of selectors) {
        const gone = classes(selector).filter((name) => !code.includes(name));
        if (gone.length) lost.push(`${slug} ${role}: ${gone.join(" ")}`);
      }
    }
    expect(lost, "Refit these: node scripts/classify-glass.mjs <slug>, then build-glass-map and review-glass --fit").toEqual([]);
  });
});
