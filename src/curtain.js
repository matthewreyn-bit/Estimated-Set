// The mystery show's reveal (owner's design, Dec 19; inspired by a gold Art Deco theatre lobby): a red curtain with
// "Encore" rises on a wallpaper of the app's icon drawn in gold angular piping on the app's night blues, a flash of
// light, then the night's show on that wallpaper. The music keeps playing underneath. A tap during the animation
// goes straight to the card; with Reduce Motion, or if the app isn't on screen, the card shows at once.

const GOLD = 'url(#cw-g)';

/** One tile of the wallpaper: the icon (shafts of light, stepped flame, open door, water) as gold lines. */
function tile(C = GOLD, doorFill = '#ffe2a0') {
  const cx = 60, door = 98;
  const ln = (x1, y1, x2, y2, w = 1.4, o = 1) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${C}" stroke-width="${w}" opacity="${o}"/>`;
  const pl = (pts, w = 1.6, o = 1) => `<polyline points="${pts}" fill="none" stroke="${C}" stroke-width="${w}" opacity="${o}"/>`;
  let s = '';
  for (const a of [-66, -48, -30, -14, 14, 30, 48, 66]) {
    const r = (Math.PI * a) / 180;
    s += ln((cx + 26 * Math.sin(r)).toFixed(1), (door - 10 - 26 * Math.cos(r)).toFixed(1),
      (cx + 70 * Math.sin(r)).toFixed(1), (door - 10 - 70 * Math.cos(r)).toFixed(1), 0.9, 0.55);
  }
  // the flame, stepped like a theatre's fountain: three nested angular outlines
  const flame = (k) => {
    const w = 30 * k, h = 70 * k;
    return [[cx - w, door], [cx - w, door - h * 0.38], [cx - w * 0.72, door - h * 0.5], [cx - w * 0.72, door - h * 0.66],
      [cx - w * 0.4, door - h * 0.78], [cx - w * 0.4, door - h * 0.9], [cx, door - h],
      [cx + w * 0.4, door - h * 0.9], [cx + w * 0.4, door - h * 0.78], [cx + w * 0.72, door - h * 0.66],
      [cx + w * 0.72, door - h * 0.5], [cx + w, door - h * 0.38], [cx + w, door]]
      .map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
  };
  s += pl(flame(1), 1.8) + pl(flame(0.74), 1.3, 0.85) + pl(flame(0.5), 1.1, 0.7);
  // the open door
  s += `<rect x="${cx - 8}" y="${door - 24}" width="16" height="24" fill="${doorFill}" opacity="0.22"/>`;
  s += pl(`${cx - 10},${door} ${cx - 10},${door - 26} ${cx + 10},${door - 26} ${cx + 10},${door}`, 1.8);
  s += pl(`${cx - 7},${door} ${cx - 7},${door - 23} ${cx + 7},${door - 23} ${cx + 7},${door}`, 1.1, 0.8);
  s += pl(`${cx - 7},${door} ${cx - 13},${door + 3} ${cx - 13},${door - 25} ${cx - 7},${door - 23}`, 1.2);
  // the horizon and the water
  s += ln(4, door + 0.5, 116, door + 0.5, 1.6);
  for (let i = 0; i < 3; i++) {
    const y = door + 9 + i * 9;
    const pts = [];
    for (let x = 2 - (i % 2) * 5; x <= 120; x += 10) pts.push(`${x},${y}`, `${x + 5},${y + 3}`);
    s += pl(pts.join(' '), 1, 0.75 - i * 0.15);
  }
  for (let i = 0; i < 4; i++) s += ln(cx - 14 + i * 2, door + 6 + i * 8, cx + 14 - i * 2, door + 6 + i * 8, 1.3, 0.8);
  // deco joins between tiles
  for (const [x, y] of [[0, 0], [120, 0], [0, 150], [120, 150]]) {
    s += `<polygon points="${x},${y - 6} ${x + 6},${y} ${x},${y + 6} ${x - 6},${y}" fill="none" stroke="${C}" stroke-width="1.2"/>`;
  }
  return s + ln(0, 18, 0, 132, 0.8, 0.45) + ln(18, 0, 102, 0, 0.8, 0.45);
}

