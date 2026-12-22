Build a music player in a pane of real glass, in React 19, Tailwind v4 and motion/react. The light behind it belongs to the track that is playing, and the scrubber's thumb is a lens that only forms while you hold it.

**Material.** Draw the scene and the glass in one WebGL2 canvas behind ordinary DOM. The pane is a signed distance field with a convex 34px bezel; bend the scene through it with Snell's law (index 1.5), split red, green and blue slightly at the edge, blur by sampling mipmaps, then add a 1.5px rim lit from the top left. The scrubber's track and fill are flat marks drawn inside the pane, so the lens above them really bends them. Do not use `backdrop-filter: url()`: it only works in Chromium. Without WebGL2, fall back to a plain backdrop blur.

**Layout.** One pane, 384px wide, 44px corners, 20px padding. A square cover with 26px corners fills the top. Below it: title and artist on the left, a 48px heart on the right; the scrubber; then previous, a 76px play button and next, 28px apart.

**Typography.** Title 21px, weight 600, tracking −0.03em. Artist 15px at 72%. Times 13px, tabular figures, elapsed on the left and remaining on the right.

**Colour.** White ink on smoked glass (34% near-black tint, 0.62 frost), or near-black ink on milk glass at 56% white. No accent colour. Each track names a four-colour light, such as dawn (#161a34, #d65c54, #fabe92, #fff4e2), and the scene washes from one to the next over about a second.

**Motion.** Holding the scrubber condenses a 52×34px clear lens on a spring (stiffness 480, damping 26) and thickens the track from 7 to 10px. Letting go dissolves it in 220ms. Changing track crossfades the cover from 108%, swaps the title with an 8px rise and a 6px blur, and runs the clock back to zero in 350ms. Pausing settles the cover to 94%. With reduced motion only opacity changes.

**Accessibility.** The scrubber is a `role="slider"` whose value text reads "1:11 of 3:34"; arrows move five seconds, Home and End jump. Play, previous, next and the heart are labelled buttons, and the heart uses `aria-pressed`. The title is a polite live region.

**Don't.** No glow around the pane, no gradient borders, no coloured progress bar, no fake waveform, no permanent thumb.
