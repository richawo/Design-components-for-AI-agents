import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const DARK = ["dawn", "glacier", "iris", "ember", "dusk", "graphite", "rose", "meadow"];
/** What suits the content first; the gallery's neighbours decide the rest. */
const TASTE = {
  finance: ["meadow", "graphite", "dusk", "glacier"], billing: ["dusk", "meadow", "graphite", "dawn"], pricing: ["iris", "dawn", "glacier", "graphite"],
  commerce: ["dawn", "rose", "ember", "dusk"], fashion: ["rose", "dawn", "graphite", "iris"], hr: ["dawn", "glacier", "rose", "meadow"], legal: ["graphite", "dawn", "dusk", "meadow"], saas: ["glacier", "iris", "dusk", "graphite"],
  ai: ["iris", "dusk", "ember", "glacier"], agents: ["dusk", "iris", "graphite", "ember"], devtools: ["glacier", "graphite", "iris", "meadow"], data: ["glacier", "dusk", "meadow", "graphite"],
  charts: ["graphite", "dusk", "iris", "glacier"], editors: ["iris", "graphite", "dawn", "glacier"], media: ["ember", "rose", "graphite", "dusk"], auth: ["dawn", "glacier", "iris", "graphite"],
  collaboration: ["rose", "dawn", "iris", "glacier"], "date-time": ["glacier", "dawn", "dusk", "meadow"],
};
const PALE = { dawn: "shell", ember: "pearl", rose: "shell", glacier: "sky", meadow: "sage", dusk: "sky", iris: "lilac", graphite: "pearl" };
const SHAPES = ["ribbons", "horizon", "pool", "curtains", "arc", "ridges"];
/** Ridges are busy: only something small and plain can stand in front of them. */
const plain = (root, component) => {
  const file = path.join(root, "test-results/glass/readings", component.slug + ".json");
  if (/^(charts|data|devtools|editors|app|billing|commerce|legal|collaboration|content|diagrams|date-time|agents|hero|pricing)$/.test(component.meta.category) || !fs.existsSync(file)) return false;
  const { texts } = JSON.parse(fs.readFileSync(file, "utf8")), mine = texts.filter((t) => t.run === component.theme && t.moment <= 1);
  return mine.length > 0 && mine.length <= 12 && !mine.some((t) => t.level === "stage" && t.fs > 20 || t.fs < 20 && t.rect[3] > 58);
};
const hash = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/**
 * Colour by content, composition by turn. A card never shares both with the
 * ones beside it, in the whole gallery or in its own category, and the slug
 * settles which of the two arrangements it gets.
 */
export function chooseLights(root, library, hand) {
  const index = path.join(root, "registry/__generated__/index.json");
  const listed = fs.existsSync(index) ? JSON.parse(fs.readFileSync(index, "utf8")) : [];
  const order = (Array.isArray(listed) ? listed : listed.components ?? []).map((c) => c.slug).filter((s) => library.has(s));
  for (const s of library.keys()) if (!order.includes(s)) order.push(s);
  const out = {}, all = [], kin = {}, hues = Object.fromEntries(DARK.map((d) => [d, 0])), forms = Object.fromEntries(SHAPES.map((d) => [d, 0]));
  for (const slug of order) {
    const { category } = library.get(slug).meta, taste = TASTE[slug.split("-")[0]] ?? TASTE[category] ?? DARK, near = (kin[category] ??= []);
    const [hue, form] = (hand[slug]?.light ?? "").split("-");
    const shapes = plain(root, library.get(slug)) ? SHAPES : SHAPES.slice(0, 5);
    const beside = [...all.slice(-4), ...near.slice(-4)];
    const cost = (h, f) => beside.filter((b) => b.h === h && b.f === f).length * 100 + beside.filter((b) => b.h === h).length * 4 + beside.filter((b) => b.f === f).length * 5
      + hues[h] * 0.12 + forms[f] * 0.12 + (taste.includes(h) ? taste.indexOf(h) * 0.6 : 3) + (hash(slug + h + f) % 100) / 80 - (f === "ridges" ? 3 : 0);
    const [h, f] = DARK.filter((h) => !hue || h === hue).flatMap((h) => shapes.filter((f) => !form || f === form).map((f) => [h, f])).sort((a, b) => cost(...a) - cost(...b))[0];
    const turn = hand[slug]?.light?.endsWith("-2") || hash(slug) % 2 && !form ? "-2" : "";
    all.push({ h, f }); near.push({ h, f }); hues[h]++; forms[f]++;
    out[slug] = { light: `${h}-${f}${turn}`, pale: `${PALE[h]}-${f}${turn}` };
  }
  return out;
}

