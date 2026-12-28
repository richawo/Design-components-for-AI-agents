import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

// Motion gives any element with a press gesture tabIndex 0 unless it is already focusable or says otherwise.
// On a plain div that is an extra, unnamed tab stop, so each one has to state its own tabIndex.
const root = path.resolve(import.meta.dirname, "..");

/** The source of every opening tag of a motion element that isn't a control, up to its closing bracket. */
export function plainTags(code: string) {
  return [...code.matchAll(/<motion\.(?:div|span|li|section|article|figure|svg|g)\b/g)].map((found) => {
    let end = found.index + found[0].length, depth = 0;
    for (; end < code.length; end++) {
      if (code[end] === "{") depth++;
      else if (code[end] === "}") depth--;
      else if (code[end] === ">" && depth === 0) break;
    }
    return code.slice(found.index, end);
  });
}
const adds = (tag: string) => /\b(?:whileTap|onTap)\b/.test(tag) && !/\btabIndex\b/.test(tag);

it("finds a press gesture that would add a tab stop", () => {
  expect(plainTags("<motion.div style={{ a: 1 > 0 }} whileTap={{ scale: 1 }}>").filter(adds)).toHaveLength(1);
  expect(plainTags("<motion.div tabIndex={-1} whileTap={{ scale: 1 }}>").filter(adds)).toHaveLength(0);
  expect(plainTags("<motion.button whileTap={{ scale: 1 }}>").filter(adds)).toHaveLength(0);
});

it("has no component whose press animation adds an unnamed tab stop", () => {
  const extra: string[] = [];
  for (const tier of ["free", "pro"]) {
    const base = path.join(root, "registry", tier);
    if (!fs.existsSync(base)) continue;
    for (const slug of fs.readdirSync(base)) {
      const file = path.join(base, slug, `${slug}.tsx`);
      if (fs.existsSync(file) && plainTags(fs.readFileSync(file, "utf8")).some(adds)) extra.push(slug);
    }
  }
  expect(extra, "give the element tabIndex={-1}, or make it a button").toEqual([]);
});

// In Tailwind 4 `outline-none` also sets the style that `outline-2` reads, so the two together draw a ring
// two pixels wide in the style "none": nothing at all. The ring has to name its own style.
const RING = /(?<=[\s"'`])((?:[^\s"'`]{1,60}:)?(?:(?:group|peer)-)?focus-visible(?:\/[\w-]+)?:)outline-(?:[1-9]\d*|\[[\d.]+(?:px|rem|em)\])(?=[\s"'`]|$)/g;
export function silentRings(code: string) {
  if (!code.includes("outline-none")) return [];
  return [...code.matchAll(RING)].filter((ring) => {
    // The string this class sits in: from the quote before it to the quote after.
    let from = ring.index, to = ring.index;
    while (from > 0 && !"\"'`".includes(code[from - 1])) from--;
    while (to < code.length && !"\"'`".includes(code[to])) to++;
    return !code.slice(from, to).includes(`${ring[1]}outline-solid`);
  });
}

it("finds a focus ring that outline-none has switched off", () => {
  expect(silentRings('"outline-none focus-visible:outline-2"')).toHaveLength(1);
  expect(silentRings('"outline-none focus-visible:outline-2 focus-visible:outline-solid"')).toHaveLength(0);
  expect(silentRings('"focus-visible:outline-2"')).toHaveLength(0);
});

it("has no component whose keyboard focus is invisible", () => {
  const hidden: string[] = [];
  for (const tier of ["free", "pro"]) {
    const base = path.join(root, "registry", tier);
    if (!fs.existsSync(base)) continue;
    for (const slug of fs.readdirSync(base)) {
      const file = path.join(base, slug, `${slug}.tsx`);
      if (fs.existsSync(file) && silentRings(fs.readFileSync(file, "utf8")).length) hidden.push(slug);
    }
  }
  expect(hidden, "add focus-visible:outline-solid beside the ring's width").toEqual([]);
});

