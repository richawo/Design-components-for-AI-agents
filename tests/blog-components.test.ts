import { describe, expect, it } from "vitest";
import index from "@/registry/__generated__/index.json";
import { matchingComponents } from "@/lib/blog/matching-components";
import { getComponent } from "@/lib/registry";

const SLUGS = ["react-chart-component", "react-chat-ui-components", "best-pricing-section-components", "21st-dev-component-alternatives", "react-native-onboarding", "zzz-unmatched-subject"];

describe("components in articles", () => {
  it.each(SLUGS)("offers a working free component and never a locked preview for %s", (slug) => {
    const { live, cards } = matchingComponents(slug);
    expect(live).toMatchObject({ tier: "free", platform: "web", hasSource: true });
    expect(live!.previewHeight).toBeLessThanOrEqual(720);
    expect(cards.map((card) => card.tier)).toEqual(["free", "pro"]);
    expect(cards.map((card) => card.slug)).not.toContain(live!.slug);
  });

  it("follows the subject and leaves out the article's own example", () => {
    const { live } = matchingComponents("react-chart-component");
    expect(`${live!.slug} ${live!.category} ${live!.tags.join(" ")}`).toMatch(/chart/i);
    expect(matchingComponents("react-chart-component", live!.slug).live!.slug).not.toBe(live!.slug);
    expect(getComponent(live!.slug)).toBeDefined();
    expect(index.length).toBeGreaterThan(300);
  });
});
