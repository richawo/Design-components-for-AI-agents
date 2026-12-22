Build a floating action button made of liquid glass, in React 19, Tailwind v4 and motion/react. Pressing it pulls the glass apart into one droplet per action; choosing one draws them back together.

**Material.** Render the scene and the glass in one WebGL2 canvas behind ordinary DOM buttons. Each button's rectangle is a signed distance field; join them with a polynomial smooth minimum so neighbours within 54px run together. Inside the field, bend the scene with Snell's law (index 1.5) through a convex bezel, split red, green and blue slightly at the edge, blur by sampling mipmaps, then add a 1.5px lit rim facing a light at the top left. Do not use `backdrop-filter: url()`: it only works in Chromium. Fall back to a plain `backdrop-filter` blur when WebGL2 is missing.

**Layout.** A round 88px button. Droplets are 76px and land 156px from its centre, spread evenly over a 132° arc centred straight up. Labels sit 8px under each droplet. Three to five actions.

**Typography.** Labels 13px, weight 500, tracking −0.01em, white with a soft 10px shadow so they hold up over bright folds. Icons 24px inside droplets, 32px in the button.

**Colour.** White ink only. The glass has a 16% near-black tint and 0.2 frost, so the scene supplies the colour: folded light in ember (#1e0706, #cc3a16, #ff9e5c, #ffecd0) or another palette.

**Motion.** Droplets leave on a spring (stiffness 260, damping 19), 45ms apart from the middle outwards, growing from 62% to full size, so the necks stretch, thin and snap on their own. They return on a stiffer spring (340, 32) in the opposite order. The plus turns 135° into a close mark. After a choice the button shows a check for 1.5s. Icons arrive with a 6px blur that clears once the droplet has separated. With reduced motion everything swaps in place.

**Accessibility.** A menu button: `aria-haspopup="menu"`, `aria-expanded`, `role="menu"` and `menuitem`. Opening by keyboard focuses the first action; arrows, Home and End move; Escape closes and returns focus; Tab leaves. The closed menu is `inert`. A status region names the chosen action.

**Don't.** No CSS blur pretending to be refraction, no gooey SVG filter that softens the icons, no coloured droplets, no glow, no bounce on close.
