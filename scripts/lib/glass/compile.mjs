// Build-time only. The licensed Glass material and its reviewed map live in the
// private repository. This public transform keeps a component's API, markup and
// behaviour, marks its root and appends the scoped stylesheet.
import { parse } from "@babel/parser";
import { glassCss } from "./css.mjs";

const domTags = new Set("div section article main form header footer nav aside button a label fieldset ul ol li figure details summary span p input textarea select table h1 h2 h3 h4 h5 h6 em strong b i time svg canvas audio video output dialog picture dl dt dd".split(" "));
const NESTED = ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"];
function domRoot(element) {
  const name = element.openingElement?.name;
  return (name?.type === "JSXIdentifier" && domTags.has(name.name)) || (name?.type === "JSXMemberExpression" && name.object?.name === "motion" && domTags.has(name.property?.name));
}
const each = (node, visit) => {
  if (!node || typeof node !== "object" || visit(node) === false) return;
  for (const [key, value] of Object.entries(node)) if (!["loc", "start", "end", "extra", "comments"].includes(key)) {
    if (Array.isArray(value)) value.forEach((child) => each(child, visit)); else if (value && typeof value === "object") each(value, visit);
  }
};
function returnedRoots(fn) {
  const roots = [];
  const expression = (node) => {
    if (!node) return;
    if (node.type === "JSXElement") roots.push(node);
    else if (node.type === "JSXFragment") node.children.forEach(expression);
    else if (node.type === "ConditionalExpression") { expression(node.consequent); expression(node.alternate); }
    else if (node.type === "LogicalExpression") expression(node.right);
    else if (node.type === "ParenthesizedExpression") expression(node.expression);
    else if (node.type === "CallExpression" && (node.callee?.name === "createPortal" || node.callee?.property?.name === "createPortal")) expression(node.arguments[0]);
  };
  if (fn.type === "ArrowFunctionExpression" && fn.body.type !== "BlockStatement") expression(fn.body);
  else each(fn.body, (node) => {
    if (NESTED.includes(node.type)) return false;
    if (node.type === "ReturnStatement") { expression(node.argument); return false; }
  });
  return roots;
}
function exportedComponents(ast) {
  const exported = new Set(), definitions = new Map();
  for (const statement of ast.program.body) {
    const d = statement.declaration ?? statement;
    if (d.type === "FunctionDeclaration" && d.id) definitions.set(d.id.name, d);
    if (d.type === "VariableDeclaration") for (const item of d.declarations) if (item.id?.name) definitions.set(item.id.name, item.init);
    if (statement.type === "ExportNamedDeclaration") {
      if (d.id?.name) exported.add(d.id.name);
      for (const item of d.declarations ?? []) if (item.id?.name) exported.add(item.id.name);
      for (const item of statement.specifiers ?? []) if (item.local?.name) exported.add(item.local.name);
    }
    if (statement.type === "ExportDefaultDeclaration") {
      if (d.type === "Identifier") exported.add(d.name);
      else if (d.id?.name) exported.add(d.id.name);
      else { definitions.set("__demo", d); exported.add("__demo"); }
    }
  }
  const functions = [];
  for (const name of exported) {
    if (!/^[A-Z]/.test(name) && name !== "__demo") continue;
    const node = definitions.get(name);
    if (!node) continue;
    functions.push(...(NESTED.includes(node.type) ? [node] : node.type === "CallExpression" ? node.arguments.filter((a) => NESTED.includes(a.type)) : []));
  }
  return functions;
}
/** The expression that holds a component's own `theme` prop, if it has one. */
/** The prop that turns a component light or dark. Most call it `theme`; a scene may call it its `surface`. */
export function themeOf(meta) {
  const says = (options) => ["light", "dark"].every((tone) => (options ?? []).some((o) => (o?.value ?? o) === tone));
  const named = (meta.controls ?? []).some((c) => c.prop === "theme") || (meta.props ?? []).some((p) => p.name === "theme" && /dark/.test(p.type) && /light/.test(p.type));
  const themeProp = named ? "theme" : (meta.controls ?? []).find((c) => ["tone", "surface"].includes(c.prop) && says(c.options))?.prop;
  return { themeProp, themed: Boolean(themeProp) };
}

