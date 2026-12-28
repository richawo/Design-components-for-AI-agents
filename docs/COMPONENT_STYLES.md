# Component styles

Every component has its Original look. **Glass** is an optional Pro style: the
same component with its surfaces in clear glass over a softly lit scene.

## Which style is shown

Until someone picks a style, Pro components open in Glass and free ones in
Original: the default is what that component's licence gives you. A component
that Glass does not cover, or whose Glass recording is not published yet, opens
in Original. `shownStyle` in `lib/visual-styles.ts` is the only place that
decides, and it needs just the tier and the recordings, so the server's first
render is already right.

Choose Original or Glass in the component toolbar when the component supports
both. The header switches the site between light and dark; it does not select
a component style. The style choice is remembered in the browser and carried
in catalogue and component URLs as `?visualStyle=glass` or
`?visualStyle=original`. "Not chosen yet" is a state, not a third option in
the component menu.

A visitor without a licence sees the public recording of Glass in the preview
frame, labelled as a recording, with the original component live behind it. The
licensed CSS never leaves the server for them.

Glass has no theme of its own. It follows each component's light or dark surface.
The site is light by default, so a component that comes in both opens light there
and dark on the dark site. Cards do the same from two recordings: the usual one and
a light edition in `public/style-previews/glass/v<n>/light/` (`public/previews/light/`
for Original). A card with no light edition plays the usual one.
About a third of components (calendars, documents, forms, shops, tables) open light
in Glass, listed in the private `open-light.json`: the shipped source defaults
`theme` to light, and the public style manifest tells previews to open that way.

Glass replaced Crayon. `visualStyle=crayon`, a saved Crayon preference and the old
`/r/styles/crayon/<slug>` address all resolve to Glass, with Glass's licence check.
Old `theme` parameters are ignored. `RETIRED_STYLES` in `lib/visual-styles.ts`
holds the mapping.

## What Glass changes

Only the material. Type, layout, shapes, icons, accents, imagery, data colours,
copy and motion stay as authored.

- **Stage.** The outer ground becomes a lit scene: six compositions in thirteen
  colours, eight dark and five pale, each in two arrangements. The category picks
  the family and the slug varies it, so neighbours differ. Fine ridges only go
  behind small, plain components. Each is an inlined AVIF under 4 KB. Replace it by setting `--glass-stage` on any parent.
- **Panes.** Cards, panels, bars, menus and dialogs blur what is behind them and
  take a rim and a deep shadow. The tint is the hue of the light behind, smoked on
  dark surfaces and milky on light ones.
- **Inner surfaces.** Fields, rows and hover states become thin steps of white or
  black. They never blur a second time.
- **Kept.** High-contrast fills, coloured fills, photographs, charts and canvases.
- **Quiet text.** Secondary text gets its own stronger value on glass, so panes can
  stay clear. Authored accents keep their hue.
- **Text on the light.** A short line gets a small capsule, a loose group a pane
  behind it, and a hero a veil.

The result is scoped CSS and one or two attributes on the root. There is no
script, font or dependency. Reduced transparency, higher contrast and browsers
without `backdrop-filter` get near-opaque panes.

## What Glass covers

Web components, unless one of these applies:

- the `glass` category, which is already glass
- `"originalOnly": true` in `meta.json`. The whole company screens set it because
  they carry their own glass: `look` opens on `"glass"` and `"solid"` keeps the flat
  screen. Their light is drawn by `scripts/build-screen-lights.mjs`
- `exclude` in the private `hand.json`, with a reason: usually a full-bleed scene
  with no pane for glass to be

React Native components keep their original look. Their sheets, sticky headers
and gradient fades need a real backdrop blur on each of those surfaces, which
cannot be added faithfully by rewriting colours. An excluded component does not
offer the style in the selector, the API or MCP.

## How it is made

The licensed material is in the private repository, `registry/pro/_styles/glass/`:

