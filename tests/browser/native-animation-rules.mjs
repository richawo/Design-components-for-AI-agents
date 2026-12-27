#!/usr/bin/env node
// React Native crashes on two mistakes a browser forgives, and leaves a hole on a third, so a native part can look perfect here and die on a phone:
//   1. a JavaScript driven animation on a value that the native driver has already taken over, directly or
//      because it shares a view with a value that has;
//   2. a native driven value in a style the native driver can't set, such as width or left;
//   3. a gradient, clip or mask used outside the Svg that defines it;
//   4. a few layouts a phone measures differently (see `layouts`).
// This applies the rules to the dev preview while it plays each demo and presses everything it can find.
//
//   node scripts/with-dev-license.mjs node tests/browser/native-animation-rules.mjs [slug...] [--base=http://localhost:3100]
import fs from "node:fs";
import path from "node:path";
import { launchChromium } from "../../scripts/lib/browser.mjs";

const root = path.resolve(import.meta.dirname, "../.."), args = process.argv.slice(2);
const base = args.find((a) => a.startsWith("--base="))?.slice(7) ?? process.env.PREVIEW_BASE ?? "http://localhost:3100";
const metas = ["free", "pro"].flatMap((tier) => fs.readdirSync(path.join(root, "registry", tier)).map((slug) => path.join(root, "registry", tier, slug, "meta.json"))).filter((f) => path.basename(path.dirname(f)).startsWith("mobile-") && fs.existsSync(f)).map((f) => JSON.parse(fs.readFileSync(f, "utf8")));
const named = args.filter((a) => !a.startsWith("--")), list = named.length ? metas.filter((m) => named.includes(m.slug)) : metas;

