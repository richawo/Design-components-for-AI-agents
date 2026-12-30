Build a room control panel in real glass with React 19, Tailwind v4 and motion/react. The light behind the glass is the light being controlled: raise the brightness and the whole scene brightens, cool the lamps and it turns from candlelight to daylight.

**Material.** Render the scene and every tile in one WebGL2 canvas behind ordinary DOM. Each tile is a signed distance field that bends the scene with Snell's law (index 1.5) through a 30px convex bezel, with slight dispersion, 0.5 frost and a 1.5px rim lit from the top left. Tiles sit 14px apart and run together within 13px, so a tile that swells under a finger touches its neighbours like water. Do not use `backdrop-filter: url()`: it only works in Chromium. Without WebGL2, fall back to a plain backdrop blur.

**Layout.** Four columns of 116px with 14px gaps. A header across the top (100px tall) with the room's name, a one-line summary and a power switch. Below it, two vertical sliders two rows tall and a 2×2 block of round lamp buttons. A heating strip across the bottom with a stepper. Corners are 36% of a column. The columns shrink together on a phone. Once they would fall under 74px the gaps close to 8px, so every name still fits.

**Typography.** Room name 21px, weight 600, tracking −0.03em. Summary 14px at 74%. Slider values 21px tabular, names 13px. Heating target 34px, weight 600, tracking −0.045em.

**Colour.** White ink on smoked glass. Lit things are filled with the lamps' own white, which moves from #f6fbff in daylight to #fff0cc in candlelight, with near-black ink on top. The switch's track takes the lamps' stronger colour. There is no other colour.

**Motion.** A slider moves with the hand from wherever it is grabbed. Past either end the glass stretches with falling returns, up to 9% taller and 4.5% narrower, and springs back (stiffness 380, damping 22). Lamps swell to 112% while pressed and light spreads from the middle of the droplet. The switch's thumb swells to 135% and turns from milk to clear glass while held. The heating figure rolls 22px through a 4px blur. Holding plus or minus repeats after 380ms and gathers pace, with the figure changing in place. No label on the panel can be selected. The scene washes to new light over about a second. With reduced motion, only the values change.

**Accessibility.** Sliders are vertical `role="slider"` elements with spoken values such as "94 percent, warm"; arrows move 5, Page keys 20, Home and End jump. Lamps use `aria-pressed`, power uses `role="switch"`, and the target temperature is a polite live region.

**Don't.** No glow around lit tiles, no rainbow of accents, no thin horizontal sliders, no icons without names, no fake room photograph.