// The wallpaper behind the curtain (owner, Dec 21: "not dense enough or layered enough"; picked layout 2 of the
// mockups): circles of fire in gold piping, each the opening's two flame outlines turned around a ring, tips out,
// the glowing door in the middle. Large ones on a square lattice, a small one in every gap where four meet. Behind
// them, pressed into the blue with no colour of its own: fine Art Deco fans, and over those a grid of circles and
// arches lined up with the fire circles.
const FLAME_OUT = 'M512 140 C 560 230 640 270 668 380 C 690 300 676 260 664 230 C 760 320 800 450 778 560 C 762 640 720 690 690 716 L 334 716 C 304 690 262 640 246 560 C 226 470 250 380 320 300 C 316 350 330 400 356 430 C 360 330 440 250 512 140 Z';
const FLAME_IN = 'M512 300 C 548 370 610 410 622 490 C 640 450 638 420 630 396 C 690 460 704 560 684 630 C 672 674 650 700 632 716 L 392 716 C 374 700 352 674 340 630 C 322 570 336 500 380 450 C 380 490 392 520 410 540 C 414 460 466 390 512 300 Z';
const FLAME_W = 544.7, FLAME_H = 576; // the outer outline's size; both share the foot at (512, 716)
const f2 = (v) => +v.toFixed(3);

function fireCircle(cx, cy, R, n) {
  const r0 = R * 0.36, k = (R - r0) / FLAME_H;
  const kx = Math.min(k, (2 * Math.PI * (r0 + (R - r0) * 0.3)) / n / FLAME_W * 0.92); // flames side by side, not overlapping
  const fl = (d, sx, sy, w, o) => `<path d="${d}" transform="scale(${f2(sx)} ${f2(sy)}) translate(-512 -716)" stroke-width="${w}" opacity="${o}" vector-effect="non-scaling-stroke"/>`;
  const one = fl(FLAME_OUT, kx, k, 1.5, 1) + fl(FLAME_IN, kx * 0.98, k * 0.98, 0.9, 0.75);
  let g = `<g transform="translate(${cx} ${cy})" fill="none" stroke="${GOLD}" stroke-linejoin="round">`;
  for (let i = 0; i < n; i++) g += `<g transform="rotate(${f2((360 * i) / n)}) translate(0 ${f2(-r0)})">${one}</g>`;
  g += `<circle r="${f2(r0 * 0.94)}" stroke-width="1.6"/><circle r="${f2(r0 * 0.78)}" stroke-width="0.8" opacity="0.8"/>`;
  g += `<circle r="${f2(r0 * 0.55)}" fill="url(#cw-door)" stroke="none"/>`;
  g += `<rect x="${f2(-r0 * 0.22)}" y="${f2(-r0 * 0.42)}" width="${f2(r0 * 0.44)}" height="${f2(r0 * 0.84)}" stroke-width="1.3"/>`;
  return g + `<circle r="${f2(R * 1.04)}" stroke-width="1.1" opacity="0.9"/></g>`;
}

const S = 97.5; // one tile of the lattice: four across a 390-wide phone
const fireTile = () => fireCircle(S / 2, S / 2, 45, 10) + [[0, 0], [S, 0], [0, S], [S, S]].map(([x, y]) => fireCircle(x, y, 15, 6)).join('');

/** Pressed in: a shadow below right, a faint lit edge above left. */
const pressed = (d, w) => `<g fill="none" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">` +
  `<path d="${d}" transform="translate(1.2 1.2)" stroke="rgba(0,0,18,0.55)"/><path d="${d}" transform="translate(-0.6 -0.6)" stroke="rgba(150,190,255,0.22)"/></g>`;