// The rules, run inside the page. Nodes joined through a view are native together, exactly as React Native has it.
function rules() {
  const allowed = new Set("backgroundColor borderBottomColor borderColor borderEndColor borderLeftColor borderRightColor borderStartColor borderTopColor color tintColor borderBottomEndRadius borderBottomLeftRadius borderBottomRightRadius borderBottomStartRadius borderEndEndRadius borderEndStartRadius borderRadius borderTopEndRadius borderTopLeftRadius borderTopRightRadius borderTopStartRadius borderStartEndRadius borderStartStartRadius elevation opacity filter transform zIndex shadowOpacity shadowRadius scaleX scaleY translateX translateY".split(" "));
  const isNode = (x) => !!x && typeof x === "object" && typeof x.__getValue === "function", found = (globalThis.__nativeFaults = new Set());
  const parents = (node) => {
    const out = []; if (node._props) return Object.values(node._props).filter(isNode); // A view joins what is in its own props and style, never what its children carry.
    const visit = (x, depth) => { if (!x || typeof x !== "object" || depth > 4 || x.$$typeof) return; if (isNode(x)) return void out.push(x); if (Array.isArray(x) || Object.getPrototypeOf(x) === Object.prototype) for (const y of Object.values(x)) visit(y, depth + 1); };
    for (const [key, value] of Object.entries(node)) if (!["_children", "_listeners", "_animation", "_tracking", "_animatedView"].includes(key)) visit(value, 0);
    return out;
  };
  const joined = (node) => { const all = new Set([node]); for (const one of all) { for (const child of one._children ?? []) if (isNode(child)) all.add(child); for (const parent of parents(one)) all.add(parent); } return all; };
  const where = () => new Error().stack.split("\n").slice(3).filter((l) => !/node_modules|react-native-web|__animate|<anonymous>/.test(l)).slice(0, 3).map((l) => l.trim().replace(/\(?https?:\S*\/|\?\S*/g, "")).join(" < ");
  const take = (node) => { for (const one of joined(node)) { one.__taken = true; if (one._style && !one.__checked) { one.__checked = true; for (const [key, value] of Object.entries(one._style)) if (isNode(value) && !allowed.has(key)) found.add(`the native driver can't set ${key}: ${where()}`); } } };
  globalThis.__animate = (value, animation) => { if (animation.__native) return take(value); for (const one of joined(value)) if (one.__taken) return void found.add(`JavaScript animation on a native value: ${where()}`); };
  globalThis.__event = (mapping, config) => { if (!config?.useNativeDriver) return; const visit = (x) => { if (isNode(x)) take(x); else if (x && typeof x === "object") Object.values(x).forEach(visit); }; setTimeout(() => visit(mapping)); };
}
// The phone-sized pass stands for iOS and the tablet-sized one for Android: a few parts blur text on one and not the other.
const patch = (js, ios) => js
  // Some parts turn the native driver off on the web. Here they are held to what they do on a phone.
  .replace(/useNativeDriver: (?:NATIVE|ND)\b/g, "useNativeDriver: true").replace(/\?\? (?:NATIVE|ND)\b/g, "?? true").replace(/\b(native|nativeDriver) = NATIVE\b/g, "$1 = true").replace(/, NATIVE(, replay)?\)/g, ", true$1)")
  .replace(/(CAN_BLUR\w* = )[^;\n]*\.OS === "web"/g, "$1false").replace(/(CAN_BLUR\w* = )[^;\n]*\.OS !== "ios"/g, `$1${!ios}`).replace(/&& [^&?\n]*\.OS === "web" \?/g, "&& false ?")
  .replace(/this\._useNativeDriver = [^;\n]*\(config\);/g, "$& this.__native = !!config.useNativeDriver;")
  .replace(/((?:\n|\*\/)\s*animate\(animation, callback\) \{)/g, "$1 globalThis.__animate?.(this, animation);")
  .replace(/this\.__isNative = [^;\n]*shouldUseNativeDriver[^;\n]*\(config\);/g, "$& globalThis.__event?.(this._argMapping, config);");

// A gradient, clip or mask only works on a phone inside the Svg that defines it. A browser finds it anywhere on the page.
const paints = () => [...document.querySelectorAll("svg *")].flatMap((el) => ["fill", "stroke", "clip-path", "mask", "filter"].flatMap((name) => {
  const id = `${el.getAttribute(name) ?? ""} ${el.style[name] ?? ""}`.match(/url\(["']?#([^"')]+)/)?.[1]; let root = el.ownerSVGElement; while (root?.ownerSVGElement) root = root.ownerSVGElement;
  return id && root && ![...root.querySelectorAll("[id]")].some((d) => d.id === id) ? [`${name} uses ${id.replace(/^.*?-(?=[a-z])/i, "")}, which is in another Svg`] : [];
}));

// Three layouts that differ on a phone, where a child is measured inside the room its parent has:
// text in a row too short for it is squashed out of sight, what is in a closed box measures 0, and an
// absolute Svg's 100% stops at its parent's padding.
const layouts = () => { const out = new Set(), auto = (el) => !/r-height-|r-maxHeight-/.test(el.className?.baseVal ?? el.className ?? "") && !el.style.height;
  for (const el of document.querySelectorAll("[data-preview-ready] div, [data-preview-ready] svg")) { const up = el.parentElement, box = getComputedStyle(el), room = getComputedStyle(up);
    if (el.tagName === "svg") { if (box.position === "absolute" && el.getAttribute("width") === "100%" && parseFloat(room.paddingLeft) + parseFloat(room.paddingTop) > 0) out.add("an absolute Svg at 100% in a padded view: put it in an absolute View"); continue; }
    if (box.position === "absolute" || auto(up) || !auto(el) || !el.offsetHeight) continue;
    const words = [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
    if (words && up.clientHeight < el.offsetHeight * 0.6) out.add(`"${el.textContent.slice(0, 24)}" is in a view ${up.clientHeight}pt tall: give the text a height`);
    if (!words && up.clientHeight === 0 && room.overflow === "hidden" && el.offsetHeight > 8) out.add(`a closed box measures its content in the flow, near "${el.textContent.slice(0, 24)}": make the content absolute`); }
  return [...out]; };

async function check(browser, meta, [width, height]) {
  const page = await browser.newPage({ viewport: { width, height } }); let patched = false; const lines = new Map();
  page.setDefaultTimeout(4000); await page.addInitScript(rules);
  await page.route(/\.js(\?|$)/, async (route) => { const response = await route.fetch(), body = await response.text(), next = patch(body, width < 600); if (next.includes("globalThis.__animate?.(this")) patched = true; lines.set(route.request().url().split("/").pop().split("?")[0], next.split("\n")); await route.fulfill({ response, body: next }); });
  const code = (fault) => { const [, file, line] = fault.match(/([\w.-]+\.js):(\d+):\d+\)?/) ?? []; return `${fault.split(": ")[0]}: ${lines.get(file)?.[line - 1]?.trim().replace(/\(0, __TURBOPACK__\S*?\["(\w+)"\]\)|__TURBOPACK__\S*?\["(\w+)"\]/g, "$1$2").slice(0, 170) ?? ""} [${fault.match(/at ([\w.[\] ]+) /)?.[1] ?? ""}]`; };
  const faults = async () => (await page.evaluate(() => [...(globalThis.__nativeFaults ?? [])]).catch(() => [])).map(code), all = new Set();
  try {
    await page.goto(`${base}/preview/${meta.slug}?surface=light&bare=1`, { timeout: 90000 });
    await page.locator("[data-preview-ready=true]").waitFor({ state: "attached", timeout: 60000 }); await page.waitForTimeout(1200); for (const fault of await page.evaluate(layouts)) all.add(fault);
    if (!patched) throw new Error("the animation code wasn't found, so nothing was checked");
    for (const step of meta.demo?.steps ?? []) {
      const cut = step.indexOf(":"), kind = cut < 0 ? step : step.slice(0, cut), value = cut < 0 ? "" : step.slice(cut + 1);
      const spot = async () => { const [, name, at] = value.match(/^@([^:]+)(?::(.*))?$/) ?? []; if (!name) { const [x, y] = value.split(",").map(Number); return Number.isFinite(y) ? [x * width, y * height] : null; } const box = await page.locator(`[data-demo="${name}"]`).first().boundingBox({ timeout: 2500 }).catch(() => null), [x, y] = at ? at.split(",").map(Number) : [0.5, 0.5]; return box && [box.x + box.width * x, box.y + box.height * y]; };
      if (kind === "wait") await page.waitForTimeout(+value); else if (kind === "down") await page.mouse.down(); else if (kind === "up") await page.mouse.up(); else if (kind === "type") await page.keyboard.type(value);
      else if (["click", "hover", "drag"].includes(kind)) { const at = await spot(); if (!at) continue; if (kind === "click") await page.mouse.click(...at); else await page.mouse.move(...at, { steps: 8 }); await page.waitForTimeout(200); }
    }
    await page.mouse.up(); for (const fault of await faults()) all.add(fault);
    for (const fault of await page.evaluate(paints)) all.add(fault); for (const fault of await page.evaluate(layouts)) all.add(fault);
    // Then press everything, and drag across it: up, down and sideways.
    for (let round = 0; round < 2; round++) {
      const count = Math.min(40, await page.locator('[role="button"], button, [role="tab"], [role="switch"], [role="radio"], [role="checkbox"]').count());
      for (let i = 0; i < count; i++) { const box = await page.locator('[role="button"], button, [role="tab"], [role="switch"], [role="radio"], [role="checkbox"]').nth(i).boundingBox({ timeout: 300 }).catch(() => null); if (!box || box.y < 0 || box.y > height || !box.width) continue; await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(110); }
      for (const [x, y, dx, dy] of [[0.5, 0.35, 0, 0.4], [0.5, 0.7, 0, -0.4], [0.75, 0.45, -0.5, 0], [0.25, 0.45, 0.5, 0], [0.5, 0.92, 0, -0.5], [0.8, 0.6, -0.6, 0]]) { await page.mouse.move(x * width, y * height); await page.mouse.down(); await page.waitForTimeout(round ? 420 : 20); await page.mouse.move((x + dx) * width, (y + dy) * height, { steps: 9 }); await page.mouse.up(); await page.waitForTimeout(350); }
      await page.keyboard.press("Escape"); await page.waitForTimeout(400); for (const fault of await faults()) all.add(fault);
    }
  } catch (error) { all.add(`could not be checked: ${String(error).slice(0, 160)}`); } finally { await page.close(); }
  return [...all];
}

const browser = await launchChromium({ args: [] }), queue = list.flatMap((meta) => [[390, 844], [1180, 820]].map((size) => [meta, size])), results = new Map(); let bad = 0;
await Promise.all([0, 1, 2].map(async () => { for (let job; (job = queue.shift()); ) { const faults = await check(browser, ...job); results.set(job[0].slug, [...new Set([...(results.get(job[0].slug) ?? []), ...faults])]); if (faults.length) console.log(`${job[0].slug} at ${job[1][0]}\n  ${faults.join("\n  ")}`); } }));
await browser.close();
for (const [slug, faults] of [...results].sort()) { if (faults.length) bad++; console.log(faults.length ? `FAIL ${slug}\n  ${faults.join("\n  ")}` : `ok   ${slug}`); }
console.log(`${results.size - bad} of ${results.size} follow the native animation rules`); process.exit(bad ? 1 : 0);
