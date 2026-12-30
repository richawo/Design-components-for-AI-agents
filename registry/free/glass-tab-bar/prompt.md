Build a tab bar of real glass in React 19, Tailwind v4 and motion/react. The selection is a clear lens you can press, drag and release over another tab. A round search droplet beside it pours open into a field while the bar gathers into a single droplet.

**Material.** Render the scene and the glass in one WebGL2 canvas behind ordinary DOM. The bar and the search droplet are signed distance fields joined with a smooth minimum, so they run together within 26px of each other. Bend the scene with Snell's law (index 1.5) through a 26px convex bezel, with slight dispersion, frost from mipmaps and a 1.5px rim lit from the top left. The lens is a second layer above the bar and bends the bar beneath it. Do not use `backdrop-filter: url()`: it only works in Chromium. Without WebGL2, fall back to a plain backdrop blur.

**Layout.** The bar is 96px tall with 8px inset and fully round ends. Tabs are up to 118px wide, icon over label. The search droplet is a 96px circle, 16px away. Together they keep one constant width, so nothing around them moves when search opens. On a phone tabs narrow to share the space evenly. Once a tab is under 52px wide (four tabs and search on a 320px screen) the labels step away and the icons stand alone, still named for screen readers.

**Magnification.** Draw the tabs twice. The resting copy sits at 74% ink and is masked away exactly where the lens is. Inside the lens is a full-strength, slightly heavier copy, clipped to the lens and scaled with it, so icons and labels genuinely grow as they pass under the glass.

**Typography.** Labels 13px, weight 500, tracking −0.01em; 600 under the lens. Icons 28px. Search text 19px, weight 500. Badges are 17px white discs with 11px tabular figures.

**Colour.** White ink on smoked glass (34% near-black tint, 0.42 frost), or near-black ink on milk glass. The scene supplies the colour.

**Motion.** The lens follows the pointer on a stiff spring and lands on the nearest tab (stiffness 420, damping 32). Held, it swells to 116%. It stretches up to 22% along its travel in proportion to its speed and thins to match. Search opens on one spring (300, 30) shared by both slabs; their contents cross with a 6px blur in 200ms. With reduced motion, states swap in place.

**Accessibility.** A labelled `nav` with real buttons and `aria-current="page"`. Badges are part of the button's name. Search is a `role="search"` region: opening moves focus to the field, Escape closes it, clears the query and returns focus.

**Don't.** No sliding underline, no coloured active state, no glow, no icons that change shape, no layout shift around the bar.
