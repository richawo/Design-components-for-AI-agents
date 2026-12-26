/** The stage around a recorded phone: 700px tall with 44px corners, cut out of a flat night or a lit day. */
export function phoneStage({ width, height, w, h, day = false }) {
  const x = Math.round((width - w) / 2), y = Math.round((height - h) / 2);
  const hole = `<mask id="m"><rect width="100%" height="100%" fill="#fff"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="44" fill="#000"/></mask>`;
  if (!day) return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs>${hole}</defs><rect width="100%" height="100%" fill="#050505" mask="url(#m)"/></svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs>${hole}
    <linearGradient id="g" x1="0" y1="0" x2="0.75" y2="1"><stop offset="0" stop-color="#f1f3f9"/><stop offset="0.55" stop-color="#dfe5f1"/><stop offset="1" stop-color="#f2e9e6"/></linearGradient>
    <filter id="s" x="-60%" y="-30%" width="220%" height="170%"><feGaussianBlur stdDeviation="26"/></filter></defs>
    <g mask="url(#m)"><rect width="100%" height="100%" fill="url(#g)"/>
      <rect x="${x + 10}" y="${y + 34}" width="${w - 20}" height="${h - 10}" rx="44" fill="#28345c" opacity="0.42" filter="url(#s)"/>
      <rect x="${x - 8}" y="${y - 8}" width="${w + 16}" height="${h + 16}" rx="52" fill="#16161a" stroke="#3a3a42" stroke-width="1"/></g></svg>`;
}

/** A tablet with a phone standing in front of its right edge, in four layers: the ground with the tablet's body, the tablet screen's shape, the phone's shadow and body, and the phone screen's shape. */
export function deviceStage({ width, height, tablet, phone, day = false }) {
  const svg = (w, h, inside) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${inside}</svg>`;
  const shape = (box) => svg(box.w, box.h, `<rect width="100%" height="100%" fill="#000"/><rect width="${box.w}" height="${box.h}" rx="${box.r}" fill="#fff"/>`);
  const [shell, edge, shadow, depth] = day ? ["#16161a", "#3a3a42", "#28345c", 0.42] : ["#1a1a1c", "#34343a", "#000", 0.9];
  const body = (box, border, id) => `<filter id="${id}" x="-60%" y="-30%" width="220%" height="170%"><feGaussianBlur stdDeviation="24"/></filter>
    <rect x="${box.x + 8}" y="${box.y + 30}" width="${box.w - 16}" height="${box.h - 6}" rx="${box.r}" fill="${shadow}" opacity="${depth}" filter="url(#${id})"/>
    <rect x="${box.x - border}" y="${box.y - border}" width="${box.w + border * 2}" height="${box.h + border * 2}" rx="${box.r + border}" fill="${shell}" stroke="${edge}"/>`;
  const ground = day
    ? '<linearGradient id="g" x1="0" y1="0" x2="0.75" y2="1"><stop offset="0" stop-color="#f1f3f9"/><stop offset="0.55" stop-color="#dfe5f1"/><stop offset="1" stop-color="#f2e9e6"/></linearGradient><rect width="100%" height="100%" fill="url(#g)"/>'
    : '<radialGradient id="g" cx="0.4" cy="0.1" r="1"><stop offset="0" stop-color="#17181d"/><stop offset="1" stop-color="#050505"/></radialGradient><rect width="100%" height="100%" fill="url(#g)"/>';
  return { ground: svg(width, height, ground + body(tablet, 9, "t")), tabletShape: shape(tablet), phoneShade: svg(width, height, body(phone, 7, "p")), phoneShape: shape(phone) };
}
