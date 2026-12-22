/** Turn a probe reading into a draft Glass map entry. Pure: no browser, no files. */
const RANK = ["popover", "pane", "chip", "cover", "stage", "tint", "step", "paneState", "fade", "line", "keep"];
const esc = (c) => c.replace(/([^\w-])/g, "\\$1").replace(/^(\d)/, "\\3$1 ");
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const classes = (sig) => (sig.includes("[") && /[>=]/.test(sig) && !sig.includes(" ") ? [] : sig.split(" ")).filter((c) => c && !/^(group|peer)(\/|$)/.test(c) && !c.startsWith("."));
const lum = (c) => (c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722) / 255;

/** Alpha for a neutral step or hairline, firm enough to read on glass. */
export function stepValue(v, tone, line) {
  if (line) return +(Math.sign(v || 1) * Math.min(0.22, Math.max(tone === "dark" ? 0.09 : 0.075, Math.abs(v) * 0.95))).toFixed(2);
  if (Math.abs(v) < 0.012) return 0;
  if (tone === "dark") return +(v > 0 ? Math.min(0.24, Math.max(0.045, v * 1.15)) : -Math.min(0.3, Math.max(0.1, -v * 0.5))).toFixed(2);
  return +(v > 0 ? Math.min(0.6, Math.max(0.2, v * 0.6)) : -Math.min(0.3, Math.max(0.03, -v * 1.05))).toFixed(2);
}

/** Smallest set of classes that marks `wanted` and none of `others`. */
function mark(wanted, others) {
  const own = classes(wanted), rest = others.map((o) => new Set(classes(o)));
  const clear = (set) => rest.every((r) => !set.every((c) => r.has(c)));
  const tidy = own.filter((c) => !/:/.test(c));
  for (const pool of [tidy, own]) for (const c of pool) if (clear([c])) return "." + esc(c);
  for (let i = 0; i < tidy.length; i++) for (let j = i + 1; j < tidy.length; j++) if (clear([tidy[i], tidy[j]])) return "." + esc(tidy[i]) + "." + esc(tidy[j]);
  return clear(own) ? own.map((c) => "." + esc(c)).join("") : null;
}

