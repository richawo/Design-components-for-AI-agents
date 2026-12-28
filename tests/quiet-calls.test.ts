import fs from "node:fs";
import { expect, it } from "vitest";

// Some demos carry a real 999 or 112 link. The page every preview renders on must keep them from dialling.
it("keeps phone links in previews from placing a call", () => {
  expect(fs.readFileSync("app/preview/[slug]/page.tsx", "utf8")).toMatch(/<QuietCalls notice=/);
  const guard = fs.readFileSync("components/site/quiet-calls.tsx", "utf8");
  expect(guard).toMatch(/href\^="tel:" i/);
  expect(guard).toMatch(/preventDefault\(\)/);
  expect(guard).toMatch(/addEventListener\("click", onClick, true\)/);
});
