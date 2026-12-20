// Art Nouveau relief patterns (owner, Dec 20: "the blue background is too flat... a subtle art nouveau
// pattern that doesn't interfere with the sky gradation"). Drawn only as shadow and light (transparent black
// and white), so whatever colour is underneath shows through unchanged: it reads as relief, not colour.

/** One tile (120 x 160): a whiplash stem rising to a bud, curling tendrils, leaves; mirrored so it repeats. */
function nouveau(stroke, w = 1.6) {
  const half = [
    // the stem: an S-curve from the bottom edge to the top edge (it meets the next tile's stem)
    'M60 160 C60 136 46 122 50 100 C54 78 70 70 66 46 C63 28 54 20 60 0',
    // a whiplash tendril sweeping out to the left and curling in
    'M50 104 C34 100 14 112 12 92 C10 76 28 72 32 84 C35 93 26 96 22 90',
    // a second, smaller curl lower down
    'M54 132 C40 136 30 150 18 146 C8 142 12 130 20 132',
    // a leaf off the stem
    'M66 52 C80 42 96 44 104 30 C90 30 76 34 66 52',
    'M68 50 C80 42 90 38 100 32',
    // the bud: three petals at the top of the stem
    'M60 16 C52 10 52 2 60 -4 C68 2 68 10 60 16',
    'M60 16 C50 18 42 12 40 4',
    'M60 16 C70 18 78 12 80 4',
    // tendrils meeting the tile's side edges, so the pattern flows from tile to tile
    'M0 60 C14 60 22 50 22 38 C22 28 14 26 10 32',
    'M120 120 C106 120 98 128 98 140 C98 150 106 152 110 146',
  ];
  return half.map((d) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round"/>`).join('');
}

/** A relief: each line as a soft shadow below-right and a faint lit edge above-left. Returns a CSS url(). */
function relief(draw, { w, h, shadow, light, face, dx = 1, width }) {
  const t = (c, x) => `<g transform="translate(${x} ${x})">${draw(c, width)}</g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    t(shadow, dx) + t(light, -dx * 0.6) + (face ? t(face, 0) : '') + '</svg>';
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Over the sky, everywhere: faint, so the sky's colours carry on underneath. */
export const skyRelief = () => relief(nouveau, {
  w: 120, h: 160, width: 1.6, dx: 1.2, shadow: 'rgba(0,0,0,0.22)', light: 'rgba(255,255,255,0.075)',
});

/** On the gold "original night" band: the same pattern, smaller (denser) and a little deeper. */
export const goldRelief = () => relief(nouveau, {
  w: 120, h: 160, width: 2.4, dx: 1.4, shadow: 'rgba(120,80,0,0.22)', light: 'rgba(255,255,235,0.40)',
});