function readRun(reading, run, notes) {
  const tone = run, rules = new Map(); // key|media -> [{role, v, not, and}]
  const groups = new Map();
  // Artwork is the paint that ignores the theme: the same colour in both, close
  // to the pane in one and far from it in the other. It is never a step.
  const grounds = reading.records.filter((r) => r.run === run && r.role === "pane" && r.color[3] > 0.9).sort((a, b) => b.area - a.area), ground = grounds[0]?.color ?? (run === "dark" ? [12, 12, 14] : [255, 255, 255]);
  const read = (r) => {
    // A sheen laid over an opaque surface is that surface, not a dissolve.
    if (r.role === "fade" && r.color[3] > 0.5) {
      const S = (r.color[0] + r.color[1] + r.color[2]) / 3, B = (ground[0] + ground[1] + ground[2]) / 3;
      return r.level === "stage" ? { ...r, role: "pane" } : { ...r, role: "step", v: S >= B ? (S - B) / Math.max(1, 255 - B) : -(B - S) / Math.max(1, B) };
    }
    // White paper and the thumb of a switch stay white.
    if (r.role === "step" && run === "light" && !r.state && r.color[3] > 0.95 && lum(r.color) > 0.98 && r.v > 0.012 && (r.shadow || r.r >= r.h / 2 - 1 && r.w <= 44)) return { ...r, role: "keep" };
    return r;
  };
  const near = (a, b) => a.every((n, i) => Math.abs(n - b[i]) <= (i === 3 ? 0.03 : 3)), plain = (c) => c[3] < 0.05;
  const others = reading.records.filter((r) => r.run !== run && !r.state), themes = reading.themes.length;
  const art = (r) => !r.state && (r.role === "step" || r.role === "cover" || r.role === "tint") && others.some((o) => o.sig === r.sig && o.role === "keep" && !plain(o.color) && near(o.color, r.color))
    || themes > 1 && /^\[(fill|stroke)=/.test(r.key) && !/var\(/.test(r.key) && !others.some((o) => o.key === r.key);
  for (const raw of reading.records) {
    if (raw.run !== run || raw.scrim || art(raw)) continue;
    const r = read(raw);
    const key = r.key.replaceAll("[data-preview-slug] > ", "§ > ");
    const id = (r.prop === "image" ? "bg" : r.prop) + "|" + key + "|" + (r.media ?? "");
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push({ ...r, key });
  }
  for (const [id, list] of groups) {
    const prop = id.split("|")[0], { key, media } = list[0];
    // One verdict per element signature.
    const bySig = new Map();
    for (const r of list) { if (!bySig.has(r.sig)) bySig.set(r.sig, []); bySig.get(r.sig).push(r); }
    const verdicts = [];
    for (const [sig, rs] of bySig) {
      const met = new Set(rs.map((r) => r.role));
      // One signature painted both ways takes its colour from a variable or an
      // inline style. Leave it alone: a white button must never turn grey.
      const role = met.has("keep") && ![...met].some((x) => ["pane", "popover", "chip", "stage"].includes(x)) ? "keep" : [...met].sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))[0];
      const same = rs.filter((r) => r.role === role), biggest = same.reduce((a, b) => (b.area > a.area ? b : a));
      if (new Set(rs.map((r) => r.role)).has("keep") && role !== "keep") notes.push(`${run} ${key}: ${role} and keep share one element signature`);
      verdicts.push({ sig, role, v: median(same.map((r) => r.v ?? 0)), n: same.reduce((a, r) => a + r.n, 0), r: biggest });
    }
    const kinds = new Map();
    for (const v of verdicts) { const k = detail(v, prop, tone); if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(v); }
    if (kinds.size === 1) { put(rules, key, media, { rule: [...kinds.keys()][0] }, prop); continue; }
    // Steps that differ only in strength share the commonest one.
    const entries = [...kinds].sort((a, b) => b[1].reduce((n, v) => n + v.n, 0) - a[1].reduce((n, v) => n + v.n, 0));
    const [main, ...others] = entries, not = [];
    for (const [rule, vs] of others) {
      if (rule.startsWith("step") && main[0].startsWith("step") && !(rule === "step:0") && !(main[0] === "step:0")) continue;
      if (rule.startsWith("line") && main[0].startsWith("line")) continue;
      for (const v of vs) {
        const rest = verdicts.filter((o) => !vs.includes(o)).map((o) => o.sig), m = mark(v.sig, rest);
        if (!m) { notes.push(`${run} ${key}: cannot tell ${rule} from ${main[0]}`); continue; }
        not.push(m); put(rules, key, media, { rule, and: m }, prop);
      }
    }
    put(rules, key, media, { rule: main[0], not: [...new Set(not)] }, prop);
  }
  return rules;
}
function detail(v, prop, tone) {
  const r = v.r, bang = r.inline ? "!" : "";
  // A see-through dark bar over artwork stays smoked in either theme.
  const alpha = r.color?.[3] ?? 0, l = alpha ? lum(r.color) : 0;
  const over = alpha >= 0.98 ? (l < 0.5) !== (tone === "dark") : alpha >= 0.3 ? (tone === "light" ? l < 0.2 : l > 0.8) : Boolean(r.flip) && r.tone === tone;
  switch (v.role) {
    case "keep": return "keep";
    case "stage": return (r.nested ? "clear" : "stage") + bang;
    case "line": return (prop === "line" ? "line" : prop) + (prop === "line" ? bang : "") + ":" + stepValue(v.v, tone, true);
    case "paneState": return "hover:" + (Math.abs(v.v) < 0.012 ? (tone === "dark" ? 0.05 : -0.03) : stepValue(v.v, tone));
    case "step": return "step" + bang + ":" + stepValue(v.v, tone);
    case "cover": return "cover" + bang;
    case "tint": return "tint" + bang + ":" + r.tint;
    case "fade": { const [dir, strong] = r.dir.split("|"); return "fade" + bang + ":" + dir + "," + (strong === "start" ? "#000 35%,transparent" : "transparent,#000 65%"); }
    case "pane": return (r.d3 ? "still" : r.r === 0 && r.w >= 1250 ? "band" : "pane") + bang + (over ? "~" + (tone === "dark" ? "milk" : "smoke") : "");
    case "chip": case "popover": return v.role + bang + (over ? "~" + (tone === "dark" ? "milk" : "smoke") : "");
  }
  throw new Error("Unknown role " + v.role);
}
function put(rules, key, media, o, prop) {
  const id = prop + "|" + key + "|" + (media ?? "") + "|" + (o.and ?? "");
  rules.set(id, { key, media, ...o });
}
/** `.a:hover` narrowed by `.b` is `.a.b:hover`; pseudo-elements never reach here. */
const compose = (key, and, not) => key.replace(/^§ > ([a-z]+\d?)/, ":is([data-preview-slug]>$1,$1[data-dfa-style]):not([class])") + (and ?? "") + (not?.length ? `:not(${not.join(",")})` : "");

