# Component spec

Every Design for AI component is held to this document. It exists because the
library's whole promise is *premium craft*: one generic, half-finished or broken
component undoes the rest. If a component can't meet this bar, it doesn't ship.

---

## 1. Files

A component is a folder named after its slug (kebab-case, unique across the
whole library) in `registry/free/` or `registry/pro/`:

```
registry/free/chart-portfolio/
  chart-portfolio.tsx   the component (one file, self-contained)
  meta.json            metadata for the site, SEO and the shadcn registry
  prompt.md            a natural-language prompt that rebuilds the component
  prompt.json          the same brief as structured JSON
```

After adding or changing a component, run `node scripts/build-registry.mjs`.
Broken components are skipped (and reported) in dev; `--strict` fails CI.

The public site also needs a selection guide in `content/components/guides.json`
for every published slug. Write distinct `useWhen` and `avoidWhen` prose,
practical `integration` notes and valid published `related` slugs. This guidance
appears on the component page, its Markdown reference and search sitemaps; it
must not contain Pro source or the private design brief. Prepare the public
guide before publishing private source, so another build cannot discover a
component whose page has no guidance.

### `<slug>.tsx`

- **One file. Self-contained.** No imports from the site, from other
  components, or from relative paths. A user should be able to paste the file
  into any React 19 + Tailwind v4 project and have it work.
- **Allowed imports (web):** `react`, `motion/react`, `lucide-react` and `three`
  (plain Three.js; no react-three-fiber). Nothing else. List any you use in `meta.dependencies`.
- **Allowed imports (mobile):** `react`, `react-native` core APIs (`View`,
  `Text`, `Pressable`, `ScrollView`, `TextInput`, `Animated`, `PanResponder`,
  `StyleSheet`, `useWindowDimensions`, `Easing`, …) and three widely used
  libraries that render in Expo, bare React Native and the web previews:
  - `expo-blur` (`BlurView`) for real frosted glass over content;
  - `expo-linear-gradient` (`LinearGradient`) for surfaces, sheens and fades;
  - `react-native-svg` for icons, illustrations, rings, charts and radial
    gradients. Draw icons yourself with it; no icon packages.
  Nothing else: no Reanimated, gesture-handler, Skia or other Expo modules.
  Animate with `Animated` and `useNativeDriver: true` wherever the property
  allows it, and drag with `PanResponder`. List the libraries you use in
  `meta.dependencies`. No emoji as icons. Bare React Native apps need
  `npx install-expo-modules` once for the two Expo packages; say so in usage.
- **Mobile is held to the same premium bar as web, not a lower one:** real
  glass where it earns its place (a `BlurView` over moving content, a
  hairline light edge, a faint inner gradient), layered surfaces with soft
  coloured shadows (`boxShadow` strings work in React Native 0.76+), subtle
  textured gradients rather than flat fills, springs on every press, and
  continuous transitions between states (shared elements move, nothing cuts).
- **Default export renders a complete, beautiful demo with zero props.** Also
  export the component by name (`export function HeroEditorial`) and its props
  type (`export type HeroEditorialProps`). When the component has `controls`,
  the default export takes overrides and spreads them onto the featured
  instance: `export default function HeroEditorialDemo(overrides:
  Partial<HeroEditorialProps> = {})` (see "Controls" below).
- **Name the parts a demo uses** with `data-demo="name"` (lowercase
  kebab-case). It's harmless in production code and is how the demo script
  finds its targets.
- **Every piece of content is a typed prop with a realistic default.** Arrays
  of items (plans, testimonials, nav links) are props too.
- `"use client"` at the top when the component uses state, effects, refs or
  event handlers (web only; omit it for mobile).
- **Default visual direction:** black, white and neutral graphite chrome. Colour belongs to purposeful feature accents, actual supplied media or meaningful chart data. Whole-component and full demo-stage blue/brown/purple/green tints break the library's system. Use restrained translucent depth, hairline edges and inset light, with real glass only when the content earns it. The actual working specimen leads; repeated oversized editorial headers and flat wells are not a substitute for composition.
- **Colours:** Tailwind's default palette or arbitrary values (`bg-[#f4f0e8]`).
  Never `site-*` tokens: those belong to the website, not to components.
- **Fonts:** only `font-display`, `font-serif`, `font-sans` and `font-mono`.
  These roles come from `public/r/theme.json`: Geist (display), Instrument Serif,
  Geist and Geist Mono. Mobile components use the system font and
  don't set `fontFamily`, except `fontFamily: "Menlo"`/monospace where mono is
  the point.
- **Keyframes:** Tailwind ships `spin`, `ping`, `pulse` and `bounce`. For
  anything else use `motion/react`, or render a `<style>` tag inside the
  component with keyframes namespaced to the slug (`@keyframes
  tm-logo-marquee-scroll`).
- **SVG ids:** `<defs>` ids must come from `useId()` (or be namespaced by
  slug) so two instances on a page don't collide.