const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const luminance = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
export const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const required = (t) => (t.fs >= 24 || (t.fs >= 18.66 && t.fw >= 700) ? 3 : 4.5);

const scenes = new Map();
/** The light as a pane sees it: blurred, saturated, dimmed. */
async function behind(light, saturate, brightness, blur = 28) {
  const id = light.image.slice(-60) + saturate + brightness + blur;
  if (!scenes.has(id)) {
    const { data } = await sharp(Buffer.from(light.image.split(",")[1], "base64")).resize(320, 200).blur(Math.max(0.3, blur / 4)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const px = [];
    for (let i = 0; i < data.length; i += 3 * 7) {
      const c = [data[i], data[i + 1], data[i + 2]], s = saturate;
      const m = [[0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s], [0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s], [0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s]];
      px.push(m.map((r) => Math.min(255, Math.max(0, Math.min(255, Math.max(0, r[0] * c[0] + r[1] * c[1] + r[2] * c[2])) * brightness))));
    }
    scenes.set(id, px);
  }
  return scenes.get(id);
}
const edge = (px, tint, a, dark) => { const l = px.map((c) => luminance(c.map((v, i) => tint[i] * a + v * (1 - a)))).sort((x, y) => x - y); return l[Math.floor(l.length * (dark ? 0.96 : 0.04))]; };

export const MATERIAL = { dark: { saturate: 1.9, brightness: 0.8 }, light: { saturate: 1.8, brightness: 1.08 } };
export const tintOf = (light) => light.tint.split(" ").map(Number);
/** The brightest a dark pane gets under its text (or the darkest a pale one does). */
export async function groundOf(light, tone, density) {
  const m = MATERIAL[tone];
  return edge(await behind(light, m.saturate, m.brightness), tintOf(light), density, tone === "dark");
}
/**
 * Panes as clear as they can be while keeping their light's colour: a dark one
 * is held to a brightness, not to black. Dense screens sit one step darker.
 */
export async function tuneDensity({ reading, light, pale }) {
  const out = { dark: {}, light: {} };
  for (const tone of reading.themes) {
    const dark = tone === "dark", source = dark ? light : pale, dense = reading.texts.filter((t) => t.run === tone && t.level === "pane" && t.fs < 14).length > 70;
    const cap = dark ? (dense ? 0.047 : 0.06) : dense ? 0.85 : 0.81;
    let density = dark ? 0.4 : 0.44;
    for (; density < 0.86; density += 0.02) { const g = await groundOf(source, tone, density); if (dark ? g <= cap : g >= cap) break; }
    out[tone].density = +density.toFixed(2);
    const loose = reading.texts.filter((t) => t.run === tone && t.level === "stage" && t.tone === tone && t.text);
    if (loose.length) out[tone].veil = await veilFor(tone, source);
  }
  return out;
}

/** How far the light is shaded where text stands straight on it. The inks do the rest. */
export const OPEN = { dark: 0.075, light: 0.66 };
export async function veilFor(tone, light) {
  const dark = tone === "dark", px = await behind(light, 1, 1, 0), tint = tintOf(light);
  for (let a = 0; a < 0.9; a += 0.02) { const e = edge(px, tint, a, dark); if (dark ? e <= OPEN.dark : e >= OPEN.light) return +a.toFixed(2); }
  return 0.9;
}
/** Lay the measured densities, veils and capsules over a derived entry. */
export function applyFit(entry, fit) {
  const out = { ...entry, dark: { ...entry.dark }, lightTone: { ...entry.lightTone }, rules: { ...entry.rules } };
  for (const v of [out.dark, out.lightTone]) { delete v.veil; delete v.column; delete v.marks; }
  const tones = Object.keys(fit ?? {}), seen = {};
  for (const tone of tones) {
    const f = fit[tone], vars = tone === "dark" ? out.dark : out.lightTone;
    if (f.density) vars.density = f.density;
    if (f.ground) vars.ground = f.ground;
    if (f.marks?.length) vars.marks = f.marks;
    if (f.veil) vars.veil = f.veil;
    if (f.veil && f.column) vars.column = f.column;
    for (const [flags, keys] of Object.entries(f.captions ?? {})) for (const k of keys) ((seen[k] ??= {})[tone] = flags);
  }
  for (const [key, byTone] of Object.entries(seen)) {
    const every = tones.every((t) => t in byTone) && new Set(Object.values(byTone)).size === 1;
    for (const [tone, flags] of every ? [["", Object.values(byTone)[0]]] : Object.entries(byTone)) {
      const id = `${tone && entry.themed ? tone + "/" : ""}caption${flags ? ":" + flags : ""}`;
      out.rules[id] = [...new Set([...(out.rules[id] ?? []), key])].sort();
    }
  }
  return out;
}
