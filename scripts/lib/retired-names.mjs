/**
 * Names that have left the product but not the articles that mention them.
 * Article sources are approved byte for byte and translated from those bytes,
 * so the new name goes in when the site is built and the sources stay as they
 * were reviewed. Only add a name whose sentences stay true under the new one.
 *
 * A translation is only touched when its English article uses the name: "crayon"
 * is also the French for pencil.
 */
const RETIRED = [["Crayon", "Glass"]];

export function renameRetired(bundle) {
  const rename = (file, text) => RETIRED.reduce((shown, [was, is]) => (bundle.blog[file]?.includes(was) ? shown.replaceAll(was, is) : shown), text);
  const edition = (posts) => Object.fromEntries(Object.entries(posts).map(([file, text]) => [file, rename(file, text)]));
  return { ...bundle, blog: edition(bundle.blog), localizedBlog: Object.fromEntries(Object.entries(bundle.localizedBlog).map(([locale, posts]) => [locale, edition(posts)])) };
}
