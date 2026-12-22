import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { stylePreviewManifest } from "../scripts/lib/style-previews.mjs";

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "style-posters-"));
  roots.push(root);
  const directory = path.join(root, "public/style-previews/glass/v1");
  fs.mkdirSync(directory, { recursive: true });
  return { root, file: path.join(directory, "example.webp"), recording: path.join(directory, "example.mp4") };
}

it("publishes matched, independently versioned posters and recordings only for supported components", () => {
  const { root, file, recording } = fixture(); fs.writeFileSync(file, "pixel-fixture");
  fs.writeFileSync(recording, "recording-fixture");
  fs.writeFileSync(path.join(path.dirname(file), "unpublished.webp"), "draft");
  const first = stylePreviewManifest(root, { glass: ["example"] }, { required: true });
  expect(Object.keys(first)).toEqual(["example"]);
  expect(first.example.glass.thumb).toMatch(/^\/style-previews\/glass\/v1\/example.webp\?v=[a-f0-9]{16}$/);
  expect(first.example.glass.video?.mp4).toMatch(/^\/style-previews\/glass\/v1\/example.mp4\?v=[a-f0-9]{16}$/);
  fs.writeFileSync(file, "new-pixel-fixture");
  const second = stylePreviewManifest(root, { glass: ["example"] });
  expect(second.example.glass.thumb).not.toEqual(first.example.glass.thumb);
  expect(second.example.glass.video).toEqual(first.example.glass.video);
  fs.writeFileSync(recording, "new-recording-fixture");
  const third = stylePreviewManifest(root, { glass: ["example"] });
  expect(third.example.glass.thumb).toEqual(second.example.glass.thumb);
  expect(third.example.glass.video).not.toEqual(second.example.glass.video);
});

it("rejects incomplete production coverage, empty files and paths outside the style directory", () => {
  const { root, file, recording } = fixture();
  expect(() => stylePreviewManifest(root, { glass: ["example"] }, { required: true })).toThrow("Missing style preview media");
  expect(stylePreviewManifest(root, { glass: ["example"] })).toEqual({});
  fs.writeFileSync(file, "pixel-fixture");
  expect(() => stylePreviewManifest(root, { glass: ["example"] }, { required: true })).toThrow("glass/v1/example.mp4");
  fs.writeFileSync(recording, "");
  expect(() => stylePreviewManifest(root, { glass: ["example"] })).toThrow("Empty style preview: glass/v1/example.mp4");
  fs.writeFileSync(file, "");
  expect(() => stylePreviewManifest(root, { glass: ["example"] })).toThrow("Empty style preview");
  expect(() => stylePreviewManifest(root, { "../secret": ["example"] })).toThrow("Invalid preview style");
  expect(() => stylePreviewManifest(root, { glass: ["../secret"] })).toThrow("Invalid preview slug");
});

it("requires the selected material version instead of reusing an earlier set", () => {
  const { root, file, recording } = fixture(); fs.writeFileSync(file, "old pixels"); fs.writeFileSync(recording, "old movie");
  expect(() => stylePreviewManifest(root, { glass: ["example"] }, { required: true, previewVersion: 2 })).toThrow("glass/v2/example.mp4");
  const next = path.join(path.dirname(file), "../v2"); fs.mkdirSync(next);
  fs.writeFileSync(path.join(next, "example.webp"), "new pixels"); fs.writeFileSync(path.join(next, "example.mp4"), "new movie");
  expect(stylePreviewManifest(root, { glass: ["example"] }, { required: true, previewVersion: 2 }).example.glass.video?.mp4).toContain("/glass/v2/example.mp4?v=");
  expect(() => stylePreviewManifest(root, { glass: ["example"] }, { previewVersion: 0 })).toThrow("Invalid preview version");
});
