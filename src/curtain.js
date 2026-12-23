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

// The wallpaper behind the curtain (owner, Dec 21: "more elegant, less gold... the blue background and the sky's
// colours... a more linear version of the flame"; picked version 1 of three, after a black-and-pink Art Deco picture
// they sent): a fan arcade in fine lines on the app's blue sky. Rows of half-circle fans, each with a stepped,
// straight-line flame standing in it; below each fan a V of lines narrows to the fan in the next row, every other
// row shifted half a fan. Lines shade from pale pink through salmon and mauve, the sky's dusk colours.
const f2 = (v) => +v.toFixed(2);
const seg = (a, b, c, d) => `M${f2(a)} ${f2(b)}L${f2(c)} ${f2(d)}`;
/** The flame in straight lines: stepped sides, a point on top. Foot centre (x, y), half-width w, height h. */
const linearFlame = (x, y, w, h) => 'M' + [[-w, 0], [-w, -0.34], [-0.68 * w, -0.5], [-0.68 * w, -0.64], [-0.36 * w, -0.78], [-0.36 * w, -0.88], [0, -1],
  [0.36 * w, -0.88], [0.36 * w, -0.78], [0.68 * w, -0.64], [0.68 * w, -0.5], [w, -0.34], [w, 0]]
  .map(([a, k], i) => `${f2(x + a)} ${f2(y + (i === 0 || i === 12 ? 0 : k * h))}`).join('L') + 'Z';
export const FAN_W = 60, FAN_H = 90; // one tile: a fan row and the half-shifted row below it
export function arcade() {
  let d = '';
  // each fan is also drawn one tile over in every direction, so shapes crossing the tile's edge continue
  for (const dx of [-FAN_W, 0, FAN_W]) for (const dy of [-FAN_H, 0, FAN_H]) for (const [x0, y0] of [[0, 0], [FAN_W / 2, FAN_H / 2]]) {
    const ox = x0 + dx, oy = y0 + dy, cx = ox + FAN_W / 2, by = oy + FAN_H / 2, r = FAN_W / 2;
    d += `M${ox} ${by}A${r} ${r} 0 0 1 ${ox + FAN_W} ${by}` + seg(ox, by, ox + FAN_W, by);
    for (let i = 1; i < 12; i++) { const a = (Math.PI * i) / 12; d += seg(cx, by, cx - r * Math.cos(a), by - r * Math.sin(a)); }
    d += linearFlame(cx, by, 7, 26) + linearFlame(cx, by, 4, 16);
    d += seg(ox, by, cx, oy + FAN_H) + seg(ox + FAN_W, by, cx, oy + FAN_H) + seg(cx, by, cx, oy + FAN_H);
    for (const k of [0.17, 0.34]) d += seg(ox + FAN_W * k, by, ox + FAN_W * k, by + FAN_H * k) + seg(ox + FAN_W * (1 - k), by, ox + FAN_W * (1 - k), by + FAN_H * k);
  }
  return d;
}

