// Relief for the gold "original night" band (owner, Dec 20: "more geometric and denser"): small Deco
// chevrons and diamonds, drawn only as shadow and light so the gold shows through.

function chevrons(stroke, w) {
  const l = (d) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="miter"/>`;
  return l('M0 9 L8 3 L16 9 L24 3 L32 9') + l('M0 13 L8 7 L16 13 L24 7 L32 13') +
    l('M8 18 L12 22 L8 26 L4 22 Z') + l('M24 18 L28 22 L24 26 L20 22 Z') + l('M16 20 L16 24') + l('M0 20 L0 24') + l('M32 20 L32 24');
}

export function goldRelief() {
  const t = (c, x) => `<g transform="translate(${x} ${x})">${chevrons(c, 1.3)}</g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">` +
    t('rgba(120,78,0,0.30)', 0.8) + t('rgba(255,255,235,0.55)', -0.5) + '</svg>';
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