export function deriveGlassEntry(reading, component, hand = {}) {
  if (hand.fixed) reading = { ...reading, themes: [component.theme], records: reading.records.filter((r) => r.run === component.theme) };
  const notes = [], runs = Object.fromEntries(reading.themes.map((t) => [t, readRun(reading, t, notes)]));
  const own = component.theme, other = reading.themes.find((t) => t !== own);
  const rules = {};
  const add = (tone, rule, media, selector) => {
    if (rule === "keep" || rule === undefined) return;
    const [name, flip] = rule.split("~");
    for (const one of [name, flip].filter(Boolean)) {
      const k = (tone ? tone + "/" : "") + one + (media ? "@" + media : "");
      (rules[k] ??= new Set()).add(selector);
    }
  };
  const twins = new Map((reading.twins ?? []).map((t) => [t.prop + "|" + t.key + "|" + (t.media ?? ""), t.color])), grounds = {};
  // Classes the source holds but no state reached: a step from the main pane.
  const seenKeys = new Set(reading.records.map((r) => r.run + "|" + r.key));
  for (const t of reading.themes) {
    const panes = reading.records.filter((r) => r.run === t && r.role === "pane").sort((a, b) => b.area - a.area);
    const ground = panes[0]?.color ?? (t === "dark" ? [12, 12, 14] : [255, 255, 255]);
    grounds[t] = ground;
    for (const l of reading.loose?.[t] ?? []) {
      if (seenKeys.has(t + "|" + l.key) || seenKeys.has((t === "dark" ? "light" : "dark") + "|" + l.key) || /data-demo/.test(l.key)) continue;
      const S = (l.color[0] + l.color[1] + l.color[2]) / 3, B = (ground[0] + ground[1] + ground[2]) / 3;
      if ((lum(l.color) < 0.5) !== (lum(ground) < 0.5) || Math.abs(lum(l.color) - lum(ground)) > 0.25) continue;
      const v = S >= B ? (S - B) / Math.max(1, 255 - B) : -(B - S) / Math.max(1, B);
      put(runs[t], l.key, l.media, { rule: (l.prop === "line" ? "line:" : "step:") + stepValue(v, t, l.prop === "line") }, l.prop);
    }
  }
  const ids = new Set(Object.values(runs).flatMap((r) => [...r.keys()]));
  // Signatures left alone in each theme: a dark picture frame met as a step in
  // the dark theme is paint worth keeping in the light one.
  const kept = Object.fromEntries(reading.themes.map((t) => [t, new Set(reading.records.filter((r) => r.run === t && r.role === "keep").map((r) => r.sig))]));
  const sigsOf = (run, key) => reading.records.filter((r) => r.run === run && r.key === key && !r.state).map((r) => r.sig);
  const keysIn = (run, id) => [...(run?.values() ?? [])].some((o) => o.key === id.split("|")[1] && o.media === (id.split("|")[2] || null) || false);
  for (const id of ids) {
    const a = runs[own].get(id), b = other ? runs[other].get(id) : undefined;
    const text = (o) => o && compose(o.key, o.and, o.not);
    if (a && b) {
      if (a.rule === b.rule && text(a) === text(b)) add("", a.rule, a.media, text(a));
      else { add(own, a.rule, a.media, text(a)); add(other, b.rule, b.media, text(b)); }
    } else if (a) {
      const elsewhere = other && (keysIn(runs[other], id) || !a.key.includes("(--") && sigsOf(own, a.key).some((sig) => kept[other].has(sig))), twin = other && !elsewhere && twins.get(id.split("|").slice(0, 3).join("|"));
      const kind = a.rule.match(/^(step|line|hover)!?/)?.[0];
      if (twin && kind) {
        // Met only while the demo ran in the first theme: work out the second.
        const S = (twin[0] + twin[1] + twin[2]) / 3, B = (grounds[other][0] + grounds[other][1] + grounds[other][2]) / 3;
        const v = S >= B ? (S - B) / Math.max(1, 255 - B) : -(B - S) / Math.max(1, B);
        const far = twin[3] <= 0.55 || Math.abs(lum(twin) - lum(grounds[other])) > 0.3;
        add(own, a.rule, a.media, text(a));
        if (!far) add(other, kind + ":" + (kind.startsWith("hover") ? stepValue(v, other) || (other === "dark" ? 0.05 : -0.03) : stepValue(v, other, kind.startsWith("line"))), a.media, text(a));
      } else add(elsewhere ? own : "", a.rule, a.media, text(a));
    }
    else add(keysIn(runs[own], id) ? other : "", b.rule, b.media, text(b));
  }
  // Same strength in both themes but opposite sign is the usual pair; keep both.
  const out = Object.fromEntries(Object.entries(rules).map(([k, v]) => [k, [...v]]));
  return { rules: out, notes };
}