export function themeBinding(fn, prop = "theme") {
  const param = fn.params[0]?.type === "AssignmentPattern" ? fn.params[0].left : fn.params[0];
  if (param?.type === "ObjectPattern") {
    const property = param.properties.find((p) => p.type === "ObjectProperty" && (p.key.name ?? p.key.value) === prop);
    const value = property?.value.type === "AssignmentPattern" ? property.value.left : property?.value;
    return value?.type === "Identifier" ? value.name : null;
  }
  if (param?.type !== "Identifier") return null;
  let found = null;
  each(fn.body, (node) => {
    if (node.type === "MemberExpression" && node.object?.name === param.name && node.property?.name === prop) found ??= `${param.name}.${prop}`;
    if (node.type === "VariableDeclarator" && node.init?.name === param.name && node.id?.type === "ObjectPattern") {
      const property = node.id.properties.find((p) => p.type === "ObjectProperty" && (p.key.name ?? p.key.value) === prop);
      const value = property?.value.type === "AssignmentPattern" ? property.value.left : property?.value;
      if (value?.type === "Identifier") found = value.name;
    }
  });
  return found;
}
/** A root that keeps its own theme, as one with a theme switch does, names it. */
const ownTheme = (root) => { const value = root.openingElement?.attributes.find((a) => a.name?.name === "data-theme")?.value; return value?.type === "JSXExpressionContainer" && value.expression.type === "Identifier" ? value.expression.name : null; };
export function styleRoots(meta, code) {
  if (meta.platform !== "web") return [];
  const ast = parse(code, { sourceType: "module", plugins: ["typescript", "jsx"] });
  const roots = new Map();
  for (const fn of exportedComponents(ast)) { const theme = themeBinding(fn, themeOf(meta).themeProp); for (const root of returnedRoots(fn)) if (!roots.has(root.start)) roots.set(root.start, { root, theme: ownTheme(root) ?? theme }); }
  return [...roots.values()];
}

/** Every place a component falls back to its dark surface, for those that open light in Glass. */
function darkDefaults(code) {
  const found = [], named = (n) => (n?.type === "Identifier" ? n.name : n?.type === "MemberExpression" || n?.type === "OptionalMemberExpression" ? n.property?.name : null) ?? "", themed = (n) => /^(theme|themeOverride|forced)$/.test(named(n)), dark = (n) => n?.type === "StringLiteral" && n.value === "dark";
  each(parse(code, { sourceType: "module", plugins: ["typescript", "jsx"] }).program, (node) => {
    if (node.type === "ObjectProperty" && (node.key.name ?? node.key.value) === "theme" && node.value.type === "AssignmentPattern" && dark(node.value.right)) found.push(node.value.right);
    if (node.type === "LogicalExpression" && node.operator !== "&&" && themed(node.left) && dark(node.right)) found.push(node.right);
  });
  return [...new Map(found.map((n) => [n.start, n])).values()];
}

/** Null when Glass does not cover the component: the reviewed map decides. */
export function makeStyledSource(meta, source, pack) {
  const entry = meta.platform === "web" && Object.hasOwn(pack.map, meta.slug) ? pack.map[meta.slug] : null;
  if (!entry) return null;
  const roots = styleRoots(meta, source.code);
  if (!roots.length) return null;
  const { css } = glassCss(entry, pack), edits = [];
  for (const { root, theme } of roots) {
    const open = root.openingElement, direct = domRoot(root);
    if (open.attributes.some((a) => a.name?.name === "data-dfa-style")) throw Error(meta.slug + ": existing visual style root");
    // A wrapped component states its own tone; only painted roots need one.
    const tone = theme ? ` data-dfa-tone={${theme}}` : direct && entry.tone === "light" ? ' data-dfa-tone="light"' : "";
    edits.push({ at: root.start, text: "<><style>{DFA_GLASS_CSS}</style>" + (direct ? "" : `<div data-dfa-style="glass"${tone} style={{display:"contents"}}>`) });
    edits.push({ at: root.end, text: (direct ? "" : "</div>") + "</>" });
    if (direct) edits.push({ at: open.end - (open.selfClosing ? 2 : 1), text: ` data-dfa-style="glass"${tone}` });
  }
  if (entry.prefer === "light") {
    const defaults = darkDefaults(source.code);
    if (!defaults.length) throw Error(meta.slug + ": opens light in Glass but has no theme default to change");
    for (const node of defaults) edits.push({ at: node.start, end: node.end, text: '"light"' });
  }
  edits.sort((a, b) => b.at - a.at);
  let code = source.code;
  for (const edit of edits) code = code.slice(0, edit.at) + edit.text + code.slice(edit.end ?? edit.at);
  const ending = "\n\n// Glass visual style: Design for AI Pro licence. The base component keeps its original licence.\nconst DFA_GLASS_CSS = " + JSON.stringify(css) + ";\n";
  code += ending;
  parse(code, { sourceType: "module", plugins: ["typescript", "jsx"] });
  return {
    ...source, code,
    codeEdits: [{ at: source.code.length, end: source.code.length, text: ending }, ...edits.map((edit) => ({ ...edit, end: edit.end ?? edit.at }))],
    prompt: source.prompt.trim() + "\n\n## Glass visual style (Pro)\n\n" + pack.prompt.trim(),
    promptJson: JSON.stringify({ ...JSON.parse(source.promptJson), visualStyle: { id: "glass", tier: "pro", light: { dark: entry.light, light: entry.pale }, opens: entry.prefer ?? entry.tone, material: pack.material, preserve: "Component API, callbacks, content, typography, layout, imagery, accents, motion and reduced motion." } }, null, 2),
    visualStyle: "glass", styleCss: css,
  };
}
