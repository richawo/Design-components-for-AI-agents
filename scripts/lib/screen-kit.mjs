// The parts full screens share, and how a screen carries only the ones it names.
// Web screens use screen-kit.tsx between `@screen-kit` markers, native apps use app-kit.tsx between `@app-kit` ones,
// and the gaming set uses game-kit.tsx between `@game-kit` ones.
import fs from "node:fs";
import path from "node:path";
import { root } from "./controls-kit.mjs";

/** Private, like the screens it goes into. A public checkout does not have it. */
export const KIT_FILE = "registry/pro/_kit/screen-kit.tsx";
export const hasScreenKit = () => fs.existsSync(path.join(root, KIT_FILE));

export const APP_KIT_FILE = "registry/pro/_kit/app-kit.tsx";
export const GAME_KIT_FILE = "registry/pro/_kit/game-kit.tsx";
const KITS = { screen: KIT_FILE, app: APP_KIT_FILE, game: GAME_KIT_FILE };
const START = /\/\* @(screen|app|game)-kit ([\w ]+) \*\//;
const BLOCK = /\/\* @(screen|app|game)-kit ([\w ]+) \*\/[\s\S]*?\/\* @\1-kit end \*\//;

/** Every part in the kit, in order, with what it needs. */
export function screenParts(source = fs.readFileSync(path.join(root, KIT_FILE), "utf8")) {
  const parts = new Map();
  for (const piece of source.split(/^(?=\/\* #part )/m).slice(1)) {
    const [, name, needs = ""] = /^\/\* #part (\w+)(?:: ([\w ]+))? \*\//.exec(piece);
    parts.set(name, { needs: needs.split(" ").filter(Boolean), code: piece.replace(/^.*\n/, "").replace(/^export (?=(?:type|const|function) )/gm, "").trim() });
  }
  return parts;
}

/** The file with its parts regenerated, or null when it uses none. */
export function embedScreenKit(text, parts) {
  const [, kit, listed = ""] = START.exec(text) ?? [], names = listed.trim();
  if (!names || names === "end") return null;
  const file = KITS[kit];
  parts ??= screenParts(fs.readFileSync(path.join(root, file), "utf8"));
  const wanted = new Set();
  const add = (name) => {
    if (wanted.has(name)) return;
    if (!parts.has(name)) throw new Error(`${file} has no part called ${name}`);
    wanted.add(name);
    parts.get(name).needs.forEach(add);
  };
  names.split(/\s+/).forEach(add);
  const code = [...parts].filter(([name]) => wanted.has(name)).map(([, part]) => part.code).join("\n\n");
  return text.replace(BLOCK, () => `/* @${kit}-kit ${names} */\n${code}\n/* @${kit}-kit end */`);
}