function fanTile(T) { // two rows of fans, the second shifted half a fan: a tile T wide, 1.5 T high
  let d = '';
  for (const [x, y] of [[0, 0], [-T / 2, 0.75 * T], [T / 2, 0.75 * T]]) {
    const cx = x + T / 2, by = y + T * 0.72;
    d += `M${x} ${by}H${x + T}M${x} ${y}V${by}`;
    for (const a of [-70, -50, -30, -12, 12, 30, 50, 70]) {
      const r = (Math.PI * a) / 180;
      d += `M${cx} ${f2(by - 4)}L${f2(cx + T * 0.48 * Math.sin(r))} ${f2(by - 4 - T * 0.62 * Math.cos(r))}`;
    }
    d += `M${f2(cx - T * 0.14)} ${f2(by - 4)}L${f2(cx - T * 0.14)} ${f2(by - T * 0.48)}L${cx} ${f2(by - T * 0.62)}L${f2(cx + T * 0.14)} ${f2(by - T * 0.48)}L${f2(cx + T * 0.14)} ${f2(by - 4)}`;
  }
  return d;
}
function archTile(T) { // a circle in the middle, arches meeting over it, an eye shape across it
  const r = T / 2, c = T * 0.13;
  return `M0 0V${T}M0 ${r}A${r} ${r} 0 0 1 ${r} 0A${r} ${r} 0 0 1 ${T} ${r}M0 ${r}A${r} ${f2(r * 0.55)} 0 0 0 ${T} ${r}` +
    `M${f2(r + c)} ${r}A${c} ${c} 0 1 0 ${f2(r - c)} ${r}A${c} ${c} 0 1 0 ${f2(r + c)} ${r}M${r} ${f2(r + c)}V${T}`;
}

const wallpaper = () => `<svg class="cw-wall" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <linearGradient id="cw-sky" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0" stop-color="#0f1d3d"/><stop offset="0.45" stop-color="#1a3f8a"/><stop offset="0.75" stop-color="#1f4fa3"/><stop offset="1" stop-color="#0f1d3d"/>
    </linearGradient>
    <linearGradient id="cw-g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff1c4"/><stop offset="0.4" stop-color="#e9bd5c"/><stop offset="1" stop-color="#a8772a"/>
    </linearGradient>
    <filter id="cw-glow" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="1.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <radialGradient id="cw-door"><stop offset="0" stop-color="#fff"/><stop offset="0.6" stop-color="#fff4ec"/><stop offset="1" stop-color="#ff9fae" stop-opacity="0.85"/></radialGradient>
    <pattern id="cw-p" width="${S}" height="${S}" patternUnits="userSpaceOnUse">${fireTile()}</pattern>
    <pattern id="cw-fans" width="26" height="39" patternUnits="userSpaceOnUse">${pressed(fanTile(26), 0.9)}</pattern>
    <pattern id="cw-arch" width="${S}" height="${S}" patternUnits="userSpaceOnUse">${pressed(archTile(S), 1.4)}</pattern>
    <radialGradient id="cw-vig" cx="0.5" cy="0.5" r="0.75"><stop offset="0.5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.6"/></radialGradient>
  </defs>
  <rect width="390" height="844" fill="url(#cw-sky)"/>
  <rect width="390" height="844" fill="url(#cw-fans)"/><rect width="390" height="844" fill="url(#cw-arch)"/>
  <g filter="url(#cw-glow)"><rect width="390" height="844" fill="url(#cw-p)"/></g>
  <rect width="390" height="844" fill="url(#cw-vig)"/>
</svg>`;

const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// timeline (s): curtain still, rises 0.7-3.0 while a glow drifts up the wallpaper; flash 3.3-3.9, gone by 4.9;
// the card rises in 4.3-5.2
const T_UP = [0.7, 3.0], T_FLASH = [3.3, 3.9, 4.9], T_CARD = [4.3, 5.2];

/**
 * Show the reveal over the app. { date, venue, city, verdict, encore, button } (date/venue/city as shown).
 * Resolves when the card's button is tapped.
 */
/**
 * The same wallpaper as a relief for the app's blue fields (owner, Dec 20: "more of a relief element than a
 * color element"): every line pressed into the navy as a soft shadow with a faint lit edge. A data: URL.
 */
