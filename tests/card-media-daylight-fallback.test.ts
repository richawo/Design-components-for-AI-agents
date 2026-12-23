import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { CardMedia } from "../components/site/card-media";

vi.mock("../components/site/component-style", () => ({
  useComponentStyle: () => ({ choice: "glass" }),
}));

const media = {
  name: "Original-only recording",
  tier: "pro" as const,
  platform: "web" as const,
  priority: false,
  thumb: "/previews/example.webp",
  srcSet: "/card-previews/example.webp 480w",
  video: { mp4: "/previews/example.mp4", webm: null },
  daylight: {
    original: { thumb: "/previews/light/example.webp", mp4: "/previews/light/example.mp4" },
  },
};

it("keeps an original-only card in its light recording after an explicit Glass choice", () => {
  const html = renderToStaticMarkup(createElement(CardMedia, media));
  expect(html).toContain('src="/previews/light/example.webp"');
  expect(html).not.toContain("srcSet=");
  expect(html).not.toContain('src="/previews/example.webp"');
});

it("still chooses the light Glass recording when the card has that style", () => {
  const html = renderToStaticMarkup(createElement(CardMedia, {
    ...media,
    styleMedia: { glass: { thumb: "/glass/example.webp", video: { mp4: "/glass/example.mp4", webm: null } } },
    daylight: { ...media.daylight, glass: { thumb: "/glass/light/example.webp", mp4: "/glass/light/example.mp4" } },
  }));
  expect(html).toContain('src="/glass/light/example.webp"');
  expect(html).not.toContain('src="/previews/light/example.webp"');
});
