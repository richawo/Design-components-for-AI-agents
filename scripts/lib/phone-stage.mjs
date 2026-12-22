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
