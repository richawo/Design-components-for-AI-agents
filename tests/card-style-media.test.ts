import { expect, it } from "vitest";
import { cardStyleMedia } from "../lib/card-style-media";

const original = { thumb: "/previews/example.webp", srcSet: "/small.webp 480w", video: { mp4: "/example.mp4", webm: null } };
const glass = { thumb: "/style-previews/glass/example.webp?v=123", video: { mp4: "/style-previews/glass/example.mp4?v=456", webm: null } };

it("keeps the selected style animated with its own recording and matching poster", () => {
  expect(cardStyleMedia(original, { glass }, "glass")).toEqual({
    ...glass, srcSet: undefined, compact: false,
  });
  expect(original.srcSet).toBe("/small.webp 480w");
  expect(original.video).not.toBeNull();
});

it("restores Original media and keeps a usable fallback if style pixels are absent", () => {
  expect(cardStyleMedia(original, { glass }, "original")).toBe(original);
  expect(cardStyleMedia(original, undefined, "glass")).toBe(original);
});

it("keeps an older prefetched poster map usable during a deployment", () => {
  expect(cardStyleMedia(original, { glass: glass.thumb }, "glass")).toEqual({
    thumb: glass.thumb, srcSet: undefined, video: null, compact: false,
  });
});

it("never covers a styled poster with an Original recording when a public clone lacks a take", () => {
  expect(cardStyleMedia(original, { glass: { ...glass, video: null } }, "glass").video).toBeNull();
});

it("uses the smaller styled take in a conveyor and accounts full-size fallbacks honestly", () => {
  const conveyorVideo = { mp4: "/style-previews/glass/conveyor/example.hash.mp4", webm: null };
  expect(cardStyleMedia({ ...original, compact: true }, { glass: { ...glass, conveyorVideo } }, "glass")).toEqual({
    thumb: glass.thumb, srcSet: undefined, video: conveyorVideo, compact: true,
  });
  expect(cardStyleMedia({ ...original, compact: true }, { glass }, "glass")).toEqual({
    ...glass, srcSet: undefined, compact: false,
  });
  expect(cardStyleMedia(original, { glass: { ...glass, conveyorVideo } }, "glass").video).toBe(glass.video);
});