// Tailwind draws `ring-*` as a box-shadow, so an inline boxShadow on the same element replaces it and focus shows nothing.
// An outline is a property of its own: focus-visible:outline-2 focus-visible:outline-solid.
export function openTags(code: string) {
  return [...code.matchAll(/<(?:motion\.)?[a-z][\w.]*(?=\s)/g)].map((found) => {
    let end = found.index + found[0].length, depth = 0;
    for (; end < code.length; end++) {
      if (code[end] === "{") depth++;
      else if (code[end] === "}") depth--;
      else if (code[end] === ">" && depth === 0) break;
    }
    return code.slice(found.index, end);
  });
}
/** Opening tags whose focus ring is a shadow, and whose style sets a shadow too. Classes and styles kept in a constant are read as well. */
export function coveredRings(code: string) {
  if (!code.includes("boxShadow")) return [];
  const names = (found: RegExp) => [...code.matchAll(found)].map((one) => one[1]);
  const rings = names(/\b(\w+) = (?:"[^"\n]*|`[^`\n]*)focus-visible:ring-\[?\d/g), shadows = names(/\b(\w+)(?:: [\w<>, ]+)? = \{[^{}]*\bboxShadow:/g);
  const uses = (tag: string, list: string[]) => list.some((name) => new RegExp(`[{?:] ?${name}\\b`).test(tag));
  return openTags(code).filter((tag) => (/focus-visible:ring-\[?\d/.test(tag) || uses(tag, rings)) && !/focus-visible:outline-\[?\d/.test(tag) && (/\bboxShadow\b/.test(tag) || uses(/style=\{[^>]*/.exec(tag)?.[0] ?? "", shadows)));
}

it("finds a focus ring that an inline shadow covers", () => {
  expect(coveredRings('<button className="focus-visible:ring-2" style={{ boxShadow: halo }}>')).toHaveLength(1);
  expect(coveredRings('const RING = "outline-none focus-visible:ring-2";\n<motion.button className={`grid ${RING}`} style={{ boxShadow: on ? a : b }}>')).toHaveLength(1);
  expect(coveredRings('const RING = "focus-visible:ring-2", solid = { boxShadow: halo };\n<button className={`${PRESS} ${RING}`} style={on ? solid : ghost}>')).toHaveLength(1);
  expect(coveredRings('<button className="focus-visible:outline-2 focus-visible:outline-solid" style={{ boxShadow: halo }}>')).toHaveLength(0);
  expect(coveredRings('<button className="focus-visible:ring-2"><i style={{ boxShadow: halo }} /></button>')).toHaveLength(0);
});

it("has no component whose focus ring sits under an inline shadow", () => {
  const covered: string[] = [];
  for (const tier of ["free", "pro"]) {
    const base = path.join(root, "registry", tier);
    if (!fs.existsSync(base)) continue;
    for (const slug of fs.readdirSync(base)) {
      const file = path.join(base, slug, `${slug}.tsx`);
      if (fs.existsSync(file) && coveredRings(fs.readFileSync(file, "utf8")).length) covered.push(slug);
    }
  }
  expect(covered, "use focus-visible:outline-2 focus-visible:outline-solid in place of the ring").toEqual([]);
});

// `outline-current` is the button's own text colour. On a solid button that is the colour of the page behind it, so the ring
// can't be seen. Name the ring's colour beside the text's: style={{ background: ink.solid, color: ink.onSolid, outlineColor: ink.text }}.
const ON = /\bcolor: [^,{}]*\.on(?:[A-Z]\w*)?\b/, CURRENT = /focus-visible:(?:outline|ring)-current/, INSET = /focus-visible:-outline-offset|focus-visible:ring-inset/;
/** Opening tags whose focus ring takes the text colour of a solid button. Classes and styles kept in a constant are read as well. */
export function matchingRings(code: string) {
  if (!CURRENT.test(code)) return [];
  const kept = [...code.matchAll(/\b(\w+) = ("[^"\n]*"|`[^`\n]*`)/g)].map((one) => ({ name: one[1], text: one[2] }));
  const uses = (text: string, names: Iterable<string>) => [...names].some((name) => new RegExp(`[{?:] ?${name}\\b`).test(text));
  const rings = new Set<string>();
  // One constant can hold another, so look again until nothing new turns up.
  for (let before = -1; before !== rings.size; ) {
    before = rings.size;
    for (const { name, text } of kept) if (!INSET.test(text) && (CURRENT.test(text) || uses(text, rings))) rings.add(name);
  }
  const solids = [...code.matchAll(/\b(\w+)(?:: [\w<>, ]+)? = (?:[\w!. ]+ \? )?(\{[^{}]*\})/g)].filter((one) => ON.test(one[2]) && !one[2].includes("outlineColor")).map((one) => one[1]);
  return openTags(code).filter((tag) => {
    if ((!CURRENT.test(tag) && !uses(tag, rings)) || INSET.test(tag) || tag.includes("outlineColor")) return false;
    const style = /style=\{[^>]*/.exec(tag)?.[0] ?? "";
    return ON.test(style) || uses(style, solids) || (/\btext-\(--on\b/.test(tag) && !/focus-visible:outline-\S+!/.test(tag));
  });
}

it("finds a focus ring in a solid button's own text colour", () => {
  const RING = 'const RING = "focus-visible:outline-2 focus-visible:outline-current", BUTTON = `h-11 ${RING}`;\n';
  expect(matchingRings(`${RING}<button className={BUTTON} style={{ background: ink.solid, color: on ? ink.onSolid : ink.text }}>`)).toHaveLength(1);
  expect(matchingRings(`${RING}const solid = { background: ink.solid, color: ink.on };\n<motion.button className={\`grid \${RING}\`} style={on ? solid : quiet}>`)).toHaveLength(1);
  expect(matchingRings(`${RING}<button className={\`bg-(--ink) text-(--on-ink) \${RING}\`}>`)).toHaveLength(1);
  expect(matchingRings(`${RING}<button className={BUTTON} style={{ background: ink.solid, color: ink.onSolid, outlineColor: ink.text }}>`)).toHaveLength(0);
  expect(matchingRings(`${RING}<button className={BUTTON} style={{ color: ink.text }}>`)).toHaveLength(0);
});

// Still being built when this check was written. Take each one out once its rings have a colour of their own.
const BUILDING = new Set(["travel-map-explorer"]);
it("has no component whose focus ring is the colour of what is behind it", () => {
  const matching: string[] = [];
  for (const tier of ["free", "pro"]) {
    const base = path.join(root, "registry", tier);
    if (!fs.existsSync(base)) continue;
    for (const slug of fs.readdirSync(base)) {
      const file = path.join(base, slug, `${slug}.tsx`);
      if (!BUILDING.has(slug) && fs.existsSync(file) && matchingRings(fs.readFileSync(file, "utf8")).length) matching.push(slug);
    }
  }
  expect(matching, "set outlineColor beside the button's colour").toEqual([]);
});
