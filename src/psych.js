// The blue background (owner, Dec 20): the encore wallpaper's own elements (the stepped flame, the open door,
// the shafts of light, the water) as one psychedelic picture, not a repeating tile: flame outlines rippling out
// from the door like an op-art poster, rays swirling out from it, the water warping below. Drawn only as a
// relief (a shadow below each line, a faint lit edge above), every line the same strength, so the sky's
// colours carry on underneath.

const W = 400, H = 860, CX = 200, DOOR = 620;

/** The wallpaper's stepped flame, k times its size, rippled. */
function flame(k, i) {
  const w = 30 * k, h = 70 * k;
  const pts = [[-w, 0], [-w, -h * 0.38], [-w * 0.72, -h * 0.5], [-w * 0.72, -h * 0.66], [-w * 0.4, -h * 0.78],
    [-w * 0.4, -h * 0.9], [0, -h], [w * 0.4, -h * 0.9], [w * 0.4, -h * 0.78], [w * 0.72, -h * 0.66],
    [w * 0.72, -h * 0.5], [w, -h * 0.38], [w, 0]];
  // densify each edge, then ripple: a slow wave that turns with each ring
  const out = [];
  for (let s = 0; s < pts.length - 1; s++) {
    const [x1, y1] = pts[s], [x2, y2] = pts[s + 1];
    const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 6));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      out.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
    }
  }
  out.push(pts[pts.length - 1]);
  const amp = Math.min(14, 1.2 + k * 1.1);
  return out.map(([x, y]) => {
    const a = Math.atan2(y, x);
    const r = 1 + (amp / (40 + 40 * k)) * Math.sin(a * 7 + i * 0.55);
    return [CX + x * r + 3 * Math.sin(y / 26 + i * 0.8), DOOR + y * r];
  });
}

const path = (pts) => 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L');

function picture(stroke) {
  const line = (d, w = 1.5) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
  let s = '';
  // the flames, ring after ring, out past the edges of the screen
  for (let i = 0, k = 0.45; k < 16; i++, k *= 1.075) s += line(path(flame(k, i)), 1.3 + Math.min(1.2, k * 0.08));
  // the door
  s += line(`M${CX - 10} ${DOOR} L${CX - 10} ${DOOR - 26} L${CX + 10} ${DOOR - 26} L${CX + 10} ${DOOR}`, 1.8);
  s += line(`M${CX - 6} ${DOOR} L${CX - 6} ${DOOR - 22} L${CX + 6} ${DOOR - 22} L${CX + 6} ${DOOR}`, 1.2);
  // shafts of light swirling out from the door, as in the opening animation
  for (let a = -78; a <= 78; a += 12) {
    const r = (Math.PI * a) / 180;
    const x0 = CX + 30 * Math.sin(r), y0 = DOOR - 14 - 30 * Math.cos(r);
    const R = 900, tw = 0.35;
    const x1 = CX + R * Math.sin(r + tw), y1 = DOOR - 14 - R * Math.cos(r + tw);
    const cx = CX + R * 0.45 * Math.sin(r - 0.12), cy = DOOR - 14 - R * 0.45 * Math.cos(r - 0.12);
    s += line(`M${x0.toFixed(1)} ${y0.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`, 1.1);
  }
  // the horizon and the water, warping as it comes forward
  s += line(`M0 ${DOOR + 0.5} L${W} ${DOOR + 0.5}`, 1.8);
  for (let i = 0, y = DOOR + 12; y < H + 20; i++, y += 9 + i * 2.2) {
    const pts = [];
    for (let x = -10; x <= W + 10; x += 5) {
      pts.push([x, y + (2 + i * 1.4) * Math.sin(x / (18 + i * 4) + i * 1.3) + (i * 0.8) * Math.sin(x / 7 + i)]);
    }
    s += line(path(pts), 1.2 + i * 0.08);
  }
  return s;
}

/** The picture as a CSS url(), sized to cover the screen (anchored at the bottom, where the door is). */
export function psychUrl() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice">` +
    `<g transform="translate(1.3 1.3)">${picture('rgba(0,0,0,0.26)')}</g>` +
    `<g transform="translate(-0.7 -0.7)">${picture('rgba(255,255,255,0.05)')}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
