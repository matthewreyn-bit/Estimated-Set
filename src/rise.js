// The Miracle Set's light to white (owner, Dec 23: "I like the miracle fade to white best... so they're all the same"):
// a glow, white at the heart with a peach and pink edge, grows from a point until the screen is white, then `onWhite`
// runs underneath and the white lifts. Same gradient and timing as the coin's (coinwave.js): 1.3 s to grow, the page
// changes at 1.35 s, the white lifts from 1.6 s over 0.8 s. GLOW_STOPS and riseRadius are shared with the opening.
export const GLOW_STOPS = `<stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#fff"/>
  <stop offset=".68" stop-color="#ffeadf"/><stop offset=".82" stop-color="#ffc2b4" stop-opacity=".85"/>
  <stop offset=".92" stop-color="#f08aa0" stop-opacity=".35"/><stop offset="1" stop-color="#f08aa0" stop-opacity="0"/>`;
export const RISE = 1.3, RISE_OPEN = 1.35, RISE_LIFT = 1.6, RISE_FADE = 0.8;
export const riseEase = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const cl = (t) => Math.max(0, Math.min(1, t));

export function riseToWhite(onWhite, { cx = innerWidth / 2, cy = innerHeight / 2 } = {}) {
  const W = innerWidth, H = innerHeight;
  const R = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) + 40;
  const ov = document.createElement('div');
  ov.className = 'rise-white';
  ov.style.cssText = 'position:fixed;inset:0;z-index:9999;pointer-events:auto';
  ov.innerHTML = `<svg width="${W}" height="${H}" style="position:absolute;inset:0" aria-hidden="true"><defs>
    <radialGradient id="rw-glow">${GLOW_STOPS}</radialGradient></defs>
    <circle cx="${cx}" cy="${cy}" r="0" fill="url(#rw-glow)"/></svg>`;
  document.body.appendChild(ov);
  const glow = ov.querySelector('circle');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let start = null, opened = false;
  const open = () => { if (!opened) { opened = true; onWhite(); } };
  const frame = (now) => {
    if (start === null) start = now;
    let t = (now - start) / 1000;
    if (reduce) t = Math.max(t, RISE_OPEN);
    glow.setAttribute('r', R * 1.6 * riseEase(cl(t / RISE)));
    if (t > RISE_OPEN) open();
    ov.style.opacity = 1 - cl((t - RISE_LIFT) / RISE_FADE);
    if (t > RISE_OPEN) ov.style.pointerEvents = 'none';
    if (t < RISE_LIFT + RISE_FADE) requestAnimationFrame(frame);
    else { open(); ov.remove(); }
  };
  requestAnimationFrame(frame);
}
