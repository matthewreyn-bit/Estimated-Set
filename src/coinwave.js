// The Miracle Set coin's way in (owner's design, Dec 21, mockup version 4): tapping the coin on Shows brings it up in the
// centre of the screen, where it grows big enough to read, turns clockwise twice flat on the screen, dips like a coin
// dropped in water, and sends out overlapping ripples (relief, like the coin) while the page darkens to water blue; then
// light rises from the centre to white, as at the end of the opening, `onWhite` opens My Night underneath and the
// white lifts. About 6.4 s; a tap on it skips to the white. Reduce Motion skips it (main.js).
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const out = (t) => 1 - Math.pow(1 - t, 3);
const cl = (t) => Math.max(0, Math.min(1, t));

const BIG = 230; // coin size at the centre, px
const N = 32, GAP = 0.08, LIFE = 2.4, T_RING = 2.52; // ripples: how many, how often, how long each, when they start
const T_WHITE = 3.9, T_OPEN = 5.25, T_LIFT = 5.5, T_END = 6.4;

export function playCoinWave(coinSvg, startSize, onWhite, { cover = false } = {}) {
  const W = innerWidth, H = innerHeight, cx = W / 2, cy = H / 2;
  const R = Math.hypot(W, H) / 2 + 40;
  const NS = 'http://www.w3.org/2000/svg';
  const ov = document.createElement('div');
  ov.className = 'coin-wave';
  ov.style.cssText = 'position:fixed;inset:0;z-index:9999;touch-action:none';
  // cover: the water fills the screen from the first frame, so nothing of the page under it shows (owner, Dec 21: on Play
  // the Miracle Set starts under the coin, and the playing screen showed through)
  if (cover) ov.style.background = `radial-gradient(circle at 50% 50%, #2a5cb5 0, #1f4fa3 ${Math.round(R * 0.55)}px, #0f1d3d ${Math.round(R)}px)`;
  ov.innerHTML = `<svg width="${W}" height="${H}" style="position:absolute;inset:0" aria-hidden="true">
    <defs>
      <radialGradient id="cw-wat" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${R}">
        <stop offset="0" stop-color="#2a5cb5"/><stop offset=".55" stop-color="#1f4fa3"/><stop offset="1" stop-color="#0f1d3d"/></radialGradient>
      <radialGradient id="cw-glow"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#fff"/>
        <stop offset=".68" stop-color="#ffeadf"/><stop offset=".82" stop-color="#ffc2b4" stop-opacity=".85"/>
        <stop offset=".92" stop-color="#f08aa0" stop-opacity=".35"/><stop offset="1" stop-color="#f08aa0" stop-opacity="0"/></radialGradient>
    </defs>
    <circle class="w" cx="${cx}" cy="${cy}" r="${R * 1.2}" fill="url(#cw-wat)" opacity="0"/>
    <g class="r" fill="none"></g>
    <circle class="g" cx="${cx}" cy="${cy}" r="0" fill="url(#cw-glow)"/>
  </svg><div class="c" style="position:absolute;left:0;top:0;border-radius:50%;transform-origin:50% 50%">${coinSvg}</div>`;
  document.body.appendChild(ov);
  const ac = ov.querySelector('.c'), sv = ac.querySelector('svg');
  const water = ov.querySelector('.w'), glow = ov.querySelector('.g'), rings = [];
  for (let i = 0; i < N; i++) {
    const g = document.createElementNS(NS, 'g');
    g.innerHTML = `<circle cx="${cx}" cy="${cy}" stroke="#040b1f" transform="translate(1.5 2)"/><circle cx="${cx - 0.8}" cy="${cy - 1}" stroke="#dbe5ff"/><circle cx="${cx}" cy="${cy}" stroke="#3f74d0"/>`;
    ov.querySelector('.r').appendChild(g);
    rings.push(g);
  }
  let start = null, opened = false, skip = 0;
  const open = () => { if (!opened) { opened = true; onWhite(); } };
  ov.addEventListener('click', () => { if (!skip) skip = 1; });
  function frame(now) {
    if (start === null) start = now;
    let t = (now - start) / 1000;
    if (skip === 1) { start = now - T_WHITE * 1000 - 600; skip = 2; t = T_WHITE + 0.6; } // a tap: jump towards the white
    const f = ease(cl(t / 0.7));
    const dip = t > 2.4 && t < 2.65 ? 1 - 0.08 * Math.sin((Math.PI * (t - 2.4)) / 0.25) : 1;
    const size = (startSize + (BIG - startSize) * f) * dip;
    const spin = 720 * ease(cl((t - 0.8) / 1.4)); // two turns, clockwise
    sv.style.width = sv.style.height = ac.style.width = ac.style.height = size + 'px';
    ac.style.transform = `translate(${cx - size / 2}px,${cy - size / 2}px) rotate(${spin}deg)`;
    ac.style.background = `radial-gradient(circle, rgba(42,92,181,${f}) 0, rgba(31,79,163,${f}) 70%, rgba(15,29,61,${f}) 100%)`;
    ac.style.boxShadow = `0 ${4 + 12 * f}px ${8 + 18 * f}px rgba(0,0,0,${0.2 + 0.3 * f})`;
    ac.style.opacity = Math.min(cl(t / 0.25), 1 - cl((t - 4.2) / 0.7));
    water.setAttribute('opacity', cover ? 1 : 0.85 * cl((t - T_RING) / 1.2));
    rings.forEach((g, i) => {
      const p = cl((t - T_RING - i * GAP) / LIFE);
      const r = p <= 0 ? 0 : BIG / 2 + (R * 1.15 - BIG / 2) * (0.35 * p + 0.65 * out(p));
      const w = 5.5 * (1 - p) + 1.6;
      g.style.opacity = p <= 0 || p >= 1 ? 0 : Math.pow(1 - p, 0.7) * Math.min(1, p * 10);
      const [a, b, c] = g.children;
      for (const el of [a, b, c]) el.setAttribute('r', r);
      a.setAttribute('stroke-width', w + 2); b.setAttribute('stroke-width', w * 0.7); c.setAttribute('stroke-width', w * 0.45);
    });
    glow.setAttribute('r', R * 1.6 * ease(cl((t - T_WHITE) / 1.3)));
    if (t > T_OPEN) open();
    ov.style.opacity = 1 - cl((t - T_LIFT) / 0.8);
    if (t < T_END) requestAnimationFrame(frame);
    else { open(); ov.remove(); }
  }
  requestAnimationFrame(frame);
}
