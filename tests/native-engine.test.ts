import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Found by running every native part on an iPhone and an iPad (RN 0.88, Hermes, 26 December 2026), then on an Android phone and tablet (API 36, 27 December). A browser forgives all of it.
// The other half, animations that stop a phone, is tests/browser/native-animation-rules.mjs.
const files = ["registry/free", "registry/pro"].flatMap((dir) => (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter((slug) => slug.startsWith("mobile-")).map((slug) => path.join(dir, slug, `${slug}.tsx`)));

/** What React Native's engine leaves out, or answers wrongly without saying so. */
const MISSING: [RegExp, string][] = [
  [/new Intl\.(PluralRules|ListFormat|Segmenter|DisplayNames|RelativeTimeFormat)\b/, "Hermes has no such formatter, so this throws"],
  [/(?<!try \{\n\s*(?:const \w+ = )?)new Intl\.Locale\b/, "Hermes has no Intl.Locale: put it in a try with a fallback"],
  [/NumberFormat\([^;\n]*\)\.formatToParts\(/, "Hermes can only take dates apart, not numbers"],
  [/style: "unit"/, 'Hermes writes 5 minutes as "300s" and ignores the number of decimals'],
  [/signDisplay:/, "Hermes leaves the plus sign off"],
  [/notation: "compact"/, "Hermes writes 12.5K as 12,500"],
  [/\.(toSorted|toReversed|toSpliced)\(/, "Hermes has no such array method"],
  [/<(?:Rect|Circle|Ellipse|Line)\b[^>]*="100%"/, 'iOS keeps a shape\'s first 100% when the box changes, as when an iPad is turned. Give the Svg viewBox="0 0 100 100" preserveAspectRatio="none", or draw a pattern far too big and let the Svg crop it'],
  [/patternTransform/, "iOS leaves out a pattern that is turned: draw its lines on the slant"],
  [/Platform\.OS !== "ios"/, "Android crops shadows to any view that has had a filter, even one that has finished. Blur text in on the web alone"],
  [/\bcrypto\.(randomUUID|getRandomValues|subtle)\b/, "Hermes has no crypto"],
];

/** Where a JSX tag closes, past any braces and arrows inside it. */
function tagEnd(source: string, from: number) {
  for (let i = from, deep = 0; i < source.length; i++) {
    if (source[i] === "{") deep++;
    else if (source[i] === "}") deep--;
    else if (source[i] === ">" && deep === 0) return i;
  }
  return source.length;
}

describe("native parts on a real phone's engine", () => {
  it("finds them", () => expect(files.length).toBeGreaterThan(3));
  it.each(files)("%s uses nothing the engine lacks", (file) => {
    const source = fs.readFileSync(file, "utf8");
    for (const [pattern, why] of MISSING) expect(source.match(pattern)?.[0], why).toBeUndefined();
    if (source.includes(".formatRange(")) expect(source, "Hermes has no formatRange: check for it first").toMatch(/typeof \w+\.formatRange === "function"/);
  });
  it.each(files)("%s gives Android glass a body", (file) => {
    // Without a blur target expo-blur only tints on Android, so a page shows through whatever floats over it.
    const source = fs.readFileSync(file, "utf8");
    const glass = [...source.matchAll(/<(?:Animated)?Blur(?:View)?\s[^]*?\/>/g)].map((m) => m[0]).filter((tag) => !/veil|VEIL|pointerEvents="none"|intensity=\{(?:motion|blurIntensity|30|40)/.test(tag));
    if (glass.length > 1 || /function Glass(?:Fill)?\(/.test(source)) expect(source, "Give it a nearly solid colour when Platform.OS is android").toMatch(/Platform\.OS === "android" \?/);
  });
  it.each(files)("%s keeps what is being typed above the keyboard", (file) => {
    // Both systems draw their keyboard over the app, and padding does not move a child placed by its edges.
    const source = fs.readFileSync(file, "utf8");
    if (!/<TextInput\b/.test(source)) return;
    expect(source, "Put the screen inside AboveKeyboard").toMatch(/<AboveKeyboard\b/);
    expect(source, "Android needs the padding too").not.toMatch(/Platform\.OS === "ios" \? "padding"/);
  });
  it.each(files)("%s gives late columns a width, not flex: 1", (file) => {
    // React Native keeps a view's old width when flex: 1 arrives after the first layout. Use { width: 0, flexGrow: 1 }.
    const source = fs.readFileSync(file, "utf8");
    const late = [...source.matchAll(/\b(?:tablet|wide|half|length > 1)(?: && !\w+)? && \[?(?:s|styles)\.(\w+)/g)].map((m) => m[1]);
    for (const name of new Set(late)) expect(source.match(new RegExp(`^\\s*${name}: \\{ flex: 1\\b.*`, "m"))?.[0], name).toBeUndefined();
  });
  it.each(files)("%s grows with the reader's text, up to a point", (file) => {
    // Without a cap Android doubles every word and boxes with a set size cut them off. 1.4 times is what every part is checked at.
    const source = fs.readFileSync(file, "utf8").replace(/\/\*\*?[^]*?\*\//g, "");
    const capped = /const Text = \(props: TextProps\) => <PlainText maxFontSizeMultiplier=/.test(source);
    const loose = [...source.matchAll(/<(Text|Animated\.Text|TextInput)\b[^>]*/g)].filter(([tag, name]) => !(capped && name === "Text") && !/maxFontSizeMultiplier|allowFontScaling=\{false\}/.test(tag));
    expect(loose.map((m) => m[0].slice(0, 90)), "Give it maxFontSizeMultiplier={1.4}, or allowFontScaling={false} if it is a picture of words").toEqual([]);
  });
  it.each(files)("%s speaks up on an iPhone too", (file) => {
    // iOS has no live regions, so React Native drops accessibilityLiveRegion there without a word. Say it with useSaid or <Say>.
    const source = fs.readFileSync(file, "utf8");
    if (/accessibilityLiveRegion=(?:"|\{(?!Platform|WEB))/.test(source)) expect(source).toMatch(/function (?:useSaid|Say)\(|announceForAccessibility/);
  });
  it.each(files)("%s lets go of what it opens", (file) => {
    // accessibilityViewIsModal hides the backdrop's Close from VoiceOver, so its escape gesture has to work. Android ignores it, and closes with Back.
    const source = fs.readFileSync(file, "utf8");
    if (!source.includes("accessibilityViewIsModal")) return;
    expect(source, "VoiceOver's two-finger scrub").toContain("onAccessibilityEscape=");
    expect(source, "Android's back button").toContain('"hardwareBackPress"');
    expect(source, "TalkBack still reads the screen behind it").toMatch(/no-hide-descendants|aria-hidden=\{/);
    expect(source, "a screen reader stays on the button unless it is taken to what opened").toMatch(/sendAccessibilityEvent\([^)]*"focus"\)|collapsable=\{false\} role="dialog"|tabIndex=\{-1\} role="dialog"/);
  });
  it.each(files)("%s can be worked by VoiceOver", (file) => {
    const source = fs.readFileSync(file, "utf8");
    // On an iPhone role="slider" is only a word: swiping up and down works for accessibilityRole="adjustable" alone, and a role beside it wins.
    expect(source).not.toMatch(/\brole=(?:"slider"|\{[^}]*"slider"[^}]*\})/);
    for (const [at, end] of [...source.matchAll(/<(?:View|Animated\.View)\b/g)].map((m) => [m.index, tagEnd(source, m.index)])) {
      const tag = source.slice(at, end), line = source.slice(0, at).split("\n").length;
      const labelled = /accessibilityLabel=|aria-label=/.test(tag), works = /"(?:adjustable|progressbar|img|image|timer)"|name: "increment"/.test(tag);
      // iOS skips a View that has a label but isn't marked as one thing.
      if (labelled && works) expect(tag, `line ${line} needs accessible`).toMatch(/\baccessible\b/);
      // A control moved by dragging or holding ignores the tap VoiceOver sends, unless it is told what a double tap means.
      if (/name: "activate"/.test(tag)) expect(tag, `line ${line} needs onAccessibilityTap`).toContain("onAccessibilityTap=");
    }
  });
});
