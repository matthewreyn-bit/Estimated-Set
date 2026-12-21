// The Miracle Set coin (owner's design, Dec 21; was the Wish Set, renamed by the owner the same day): relief pressed into the page's blue, the opening's stepped flames radiating
// from a centre flame, MIRACLE lettered along the top of the rim and SET along the bottom (was WISH SET on both). No gold: it's the sky's blue.
const f2 = (v) => +v.toFixed(2);
const flame = (x, y, w, h) => 'M' + [[-w, 0], [-w, -0.34], [-0.68 * w, -0.5], [-0.68 * w, -0.64], [-0.36 * w, -0.78], [-0.36 * w, -0.88], [0, -1],
  [0.36 * w, -0.88], [0.36 * w, -0.78], [0.68 * w, -0.64], [0.68 * w, -0.5], [w, -0.34], [w, 0]]
  .map(([a, k], i) => `${f2(x + a)} ${f2(y + (i === 0 || i === 12 ? 0 : k * h))}`).join('L') + 'Z';

/** `id` keeps each copy's gradient and text paths apart when two coins are on one page. */
export function coin(id = 'coin') {
  const rays = [];
  for (let i = 0; i < 12; i++) rays.push(`<path transform="rotate(${i * 30} 60 60)" d="${flame(60, 47.5, 4.4, 22)}"/>`);
  const star = (a) => {
    const x = 60 + 50 * Math.cos(a), y = 60 + 50 * Math.sin(a);
    return `<path d="M${f2(x)} ${f2(y - 3)}L${f2(x + 1)} ${f2(y)}L${f2(x)} ${f2(y + 3)}L${f2(x - 1)} ${f2(y)}Z"/>`;
  };
  const art = `${rays.join('')}<path d="${flame(60, 66.5, 6.2, 16)}"/><circle cx="60" cy="60" r="11.5"/><circle cx="60" cy="60" r="38.5"/><circle cx="60" cy="60" r="57.5"/>`;
  const word = (p, w) => `<text font-family="Courier Prime, Courier New, monospace" font-weight="700" font-size="14.5" letter-spacing="2.2" text-anchor="middle"><textPath href="#${id}${p}" startOffset="50%">${w}</textPath></text>`;
  const text = word('top', 'MIRACLE') + word('bot', 'SET') + star(0) + star(Math.PI);
  return `<svg viewBox="0 0 120 120" aria-hidden="true">
    <defs>
      <radialGradient id="${id}d" cx="50%" cy="50%" r="50%"><stop offset=".8" stop-color="#06102a" stop-opacity=".22"/><stop offset="1" stop-color="#06102a" stop-opacity=".4"/></radialGradient>
      <path id="${id}top" d="M 15.5 60 A 44.5 44.5 0 0 1 104.5 60"/>
      <path id="${id}bot" d="M 9.6 60 A 50.4 50.4 0 0 0 110.4 60"/>
    </defs>
    <circle cx="60" cy="60" r="57.5" fill="url(#${id}d)"/>
    <g fill="none" stroke-linejoin="round" stroke-linecap="round">
      <g stroke="#040b1f" stroke-width="2.2" transform="translate(.9 1.1)" opacity=".9">${art}</g>
      <g stroke="#dbe5ff" stroke-width="1.4" transform="translate(-.7 -.8)">${art}</g>
      <g stroke="#2556b0" stroke-width="1.2">${art}</g>
    </g>
    <g fill="#040b1f" transform="translate(.8 1)" opacity=".95">${text}</g>
    <g fill="#eef3ff">${text}</g>
  </svg>`;
}