| File | Holds |
| --- | --- |
| `style.css` | the material: tint, filter, rim, shadows and fallbacks |
| `lights.json` | the inlined lights, from `scripts/build-glass-lights.mjs` |
| `map.json` | which authored rule paints what, per component (generated) |
| `hand.json` | decisions made by eye; these win over the reading |
| `open-light.json` | components that open on light glass |
| `prompt.md`, `manifest.json` | the brief agents receive, and its summary |

Surfaces are classified once, at authoring time:

```bash
# a dev server must be running at http://localhost:3100
node scripts/classify-glass.mjs <slug>           # reads how the preview paints itself
node scripts/classify-glass.mjs --inks <slug>    # reads its text colours
node scripts/build-glass-map.mjs --fresh <slug>  # drafts its map entry
node scripts/review-glass.mjs <slug> --fit       # finds capsules, veils, densities
node scripts/build-glass-map.mjs <slug>          # writes the fitted entry
node scripts/review-glass.mjs --contrast --sheet=20   # look at it, and measure it
```

Glass finds surfaces by the class names in a component's source. Repaint a covered component and
its glass can fall off with no error: a black stage, an opaque pane. `tests/glass-map.test.ts`
names every component this has happened to; run the steps above on each, look at both tones, then
commit the private map and `node scripts/pin-style.mjs`. Both tools open previews inside a dark
page, because a preview takes the light of the page around it.

Light or dark may be called `theme`, `tone` or `surface`. A component with its own theme switch puts
`data-theme` on its root and its glass follows; if the switch has a System setting, say
`"system": true` in `hand.json`.

`review-glass` compares text with the pixels rendered behind it. Body text needs
4.5:1 and large text 3:1. `--fit` strengthens quiet text first and makes panes denser only for
what is left, so panes keep their light's colour. It also
reports text that moved and pointer targets that changed; both should be none on
a still component. Correct a wrong reading in `hand.json`:

```json
"some-slug": {
  "light": "iris-horizon",
  "dark": { "density": 0.8 },
  "drop": [".bg-white"],
  "rules": { "pane": [".some-surface"] },
  "exclude": "why Glass has nothing to do here"
}
```

A component keeps the light it was given, so adding one never changes its
neighbours. `--relight` deals the lights again for the whole library, and every
component then needs a new fit.

`scripts/lib/glass/compile.mjs` turns the map into source. Adding a component
means adding it to the map; one that is missing from the map has no Glass version.
After a reviewed change, commit the private files and run
`node scripts/pin-style.mjs`. See DEPLOY.md.

## Recordings

Gallery cards play a recording of the selected style and never load its source.
Against a local dev server:

```bash
node scripts/with-dev-license.mjs node scripts/record-demos.mjs --visual-style=glass --frame-stepped --frame-step-fps=30 --crf=19 <slug>
node scripts/build-conveyor-videos.mjs --visual-style=glass
node scripts/build-registry.mjs
```

`with-dev-license.mjs` signs a one-day key that only a development server
accepts. Each component opens in the light or dark surface Glass gives it. The
recorder also saves where the interface sits, in `content/style-frames.json`, so
gallery cards can bring it forward.

They write to `public/style-previews/glass/v<previewVersion>/`. Raise
`previewVersion` in the pin for a new complete set, so open pages keep the old
one. `scripts/recording-recipes.json` holds steps for components without a demo
of their own. The strict build fails while any recording or poster is missing.

## Access

The base component keeps its own licence. Everything styled needs Pro, even on a
free component: live preview, source, briefs, installs and MCP. The selection in
the browser is a preference, never authorisation. Every request rechecks the
licence and every response is private and no-store. Packs hold edits bound to the
hash of the original source and stay server-only. Public files and client bundles
hold no licensed material; the sample in the menu is a separate drawing.

## Adding a style

Register it in `lib/visual-styles.ts`. The selector and the remote MCP schemas
read that list; update `packages/mcp/index.mjs` alongside it. It also needs its
own private material, pin, compiler and protected routes before it is published.