// A very fine gold damask pressed into the velvet (owner, Dec 21: "very subtle... conform to the billows"). Drawn in the
// cloth's own flat coordinates (u across one fold, 0..1) and laid onto the fold's curve, x = W/2 (1 - cos(pi u)): squeezed
// where the cloth turns away into the dark valleys, widest on the lit crest. Its CSS mask fades it out in the valleys.
const FOLD_W = 56, DAMASK_H = 72; // the velvet's folds repeat every 56 px (style.css .cw-velvet)
function damaskUrl() {
  const X = (u) => f2((FOLD_W / 2) * (1 - Math.cos(Math.PI * u)));
  const path = (pts) => 'M' + pts.map(([u, v]) => `${X(u)} ${f2(v)}`).join('L');
  const curve = (fn, n = 14) => path(Array.from({ length: n + 1 }, (_, i) => fn(i / n)));
  const H = DAMASK_H;
  let d = '';
  // fine vertical pinstripes down each fold: evenly spaced on the cloth, so they crowd together into the valleys
  // and spread on the crest, which is what shows the cloth wrapping round
  for (const u of [0.07, 0.15, 0.23, 0.31, 0.69, 0.77, 0.85, 0.93]) d += path([[u, -2], [u, H + 2]]);
  // a tall, narrow diamond trellis: one diamond to each fold, its side points meeting the next fold's in the valleys
  for (const v0 of [-H, 0, H]) {
    d += curve((t) => [0.5 + 0.5 * t, v0 + (H / 2) * t]) + curve((t) => [1 - 0.5 * t, v0 + H / 2 + (H / 2) * t]);
    d += curve((t) => [0.5 - 0.5 * t, v0 + (H / 2) * t]) + curve((t) => [0.5 * t, v0 + H / 2 + (H / 2) * t]);
  }
  // a second diamond inside each one, so the trellis reads as a double line
  for (const v0 of [-H, 0, H]) {
    const c = v0 + H / 2, k = 0.68;
    d += path([[0.5, c - (H / 2) * k], [0.5 + 0.5 * k, c], [0.5, c + (H / 2) * k], [0.5 - 0.5 * k, c], [0.5, c - (H / 2) * k]]);
  }
  // in each diamond, on the crest: a tall slim flame in straight lines, a smaller one inside it, on a short base
  const fl = (cy, w, h) => path([[0.5 - w, cy], [0.5 - w, cy - h * 0.34], [0.5 - w * 0.68, cy - h * 0.5], [0.5 - w * 0.68, cy - h * 0.64], [0.5 - w * 0.36, cy - h * 0.78],
    [0.5 - w * 0.36, cy - h * 0.88], [0.5, cy - h], [0.5 + w * 0.36, cy - h * 0.88], [0.5 + w * 0.36, cy - h * 0.78], [0.5 + w * 0.68, cy - h * 0.64],
    [0.5 + w * 0.68, cy - h * 0.5], [0.5 + w, cy - h * 0.34], [0.5 + w, cy], [0.5 - w, cy]]);
  for (const v0 of [0, H]) {
    const cy = v0 + H / 2 + 15;
    d += fl(cy, 0.06, 32) + fl(cy, 0.03, 20) + path([[0.5, cy], [0.5, cy + 6]]) + path([[0.5 - 0.08, cy + 2], [0.5 + 0.08, cy + 2]]);
  }
  // a small long diamond where the trellis lines meet on the crest
  for (const v of [0, H]) d += path([[0.5, v - 5], [0.535, v], [0.5, v + 5], [0.465, v], [0.5, v - 5]]) + path([[0.5, v - 2.5], [0.517, v], [0.5, v + 2.5], [0.483, v], [0.5, v - 2.5]]);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${FOLD_W}" height="${H}" viewBox="0 0 ${FOLD_W} ${H}">` +
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" transform="translate(0 0.7)" stroke="rgba(40,0,6,0.55)" stroke-width="0.7"/>` +
    `<path d="${d}" stroke="#f0c66a" stroke-width="0.55"/></g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const wallpaper = () => `<svg class="cw-wall" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <linearGradient id="cw-sky" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0" stop-color="#0f1d3d"/><stop offset="0.45" stop-color="#1a3f8a"/><stop offset="0.75" stop-color="#1f4fa3"/><stop offset="1" stop-color="#0f1d3d"/>
    </linearGradient>
    <linearGradient id="cw-dusk" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${FAN_H / 2}" spreadMethod="reflect">
      <stop offset="0" stop-color="#fde9e9"/><stop offset="0.45" stop-color="#ffb3a8"/><stop offset="0.8" stop-color="#c58fae"/><stop offset="1" stop-color="#8aa3d0"/>
    </linearGradient>
    <pattern id="cw-p" width="${FAN_W}" height="${FAN_H}" patternUnits="userSpaceOnUse" x="15"><path d="${arcade()}" fill="none" stroke="url(#cw-dusk)" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"/></pattern>
    <radialGradient id="cw-vig" cx="0.5" cy="0.5" r="0.75"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></radialGradient>
  </defs>
  <rect width="390" height="844" fill="url(#cw-sky)"/>
  <rect width="390" height="844" fill="url(#cw-p)"/>
  <rect width="390" height="844" fill="url(#cw-vig)"/>
</svg>`;

/**
 * The encore wallpaper's fan arcade as a repeating tile in black and greys (owner, Dec 21: the "turn your phone
 * upright" cover). A data: URL for a CSS background, one FAN_W x FAN_H tile.
 */
export function fanGreyUrl() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${FAN_W}" height="${FAN_H}" viewBox="0 0 ${FAN_W} ${FAN_H}">` +
    `<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${FAN_H / 2}" spreadMethod="reflect">` +
    `<stop offset="0" stop-color="#e6e6e6"/><stop offset="0.45" stop-color="#a9a9a9"/><stop offset="0.8" stop-color="#6e6e6e"/><stop offset="1" stop-color="#8c8c8c"/></linearGradient></defs>` +
    `<path d="${arcade()}" fill="none" stroke="url(#g)" stroke-width="1" stroke-linejoin="round" stroke-linecap="round" opacity="0.55"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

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

export function playCurtain({ date, venue, city, verdict = '', tidbit = '', win = false, encore = true, button = 'Back to the music' }) {
  document.getElementById('curtain-show')?.remove();
  const box = document.createElement('div');
  box.id = 'curtain-show';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', `The night's show: ${date}, ${venue}, ${city}`);
  // a right guess (owner's pick B, Dec 21): the card turns gold, rays pressed in from its centre, and a burst of
  // gold light flares out behind it over the wallpaper
  box.innerHTML = `${wallpaper()}<div class="cw-sweep"></div>${win ? '<div class="cw-burst" aria-hidden="true"></div>' : ''}
    <div class="cw-card${win ? ' win' : ''}">
      <p class="cw-eyebrow">The night's show</p>
      <p class="cw-date cw-gold">${esc(date)}</p>
      <p class="cw-venue cw-gold">${esc(venue)}</p>
      <p class="cw-city">${esc(city)}</p>
      <div class="cw-rule"></div>
      ${verdict ? `<p class="cw-verdict">${esc(verdict)}</p>` : ''}
      ${tidbit ? `<p class="cw-why"><span class="tb">Tidbit</span>${esc(tidbit)}</p>` : ''}
      <button class="cw-done" type="button">${esc(button)}</button>
    </div>
    <div class="cw-curtain" aria-hidden="true"><div class="cw-velvet" style='--damask: ${damaskUrl()}'></div><div class="cw-fringe"></div>
      <div class="cw-encore">${encore ? 'Encore' : 'Curtain up'}<small>${encore ? 'The curtain is going up' : 'Here comes the show'}</small></div></div>
    <div class="cw-valance" aria-hidden="true"></div>
    <div class="cw-floor" aria-hidden="true"></div>
    <div class="cw-flash" aria-hidden="true"></div>`;
  document.body.appendChild(box);
  const $ = (c) => box.querySelector(c);
  const curtain = $('.cw-curtain'), words = $('.cw-encore'), sweep = $('.cw-sweep'), flash = $('.cw-flash'), card = $('.cw-card'), burst = $('.cw-burst'), floor = $('.cw-floor');

  const frame = (t) => {
    curtain.style.transform = `translateY(${-ease(clamp((t - T_UP[0]) / (T_UP[1] - T_UP[0]))) * 104}%)`;
    words.style.opacity = 1 - clamp((t - 0.6) / 0.6);
    sweep.style.setProperty('--sy', `${120 - 90 * clamp((t - 1.2) / 2.4)}%`);
    sweep.style.opacity = clamp((t - 1.0) / 0.8) * (1 - clamp((t - 4.0) / 1.2) * 0.6);
    flash.style.opacity = t < T_FLASH[1] ? clamp((t - T_FLASH[0]) / (T_FLASH[1] - T_FLASH[0])) ** 2 : 1 - clamp((t - T_FLASH[1]) / (T_FLASH[2] - T_FLASH[1]));
    const c = clamp((t - T_CARD[0]) / (T_CARD[1] - T_CARD[0]));
    card.style.opacity = c;
    floor.style.opacity = c; // the bottom band comes with the card
    card.style.transform = `translateY(calc(-50% + ${((1 - ease(c)) * 14).toFixed(1)}px))`;
    card.style.pointerEvents = c > 0.5 ? 'auto' : 'none';
    if (burst) {
      const b = clamp((t - T_CARD[0]) / (T_CARD[1] - T_CARD[0] + 0.6));
      burst.style.opacity = clamp(b * 1.6);
      burst.style.transform = `scale(${(0.35 + 0.65 * ease(b)).toFixed(3)})`;
    }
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
