/**
 * Where the interface sits in a Glass recording. The light fills the whole
 * stage and moves, so pixels can't tell where a component ends. The recorder
 * asks the page instead, after every step, and gallery cards use the answer.
 *
 * content/style-frames.json: { slug: [left, top, right, bottom] } in percent.
 */
import fs from "node:fs";
import path from "node:path";

export const styleFramesFile = (root) => path.join(root, "content/style-frames.json");

/** Runs in the page: the box around everything someone would call the component, in pixels. */
export function interfaceBox() {
  const wide = innerWidth, tall = innerHeight, box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const node of document.body.querySelectorAll("*")) {
    if (node.closest(".dfa-cursor") || (node.ownerSVGElement && node.tagName !== "text")) continue;
    const media = /^(IMG|VIDEO|CANVAS|INPUT|TEXTAREA|BUTTON|svg)$/.test(node.tagName);
    const text = !media && [...node.childNodes].some((child) => child.nodeType === 3 && child.data.trim());
    const style = getComputedStyle(node), pane = style.backdropFilter && style.backdropFilter !== "none";
    if (!(media || text || pane) || !node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = node.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || (r.width > wide * 0.94 && r.height > tall * 0.94)) continue;
    let left = Math.max(0, r.left), top = Math.max(0, r.top), right = Math.min(wide, r.right), bottom = Math.min(tall, r.bottom);
    for (let up = node.parentElement; up && up !== document.body; up = up.parentElement) {
      if (getComputedStyle(up).overflow === "visible") continue;
      const c = up.getBoundingClientRect();
      left = Math.max(left, c.left); top = Math.max(top, c.top); right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom);
    }
    if (right - left < 2 || bottom - top < 2) continue;
    box[0] = Math.min(box[0], left); box[1] = Math.min(box[1], top); box[2] = Math.max(box[2], right); box[3] = Math.max(box[3], bottom);
  }
  return box[2] > box[0] ? box : null;
}

/** The union of those boxes, in percent of the recorded picture. */
export function framedPercent(boxes, frame) {
  const found = boxes.filter(Boolean);
  if (!found.length) return null;
  const at = (value, start, size) => Math.round(Math.max(0, Math.min(100, ((value - start) / size) * 100)) * 10) / 10;
  return [
    at(Math.min(...found.map((b) => b[0])), frame.cx, frame.cw), at(Math.min(...found.map((b) => b[1])), frame.cy, frame.ch),
    at(Math.max(...found.map((b) => b[2])), frame.cx, frame.cw), at(Math.max(...found.map((b) => b[3])), frame.cy, frame.ch),
  ];
}

/** Adds one entry. Recorders may run side by side, so the update is locked and atomic. */
export function saveStyleFrame(root, slug, percent) {
  const file = styleFramesFile(root), lock = `${file}.lock`, until = Date.now() + 10_000;
  for (;;) {
    try { fs.mkdirSync(lock); break; }
    catch (error) {
      if (error.code !== "EEXIST" || Date.now() > until) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
  try {
    const all = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
    all[slug] = percent;
    fs.writeFileSync(`${file}.tmp`, `{\n${Object.keys(all).sort().map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(all[k])}`).join(",\n")}\n}\n`);
    fs.renameSync(`${file}.tmp`, file);
  } finally { fs.rmdirSync(lock); }
}