export function reliefUrl() {
  // even all over (owner, Dec 20: "darker, with no fade within the pattern"): no per-line opacity, no colour,
  // just a shadow below each line and a faint lit edge above it
  // drawn small (owner: "a lot smaller so the overall pattern is more dense"), so lines and the shadow's offset
  // are thicker in the tile's own units to stay crisp at that size
  const t = (c) => tile(c, 'none').replace(/ opacity="[^"]*"/g, '')
    .replace(/stroke-width="([\d.]+)"/g, (m, w) => `stroke-width="${(+w * 2.4).toFixed(2)}"`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="150" viewBox="0 0 120 150">` +
    `<g transform="translate(2.8 2.8)">${t('rgba(0,0,0,0.26)')}</g>` +
    `<g transform="translate(-1.4 -1.4)">${t('rgba(255,255,255,0.045)')}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export function playCurtain({ date, venue, city, verdict = '', encore = true, button = 'Back to the music' }) {
  document.getElementById('curtain-show')?.remove();
  const box = document.createElement('div');
  box.id = 'curtain-show';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', `The night's show: ${date}, ${venue}, ${city}`);
  box.innerHTML = `${wallpaper()}<div class="cw-sweep"></div>
    <div class="cw-card">
      <p class="cw-eyebrow">The night's show</p>
      <p class="cw-date cw-gold">${esc(date)}</p>
      <p class="cw-venue cw-gold">${esc(venue)}</p>
      <p class="cw-city">${esc(city)}</p>
      <div class="cw-rule"></div>
      ${verdict ? `<p class="cw-verdict">${esc(verdict)}</p>` : ''}
      <button class="cw-done" type="button">${esc(button)}</button>
    </div>
    <div class="cw-curtain" aria-hidden="true"><div class="cw-velvet"></div><div class="cw-fringe"></div>
      <div class="cw-encore">${encore ? 'Encore' : 'Curtain up'}<small>${encore ? 'The curtain is going up' : 'Here comes the show'}</small></div></div>
    <div class="cw-valance" aria-hidden="true"></div>
    <div class="cw-flash" aria-hidden="true"></div>`;
  document.body.appendChild(box);
  const $ = (c) => box.querySelector(c);
  const curtain = $('.cw-curtain'), words = $('.cw-encore'), sweep = $('.cw-sweep'), flash = $('.cw-flash'), card = $('.cw-card');

  const frame = (t) => {
    curtain.style.transform = `translateY(${-ease(clamp((t - T_UP[0]) / (T_UP[1] - T_UP[0]))) * 104}%)`;
    words.style.opacity = 1 - clamp((t - 0.6) / 0.6);
    sweep.style.setProperty('--sy', `${120 - 90 * clamp((t - 1.2) / 2.4)}%`);
    sweep.style.opacity = clamp((t - 1.0) / 0.8) * (1 - clamp((t - 4.0) / 1.2) * 0.6);
    flash.style.opacity = t < T_FLASH[1] ? clamp((t - T_FLASH[0]) / (T_FLASH[1] - T_FLASH[0])) ** 2 : 1 - clamp((t - T_FLASH[1]) / (T_FLASH[2] - T_FLASH[1]));
    const c = clamp((t - T_CARD[0]) / (T_CARD[1] - T_CARD[0]));
    card.style.opacity = c;
    card.style.transform = `translateY(calc(-50% + ${((1 - ease(c)) * 14).toFixed(1)}px))`;
    card.style.pointerEvents = c > 0.5 ? 'auto' : 'none';
  };
  let raf = 0;
  const END = T_FLASH[2] + 0.1;
  const toCard = () => { cancelAnimationFrame(raf); frame(END + 1); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.visibilityState === 'hidden') toCard();
  else {
    const start = performance.now();
    const step = (now) => {
      const t = (now - start) / 1000;
      frame(t);
      if (t < END + 1) raf = requestAnimationFrame(step);
    };
    frame(0);
    raf = requestAnimationFrame(step);
    // a tap during the animation, or the app leaving the screen: straight to the card
    box.addEventListener('pointerdown', (e) => { if (!e.target.closest('.cw-done')) toCard(); });
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && toCard(), { once: true });
  }
  return new Promise((done) => {
    $('.cw-done').addEventListener('click', () => {
      cancelAnimationFrame(raf);
      box.classList.add('cw-out');
      setTimeout(() => box.remove(), 350);
      done();
    });
  });
}