- **Images:** no network images or stock photography. Build the visuals: CSS,
  inline SVG, gradients used sparingly, real-looking UI drawn in markup,
  initials avatars, abstract patterns. This is a feature: components work
  offline and never ship broken image links.
- **Product imagery:** Do not use generated Three.js stand-ins in place of actual products. Commerce components should accept real product assets from the host; keep bundled demos offline-safe.
- **No `any`.** TypeScript strict. No unused variables.

### `meta.json`

```json
{
  "slug": "chart-portfolio",
  "name": "Portfolio Chart",
  "tier": "free",                       // "free" | "pro" (must match the folder)
  "platform": "web",                    // "web" | "mobile"
  "category": "hero",                   // see lib/registry-types.ts CATEGORIES
  "description": "80–170 characters. Concrete: what it looks like, who it's for.",
  "tags": ["hero", "landing page", "editorial"],   // ≥ 3, lowercase, searchable words
  "dependencies": ["motion"],           // npm deps beyond react/react-native
  "theme": "light",                     // dominant surface: "light" | "dark"
  "originalOnly": true,                // optional: depends on this look, so no Glass version
  "previewHeight": 860,                 // preview frame height at desktop, px
  "usage": "import { X } from \"@/components/design-for-ai/x\";\n\n…",
  "props": [{ "name": "lead", "type": "string", "default": "\"…\"", "description": "…" }],
  "added": "2026-10-07"
}
```

Mobile components use `"category": "mobile"` and are imported from
`@/components/design-for-ai/native/<slug>` in `usage`.

Two optional keys make the component page and the gallery card come alive.
They live in `meta.json` (the four-file rule stays), are public metadata
(safe in `pro-manifest.json` for Pro), and are validated by
`build-registry.mjs`. The types are `DemoScript` and `ComponentControl` in
`lib/registry-types.ts`; the parser and rules are in `lib/demo/schema.mjs`.

### Demo script (`demo`)

```json
"demo": { "steps": ["wait:500", "click:@billing-monthly", "wait:550", "click:@checkout", "wait:1600"], "loop": false }
```

A short, deterministic walkthrough in the `scripts/rec.mjs` step DSL. It
plays live on the component page with a drawn cursor (real pointer, mouse,
keyboard and input events on the targets), stops the instant the visitor
moves, clicks, types or scrolls, and never autoplays with reduced motion
(Replay still works). The same script is recorded into the card's hover
video, `public/previews/<slug>.mp4`.

| Step | Does |
| --- | --- |
| `wait:600` | pause (ms, up to 6000) |
| `move:0.5,0.4` | glide to a fraction of the viewport |
| `hover:@name` / `hover:@name:0.2,0.5` | glide to the element with `data-demo="name"` (its centre, or a point in its box) |
| `click` / `click:@name[:fx,fy]` | click where the pointer is, or glide there and click |
| `down` / `up` | press / release (a hold is `down; wait:1600; up`) |
| `drag:0.3,0.5` | hold, glide to a point, release |
| `tab:2` · `key:Enter` · `type:hello` · `scroll:600` | keyboard and scroll |

Rules: 3–8 s in total (glides take 700 ms, clicks 110 ms, typing 70 ms a
character); targets are only ever `@name`; at least one step targets an
element; nothing is left held down. Show the component's idea in one breath:
the state change it exists for, not a tour.

Scrolling follows the virtual cursor. A `scroll:` step uses the nearest
vertical scrolling panel with room in that direction, then its parent or the
window. A panel's scroll containment keeps the gesture inside it. Hover over
the intended panel before scrolling.

How the live player behaves, so a demo looks the same live as in the recorded
video (which uses real input):

- **Hover and press.** Script events can't set CSS `:hover` or `:active`, so
  while a demo plays the player copies every same-origin rule that uses them,
  swaps the pseudo-class for `[data-demo-hover]` / `[data-demo-active]`, and
  sets those attributes on the element under the cursor and its ancestors
  (where the browser would match the real pseudo-class). Tailwind's `hover:`,
  `group-hover:` and `active:` variants work this way. JS hover (motion's
  `whileHover`, `pointerenter` handlers) gets real pointer events. It all comes
  off the moment the demo stops. Not covered: styles in shadow roots or
  `adoptedStyleSheets`, rules a CSS-in-JS library inserts after the demo has
  started, and `:not(:hover)`, which the copy can't express (its copy matches
  every unmarked element).
- **Focus.** A scripted click focuses what a mouse click would, without the
  keyboard focus ring (`focus({ focusVisible: false })`). Text fields still show
  their ring, as they do for a real click, and so does anything a scripted
  `tab:` reaches. A component that moves focus itself after a `key:` step (an
  arrow key in a radio group, a dialog returning focus to its trigger) gets the
  browser's own keyboard heuristics, ring included, as in the video. In engines
  without the `focusVisible` option a click doesn't focus a button at all (as
  in Safari); the next `key:`, `type:` or `tab:` step focuses it first.
- **Keys.** `key:Enter` in a single-line field submits its form through the
  default button, like the browser's implicit submission.

### Controls (`controls`)

