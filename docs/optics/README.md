# Optics: the glass engine

`lib/optics.tsx` is the one source of the glass in the **Glass & light**
collection and on the homepage. It draws a scene and bends it through DOM
elements with Snell refraction, dispersion, frost, a lit rim and liquid
joins. It runs in Chromium, Safari and Firefox (WebGL2), and falls back to
`backdrop-filter` elsewhere.

Components are single files, so each carries its own copy between
`/* @optics start */` and `/* @optics end */`. Never edit a copy: change
`lib/optics.tsx` and run `node scripts/sync-optics.mjs` (`--check` in tests).
A component that embeds it must import `createContext, useCallback, useContext,
useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode` from
React.

## The model

- `<GlassStage>` paints the scene and holds everything. `palette` is a named
  light (`ember`, `glacier`, `meadow`, `dawn`, `graphite`) or your own four
  colours; `source` replaces it with an image, video or canvas, which is
  refracted live. `fuse` is how close slabs run together, in px.
- `useGlass(options)` returns a ref. Any DOM or motion element that takes it
  becomes glass, in one of three layers:
  1. **slab** (default): a pane, pill or droplet. Neighbours fuse.
  2. **ink** (`ink: { rgb, alpha }`): a flat mark inside the glass, such as a
     slider's track and fill. Give the element no background of its own.
  3. **lens** (`lens: true`): clear glass above the slabs. It bends the ink,
     the slab and the scene beneath it: thumbs, selections, primary buttons.
- `presence` (a number or motion value, 0–1) gathers a slab from its centre point.
  Use it to materialise and dissolve glass; never fade a slab with opacity,
  because the canvas can't see it.
- Position, size and scale are read from the element every frame, so animate
  the element with motion as usual (`x`, `y`, `width`, `scale`, `layout`).
- `useGlassWake()` keeps a still stage drawing while something moves under
  reduced motion.
- Up to 24 slabs, lenses and marks per stage.

DOM content sits above the canvas, so a lens can't bend text. To magnify
text, draw a clipped, scaled copy of it over the lens (`aria-hidden`).

## Tuning

| Part | radius | bezel | depth | frost | tint |
| --- | --- | --- | --- | --- | --- |
| Text pane | 32–44 | 28–36 | 50–66 | 0.55–0.7 | dark 0.34–0.46, light 0.56+ |
| Bar or pill | half its height | 18–24 | 36–48 | 0.4–0.6 | dark 0.3–0.42 |
| Droplet, icon only | half its size | 0.4 × size | 50–66 | 0.15–0.35 | 0.12–0.25 |
| Lens | half its height | 0.45 × height | 18–36 | 0 | `tone: "clear"`, 0.04–0.14 |

## Design rules

- The light is the decoration; the interface stays neutral. White ink on
  smoked glass, near-black on milk glass. No borders, no glows, no gradients
  drawn in CSS on top of the glass: the engine draws the rim.
- Body text on glass is at least 13px and meets 4.5:1 over the brightest part
  of the scene behind it. Raise `tint` or `frost` until it does. Secondary ink
  is 72% or stronger.
- One idea per component, shown large. It should fill a good part of a
  1280×800 stage and read at a third of that size, because that is the card.
- Glass earns movement: slabs split, join, condense and stretch to explain a
  state change. Springs for anything held; `[0.22, 1, 0.36, 1]` otherwise.
- Never put a text pane on a text pane. Nest with ink, lenses and space.