```json
"controls": [
  { "prop": "duration", "label": "Hold for", "kind": "slider", "min": 500, "max": 3000, "step": 100, "unit": "ms", "default": 1500 },
  { "prop": "variant", "label": "Variant", "kind": "segmented", "options": [{ "value": "danger", "label": "Danger" }, { "value": "neutral", "label": "Neutral" }], "default": "danger" },
  { "prop": "accent", "label": "Fill", "kind": "color", "default": "#e5484d", "options": ["#e5484d", "#f59e0b", "#ececee"] },
  { "prop": "state", "label": "State", "kind": "action", "options": ["idle", "listening", "thinking", "speaking"] }
]
```

The props worth tuning, shown in a Customize panel under the preview. Every
change goes straight to the live preview (merged over the demo's own props),
into the URL hash (`#c=prop:value,…`, diff from the defaults only, so links
are shareable), and into "Copy configured" (the usage snippet with the tuned
props) and "Copy configured prompt" (the design prompt plus the tuned values;
for Pro only when the visitor is licensed). Agents read them too: MCP
`get_component`, CLI `info`, `/api/registry/<slug>` and the Markdown twin.

| Kind | Needs | Renders |
| --- | --- | --- |
| `toggle` | boolean `default` | a switch |
| `slider` | `min`, `max`, numeric `default`; optional `step`, `unit` | a fill bar, label left, value right |
| `select` | `options`, `default` one of them | a native select |
| `segmented` | 2–5 `options`, `default` one of them | a segmented control |
| `color` | `#rrggbb` `default`; optional up to 6 swatch `options` | swatches plus a custom picker |
| `text` | string `default` (≤ 120 chars) | an inline text field |
| `action` | `options` (one button each) or a single `value`; prop `"$replay"` replays the demo | buttons |

Rules:

- `prop` must be documented in `meta.props`; `default` is the value **the demo
  renders with** (not necessarily the component's own default). At most 12
  controls; `label` 2–24 characters; `group` puts controls under a heading.
- **Actions are runtime state, not configuration** (`state`, `status`,
  `open`): they move the preview into a state, but aren't saved to the URL or
  the copied snippet, because the host app drives them.
- `remount: true` for props only read on mount (`defaultOpen`,
  `defaultBilling`), so a change restarts the component.
- Pick props that visibly change the component. `check-component.mjs` flips
  each one and fails if the preview doesn't change.
- The default export spreads the overrides on the featured instance, after its
  demo props so they win: `<Thing onCheckout={fake} {...overrides} />`. When
  the demo owns state the control drives (an action), take it out of the
  overrides and sync it into the demo's state, so the component's own controls
  keep working:

  ```tsx
  export default function ThreeVoiceOrbDemo({ state: forced, ...overrides }: Partial<ThreeVoiceOrbProps> = {}) {
    const [state, setState] = useState<VoiceOrbState>(forced ?? "idle");
    useEffect(() => {
      if (forced) setState(forced);
    }, [forced]);
    return <ThreeVoiceOrb {...overrides} state={state} onStateChange={setState} />;
  }
  ```

  If the stage colour depends on a control (a `theme` toggle), let the stage
  follow it too.

### `prompt.md`

The prompt an agent pastes to **rebuild or adapt** the component from scratch.
Write it the way a design director briefs a senior engineer:

1. One-sentence intent, including the stack (React + Tailwind v4 +
   motion/react, or React Native core).
2. **Layout:** structure, measurements, the grid and how it collapses.
3. **Typography:** exact sizes (clamp values), weights, tracking, leading.
4. **Colour:** exact hex values and where each is used.
5. **Motion:** what moves, durations, easing, triggers, reduced-motion fallback.
6. **Accessibility:** roles, labels, keyboard and focus behaviour.
7. **Don't:** what would turn it into slop.

Specific numbers beat adjectives. "Tracking −0.05em, line-height 0.92" says
more than "tight, bold headline".

### `prompt.json`

The same brief as data, for agents that work better with structure. Required
keys: `component`, `intent`, `platform`, `stack`, `layout`, `typography`,
`color`, `motion`, `responsive`, `accessibility` (string array), `content`, and
`avoid` (string array). Use `registry/free/chart-portfolio/prompt.json` as the
model.

---

## 2. The taste bar

The library is a reaction against "AI slop": the instantly recognisable look of
UIs that a model generated with no direction. Every component has to be
something a senior product designer would put in their portfolio.

### Do

- **Be one focused component, not a page.** A pricing component is the
  pricing; a header is the header. No marketing headline, filler sections or
  fake website around it. The default export may place the component on a
  quiet stage (plain dark or light background, centred, generous padding) and
  may add the minimum context needed to show its behaviour (for example, a
  short scrollable area under a header that condenses on scroll), but the
  stage is never part of the component's API. If it could be split into two
  components, split it.
- **Feel premium.** Precise typography, layered depth (hairline borders, inner
  highlights, soft deep shadows), restrained colour, purposeful light and
  texture. Playful components are welcome, but they have to be polished
  rather than childish.
- **3D and canvas work stays light.** Cap devicePixelRatio at 2, pause
  offscreen (IntersectionObserver), render one static frame with reduced
  motion, and dispose of everything on unmount.

- **Have a point of view.** Every component has an idea: a receipt-style
  pricing table, a kinetic headline, an agent timeline that feels like a flight
  log. Generic is a defect.
- **Use a real typographic scale.** Make big type big (display headlines at
  `clamp()` up to 6–9rem) with tight tracking (−0.03 to −0.06em) and leading of
  0.9–1.05 on display sizes. Body runs at 15–18px, leading 1.5–1.7, measure
  45–70ch. Mono, small and uppercase, carries metadata.
- **Monochrome first.** These are general components that people restyle,
  so the default palette is black, white and greys: true black or near-black
  surfaces, neutral greys, white ink (or the light inverse). Colour is an
  intentional divergence, used only where it carries meaning: one strong
  brand accent on the primary action or the selection, the colour of the
  thing the content depicts (a payment card, an album cover, an activity
  ring, a map route), data series, and semantic states (success, error). If
  a colour isn't doing one of those jobs, it's grey. Expose the accent as one
  prop or token so a user rebrands in one place. Contrast meets WCAG AA.
- **Dark first.** The library leans dark: components default to a dark
  theme (`"theme": "dark"`), with near-black surfaces, layered greys and
  white ink. Ship a light default only when the idea genuinely depends on it
  (paper, print, a daylight scene), and prefer a `theme` prop so the same
  component works both ways.
- **Write brilliant code.** The code is the product people buy. It reads
  like a senior engineer wrote it: small named sub-components and hooks,
  typed props with sensible defaults, constants for tokens (colour, timing,
  spacing) in one place, memoised animated values and interpolations, no
  dead code, no magic numbers without a name or a comment, effects that
  clean up, and comments that explain why rather than what.
- **Polish the whole frame, not just the subject.** Everything visible is
  held to the same bar as the thing the component is named for. The
  content around a tab bar, a sheet or a header is never filler: it is
  choreographed like the component itself. On first view, and on every
  tab or view switch:
  - blocks stagger in (opacity, 8–16px rise, a 6–8px blur that clears;
    40–70ms apart), in reading order;
  - numbers count up from zero (or from their previous value) with
    tabular numerals and a light blur that clears as they land;
  - charts draw: lines stroke in, bars grow from the baseline, rings and
    avatar rings draw along their path;
  - progress bars and meters fill once their block has landed, not before;
  - the order is containers, then text, then figures, then data and
    progress, so the eye is led rather than flooded.
  Every view a component can show (each tab, each step, each state) gets
  this treatment, not only the first one.
- **Use space as a material.** Generous, deliberate whitespace. Stick to a
  4/8px rhythm and align everything to something.
- **Make motion meaningful.** Animate to explain state, guide attention or
  reward interaction. Use ease-out curves such as `[0.2, 0.8, 0.2, 1]` at
  200–700ms, and spring physics for anything that's dragged.
- **Sweat the details.** Hover, focus-visible, active, disabled, loading,
  empty and error states. Use tabular numbers for figures, real punctuation
  (’ “ ” — ×) and optical alignment of icons.
- **Write real copy.** Make it specific, human and slightly witty, with
  fictional but plausible brands, names, numbers and dates. Never lorem
  ipsum, never "Feature 1".

### Never (the slop list)

- Purple-to-blue gradients, gradient text on headlines, and the
  "AI-gradient blob" behind the hero.
- Glassmorphism as a default, or a glow around everything. Colour as
  decoration: rainbow icon tiles, a different hue per card, tinted
  backgrounds that don't mean anything.
- A centred hero with a pill badge saying "✨ Introducing …".
- Emoji as icons or bullets. Sparkle icons for "AI".
- Three identical feature cards with an icon in a rounded square, a title and
  two lines of grey text.
- "Unlock", "Supercharge", "Revolutionise", "Seamless", "Elevate",
  "Effortless", "Next-generation", "Leverage" or "in today's fast-paced world".
- `rounded-2xl` on everything at the same radius with `shadow-lg` on top.
- Inter-at-default-tracking everything. Grey-on-grey low-contrast text.
- Placeholder avatars from pravatar or unsplash. Any network image.
- Fake precision with no design intent: random stats, random badges.

---

## 3. Interaction and feel

A component is judged in motion, not in a screenshot. Every component should
feel calm, immediate and physical: it answers the pointer within a frame,
moves only when there is a reason, and never fights the person using it.
Minimal is not the same as static. The polish is in the states.

### Motion tokens

| Token | Value | Use |
| --- | --- | --- |
| `ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | entrances, state changes, anything arriving |
| `ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | morphs and things travelling across the screen |
| `ease-in` | `cubic-bezier(0.4, 0, 1, 1)` | exits only |
| micro | 120–160ms | hover, press, colour, icon nudges |
| small | 180–240ms | toggles, tooltips, popovers, tabs |
| medium | 280–420ms | panels, drawers, chart morphs, accordions |
| large | 500–800ms | first-view reveals and section entrances |
| `spring.ui` | stiffness 500, damping 40 | selection pills, indicators, layout moves: snappy, no bounce |
| `spring.drag` | stiffness 320, damping 30, carry release velocity | anything dragged, flung or thrown |
| `spring.soft` | stiffness 180, damping 22 | magnetic pulls, cursor followers, tilt |

Exits run at about two thirds of the entrance duration. Playful components
may show one visible overshoot; nothing else bounces.

### Every interactive element has all of these

- **Hover** (pointer devices only): one clear step, not three. The surface
  lifts by 3–4% white (or darkens on light), the text goes to full strength,
  and directional icons nudge 1–2px toward the action. Micro duration.
- **Press:** scale 0.97–0.98 for buttons and cards (or 1px down for pills),
  80–100ms in, springing back on release. Colour alone is not press
  feedback. Press feedback is mandatory on touch.
- **Focus-visible:** a 2px ring offset against the surface it sits on, shown
  instantly (no transition on the ring), keyboard only, never on click.
- **Selected:** indicators travel between options with a shared layout
  animation (`layoutId`) on `spring.ui`. They never jump.
- **Disabled:** 35–45% opacity, `cursor-not-allowed`, no hover response.
- **Loading and success:** the control keeps its size; a spinner, progress
  or check replaces the label inside the same box, then settles back.
- **Empty and error:** designed, written and animated like any other state.

### Feel rules

1. **Respond within a frame.** Hover and press feedback has no delay.
   Tooltips are the only delayed thing: 300–500ms to open, instant to close,
   instant when moving between neighbours.
2. **Nothing moves unless the user caused it,** except one ambient signal
   per component (a live dot, a slow drift, a ticking value), which pauses
   offscreen and in hidden tabs.
3. **Everything is interruptible.** State animations use motion values or
   springs, so a reversed hover or a second click reverses mid-flight
   instead of finishing first. CSS keyframes are for ambient loops only.
4. **Continuity over cuts.** Elements that persist between states morph
   (layout animation). Swapped content cross-fades with a 4–8px offset and a
   2–4px blur, so the eye can follow it.
5. **Numbers count.** Changing figures tween to their new value with
   tabular numerals; they never jump or reflow.
6. **Surfaces know where the pointer is.** Cards and panels may carry a
   pointer-tracked spotlight or edge light (a radial gradient at 6–10%
   white). Primary actions may pull magnetically, at most 6–8px and at most
   one per view.
7. **Reveal once.** Scroll reveals run once, at 20–30% visibility, with a
   12–24px offset over 500–700ms and a 40–80ms stagger. Nothing
   re-animates on the way back up.
8. **Touch is first-class.** Every hover reveal has a tap equivalent. Drags
   use pointer capture and the right `touch-action`, and never trap the
   page's vertical scroll.
9. **No theatre.** No rotate-ins, no bouncing entrances, no infinite pulses
   on content, no animation longer than 800ms that the user has to wait for.
10. **Reduced motion keeps meaning.** Opacity changes stay (150ms or less);
    transforms, parallax, magnetism, tilt and loops go.

### Workflow polish checks

- Review editing, review, confirmation, pending, success, failure and empty states.
  Preserve draft values across these transitions and after rejected host callbacks.
- Precise entry owns its current draft revision. An older accepted request must
  not replace newer typing. Focus alone does not make a field dirty; untouched
  fields still follow authoritative host updates.
- Focus recovery belongs to the component only while the user stays with it.
  A real primary click on blank space outside must retire remembered focus,
  including the path where `blur.relatedTarget` is null. Secondary contacts must
  not steal the primary interaction's ownership. Observe actual removal or
  disabling of supplied controls even if their stage ID and height are unchanged.
- Live reduced motion explicitly stops and sets every animated value. Changing
  a transition duration while its target stays unchanged does not stop an older
  tween. Keep ordinary motion and actual media or requests working.
- Animate the measured container height separately from its content. Do not scale
  text to imitate resizing. Use short, keyed entrances and exits for changing
  details, with staggered text where it helps the reading order.
- Make outgoing content inert and hide it from assistive technology while its
  exit runs. Hidden panels must not retain reachable buttons or scroll regions.
  Readable old and new text must not overlap on the same baselines; retire the
  outgoing text before the incoming text enters when a crossfade ghosts it.
- Measure logical layout separately from transformed screen rectangles. Review
  the actual painted text and every plain or linked label for containment.
  Long filenames must wrap even when they are ordinary informational text.
- Validate raw identities before computing aggregate bills or budgets. Visual
  deduplication must not hide conflicting data. Missing or invalid values stay
  explicit. Use a boolean length check before JSX conditionals so an empty array
  does not paint a stray numeric zero.
- Responsive proof includes the intended column and reading order, not only
  zero document overflow. Named container queries need valid syntax; compare
  their thresholds to the actual container width rather than the viewport.
- Sliders, checkboxes, radios, switches and number steppers come from the
  control kit (`docs/controls/`), embedded with `scripts/sync-controls.mjs`.
  Never ship a browser-default control tinted with `accent-color`, or a
  one-off restyle of one. A custom-drawn control is reserved for the
  component's own idea (a dial, a dual range, a scrubber over a chart) and is
  held to the same hover, press, focus and state-change bar.
- Keep dropdown labels and chevrons equally inset. Custom menus must support
  arrows, Home, End, Escape, disabled-option skipping and focus restoration;
  constrain them to both dimensions of the viewport. Document a native option
  for workflow selects that ship a custom default.
- Native dropdowns need an inset indicator too. Reserve 40px at the text's end
  for a 16px chevron positioned 12px from the edge; ordinary select padding
  does not move the browser's arrow. Mirror the inset in RTL, retain native
  keyboard behaviour, and restore the native indicator in forced colours.
- Check the live replay against `meta.demo.steps`. A recorded cursor must wait
  for a changed field to settle before targeting it; an attractive video is not
  evidence that its final action actually completed.

### Checking the feel

Record it. `node scripts/rec.mjs <slug> --steps="..."` drives the preview
with a pointer and keyboard and writes a video and a GIF, so hover, press,
focus and state changes can be reviewed frame by frame. A component isn't
done until its recording feels right at full speed.

## 4. Responsive by default

- **Respond to the container, not the viewport.** Put `@container` on the root
  and use container variants (`@md:`, `@2xl:`) so a component works in a
  sidebar column as well as full width. Measure canvases and SVGs with
  ResizeObserver.
- Must look intentional at **320, 390, 768, 1024, 1440 and 1920px** wide.
  Not "doesn't break": *designed* at each size.
- **Zero horizontal overflow at any width.** The screenshot tool flags it.
- Touch targets are at least 44×44px on mobile, and nothing depends on hover
  alone: hover reveals have a tap or always-visible equivalent on touch.
- Tables become cards or scroll inside their container on small screens.
- Use `clamp()` for display type. Don't make text tiny to fit.
- Mobile (React Native) components work from 360 to 430pt wide and look right
  on a tablet: at 820 and 1180pt nothing stretches edge to edge. They respect
  the safe area by padding the top 54pt or so in the demo, and they never
  hard-code a device height.
- **Native apps** (`blockType: "app"`, `"tablet": true`) are laid out three
  times: a phone, a tablet upright and a tablet on its side. They measure their
  own box with `onLayout`, never the window, because an iPad app can have a
  third of the screen. Under 600pt is a phone, from 960 a tablet on its side.
  They are built on `registry/pro/_kit/app-kit.tsx`: name the parts between the
  `@app-kit` markers and run `node scripts/sync-screen-kit.mjs`. Film them with
  `node scripts/record-apps.mjs <slug>`, which puts the tablet and the phone in
  one picture, by night and by day.
- **A phone is stricter than the browser preview.** These all looked perfect on
  the web and crashed or broke on an iPhone, an iPad or Android. `tests/native-engine.test.ts`
  and `tests/browser/native-animation-rules.mjs` hold them:
  - One view, one driver. JavaScript can't animate a value the native driver
    has, or one that shares a view's style with it. Put the two on nested views.
  - The native driver can't set `width`, `height`, `left`, `top` or margins.
  - A column that only becomes one on a wide screen takes
    `{ width: 0, flexGrow: 1 }`, not `flex: 1`: iOS keeps the width from the
    first layout. `aspectRatio` with a fixed `height` does the same.
  - The phone's engine has no `Intl.RelativeTimeFormat`, `Intl.ListFormat`,
    `Intl.PluralRules`, `formatToParts`, `formatRange` or `toSorted`, and it
    ignores unit, compact and sign options. Write those out by hand, with a
    fallback.
  - An undrawn stroke with round caps leaves a dot on iOS. Hide it.
  - A child is measured inside the room its parent has. Content in a drawer
    that opens to its own height is `position: "absolute"`, or it measures 0
    and never opens. Text in a very short row needs a `height`.
  - `react-native-svg` finds a gradient or pattern only inside the same `Svg`,
    leaves out one with a `patternTransform`, and takes 100% on an absolute
    `Svg` inside its parent's padding: wrap it in an absolute `View`.
  - A shape at 100% keeps its first size when an iPad is turned. Stretch lights
    with `viewBox="0 0 100 100" preserveAspectRatio="none"`; draw patterns
    3000 wide and let the `Svg` crop them.
  - After a native animation ends, move its value with another animation, not
    `setValue`: the next render puts the old one back. Turn the iPad to check.
  - `expo-blur` only tints on Android, so words show through glass that floats
    over a page. Give it a nearly solid colour there (`FROST` in any native
    part). Glass over a plain backdrop can stay clear.
  - Android crops shadows and glows to a view that has a `filter`, even
    `blur(0px)` once it has finished. Blur text in on the web alone.
  - Both systems draw the keyboard over the app. Put a screen with a text field
    inside `AboveKeyboard`, and place its bottom bar in there too: padding does
    not move a child placed by its edges. Tap the field on a phone to check.
  - Give a text field its value in the same render as the keystroke. A value
    passed on from an effect (a `Swap` that holds its children, an overlay set
    from below) arrives late: the cursor jumps and quick letters are lost.
  - Stop a running `Animated.stagger` before starting its reverse, or parts
    still waiting to open will open after everything has closed.
  - Words grow with the reader's text setting, and Android doubles them at the
    largest. Cap every `Text` and `TextInput` at 1.4 times, and multiply boxes
    with a set size by the same amount (`GROW`), so nothing is cut off. Words in
    a picture (a printed ticket, a status bar) don't grow. Check at the largest
    setting on both systems. Android grows a set `lineHeight` past the cap.
- **What a screen reader hears.** Walk each part with TalkBack and VoiceOver, or
  read the list of stops:
  - iOS has no live regions, and React Native drops `accessibilityLiveRegion`
    there silently. Use `useSaid` or `<Say>` as well, which speak only on iOS:
    announcing on Android too says everything twice.
  - A sheet hides the screen behind it (`importantForAccessibility=
    "no-hide-descendants"` on Android, `accessibilityViewIsModal` on iOS),
    takes focus when it opens, and closes with Android's Back and VoiceOver's
    escape gesture (`onAccessibilityEscape`).
  - A number and its unit are one stop: `accessible` with a label on the row.
    Initials in a circle beside a name, axis marks and drawings are hidden.
  - Anything done by dragging can also be done by a tap or an action.
  - A slider is `accessibilityRole="adjustable"`, never `role="slider"`: iOS
    gives the second no swipe up and down. It needs `accessible` too, as iOS
    skips a labelled `View` without it.
  - A control you slide or hold also needs `onAccessibilityTap`. An `activate`
    action alone leaves VoiceOver's double tap doing nothing.
  - Hide the text inside anything with `increment` and `decrement` actions.
    TalkBack takes those for a scroller and reads what is inside again.
  - TalkBack reads a number again each time it changes while it rests there. A
    clock gets a label in minutes, or steps of 15 seconds, with the ticking
    text hidden. Otherwise it counts every second out loud.
  - Android sorts neighbours by where they were laid out, not by `transform`.
    Lay moved rows out in reading order, in a layer of their own.

## 5. Accessibility

- Semantic elements first: `button` for actions, `a` for navigation, plus
  headings in order, lists, `nav`, `section` with labels.
- Every interactive element works by keyboard, with a visible
  `focus-visible` style.
- Icon-only buttons get an `aria-label`. Decorative SVG gets
  `aria-hidden="true"`.
- `prefers-reduced-motion`: use `useReducedMotion()` from motion or the
  `motion-reduce:` variant. With reduced motion there's no autoplay, no
  parallax and no looping animation.
- Live regions for streaming or async updates where it helps
  (`aria-live="polite"`).
- Mobile: `accessibilityRole`, `accessibilityLabel` and
  `accessibilityState` on Pressables.

## 6. Visual QA loop (required)

A dev server runs at `http://localhost:3100` (the scripts' default; `npm run dev`
alone starts on 3000, so start it with `-- -p 3100` or pass `--base` to every
script). Every component is visible at
`/preview/<slug>`.

```bash
node scripts/build-registry.mjs
node scripts/shot.mjs <slug> --out=test-results/shots   # 1440, 768, 390 (mobile: 390×844)
```

Open every screenshot and critique it honestly, as a demanding design director
would. Check:

1. Would this look at home on a top-tier studio's site? Does it have an idea?
2. Hierarchy: is it obvious what to read first, second and third?
3. Spacing: is the rhythm consistent, does anything look cramped or float,
   is everything aligned to something?
4. Typography: are the sizes deliberate, are there widows or awkward
   wraps, is the line length sensible?
5. Does it work at 390px, or is it just squashed?
6. Any overflow warning, console error, clipped text or overlapping elements?

Fix and re-shoot until the answer is an unqualified yes. For interactive states
(open menus, toggled pricing, hover cards, success screens), write a small
throwaway Playwright script that clicks, hovers or types, and screenshot that
state too.

## 7. How to add demo + controls (checklist)

1. Add `data-demo="…"` to the elements the demo touches (a trigger, a
   field, a send button; dynamic names like `` data-demo={`range-${key}`} ``
   are fine).
2. Make the default export take `overrides: Partial<Props> = {}` and spread
   them on the featured instance.
3. Add `demo` and `controls` to `meta.json`.
4. Run the per-component check against a running dev server:

   ```bash
   npm run dev -- -p 3100        # or reuse one that's already running
   node scripts/check-component.mjs <slug> --base=http://localhost:3100
   ```

   It validates the four files, demo and controls (`build-registry.mjs
   --only=<slug> --dry-run`, which writes nothing), screenshots the preview
   at 1440, 768 and 390 into `test-results/check/<slug>/` (failing on
   overflow or console errors), flips every control and fails if one changes
   nothing, and records the demo to `public/previews/<slug>.mp4` (failing on
   a missing target, a console error, a video over 400 KB or one outside
   3–8 s). A contact sheet of the video lands next to the screenshots. Open
   them all and judge them as §6 says. `--no-video` skips the recording.

**Running many at once.** The check is built for parallel builders sharing
one dev server: validation is read-only, every output path is per slug, the
video replaces its file atomically, and the shared generated files
(`registry/__generated__/*`, `public/r/*`) are only ever written by a full
`build-registry.mjs`, which takes a lock (`registry/__generated__/.build.lock`,
stale after 2 minutes or when its process is gone), reads the registry inside
the lock and swaps each file in with an atomic rename. So concurrent runs
serialise and the last one includes every component on disk. Don't run
`next build` or a second `next dev` in the same checkout while others work;
they share `.next/`.

Worked example: `registry/free/button-hold-confirm` (a tap, a hold that
deletes a row, a hold that fails) and, for an action control, the Pro
`three-voice-orb`.

The scripts find Chromium in `$CHROMIUM_PATH`, the CI image, Playwright's
own download, or failing that the newest full Chromium in the local
Playwright cache. Prefer a full build to `chrome-headless-shell`, which
starves animation frames while a button is held.

For a parallel expansion, assemble the four files under private `_drafts/`
and move the complete folder into its published location together. The site
typecheck excludes those unpublished drafts. Serialize visual probes and
recordings, and keep shared JSX/CSS and loader generation still during capture.
Review the actual decoded motion as well as timestamp quality. Preserve failed
captures as evidence; a nominal 60 fps export cannot establish smoothness.

## 8. Licence

- `registry/free/**` is MIT.
- `registry/pro/**` is proprietary (see `LICENSE-PRO.md` in the private
  repo). It's never committed to the public repository. The folder is
  gitignored, and CI clones the private repo into it at build time.

## Composed blocks

A block is a complete page or workflow built from existing catalogue components.
It uses the same four-file contract and the same Pro licence boundary. New blocks
default to Pro. Set `kind: "block"`, a `blockType` (`dashboard`, `report`,
`settings`, `landing-page` or `workspace`), and `components` with at least two
published web component slugs in `meta.json`.

The block is the explicit exception to standalone component imports. Its source
may import only the catalogue files declared in `components`, using their real
relative repository paths. The build converts these imports to sibling files
for installation. It rejects unknown imports, unpublished or mobile dependencies,
cycles and free blocks that depend on Pro source. Individual components remain
self-contained.

A landing page may instead be one self-contained file, like a screen. It then declares
no `components` and imports nothing from the catalogue. Every section is driven by a typed
prop, `null` removes that section, and placeholder proof says it is a placeholder on the page.

The shadcn registry resolves public dependencies by URL and Pro dependencies
through `@design-for-ai-pro`, preserving its configured authorization header.
The Design for AI CLI resolves and fetches the entire composition before writing
any file. Blocks must expose real data and callback contracts, preserve the
underlying components' keyboard behaviour, provide an honest offline demo, and
receive narrow-layout, reduced-motion and integration checks.

## Whole screens

A screen is the piece of software a company opens every morning: an inbox, an
admin area, an approvals desk. It is a block with `blockType: "screen"`, is always
Pro, and fills the window it is given (`className="h-dvh"`).

- **It is one file and imports nothing from the catalogue**, so it declares no
  `components`. The rail, menus, dialogs, toasts, palette and buttons come from the
  private kit in `registry/pro/_kit/screen-kit.tsx`. Name the parts you use in
  `/* @screen-kit Button Menu */ … /* @screen-kit end */` and run
  `node scripts/sync-screen-kit.mjs`. Edit the kit, never a copy.
  `tests/screen-kit.test.ts` fails on drift, and if the kit reaches this repository.
- **Every control does something.** Changes show at once, can be undone, and roll back
  exactly when a callback rejects, with the reason in words.
- **It keeps your place.** Acting on a row, sorting or sending never swaps what is open
  or moves someone who has scrolled up. What you just sent is always in view.
- **Keyboard first:** ⌘K jumps anywhere, J and K move, single letters act, Escape goes
  back one step. Shortcuts stay quiet while typing or while a dialog is open.
- **Four looks and four widths:** `theme` light and dark, `look` solid and glass, at
  1440, 1100, 820 and 390. At 390 it is a phone layout with 44px targets, not a squeeze.
- **Sums add up**, dates are measured from a `now` prop, and names and addresses are
  invented (`.example`). Include long names, an empty view and a refusal.
- **Record it** with `--frame-viewport --web-width=1216 --web-height=760`, so the card
  shows the whole screen.

Screens and the flows beside them are ordered in `lib/block-collections.mjs`, which
the Blocks page, the home page and `/blocks.md` share.

**Record both.** A component written to open light still keeps its dark recording in `public/previews/<slug>` and its light one in `public/previews/light/<slug>` (`record-demos.mjs <slug> --surface=light`), so the card matches the site by day and by night.
