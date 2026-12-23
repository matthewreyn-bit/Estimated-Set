// Psychedelic mode (owner's design, Dec 23; replaces the Dec 20 Art Nouveau stems): a secret triple tap on the song
// title on Now playing. Behind the page: the encore curtain's fan arcade drifting slowly up in blues and greens (the sky
// green at the top to blue at the bottom; each row's lines blue at the top to pale mint at the bottom, the curtain's
// pink-to-blue the other way round). Over it the Miracle Set coin without its lettering, in warm colours (dark red at the
// centre to peach at the rim), several at once in different sizes, each fading in somewhere new, sending ripples out
// from dark red to pale peach, and fading away again. Everything pulses to the music (Web Audio analyser when there is
// one, else 120 bpm while playing). "Come down" (tappable words on Playing, centred under the controls: main.js `.come-down`) or the same taps turn it off. Never
// remembered: reopening the app gives the normal look.
import { arcade, FAN_W, FAN_H } from './curtain.js';

const W = 390, H = 844, NC = 6, NR = 8, NS = 'http://www.w3.org/2000/svg';
const f2 = (v) => +v.toFixed(2);
const flame = (x, y, w, h) => 'M' + [[-w, 0], [-w, -0.34], [-0.68 * w, -0.5], [-0.68 * w, -0.64], [-0.36 * w, -0.78], [-0.36 * w, -0.88], [0, -1],
  [0.36 * w, -0.88], [0.36 * w, -0.78], [0.68 * w, -0.64], [0.68 * w, -0.5], [w, -0.34], [w, 0]]
  .map(([a, k], i) => `${f2(x + a)} ${f2(y + (i === 0 || i === 12 ? 0 : k * h))}`).join('L') + 'Z';
// the ripples, dark red near the coin to pale peach far out
const RING = ['#5a0d12', '#8e1a18', '#c2361f', '#e2602d', '#f28a4e', '#f9b07a', '#ffd2b0'];

/** The coin's art (coin.js) without MIRACLE / SET and the stars, centred on 0,0, radius 57.5. */
function coinArt() {
  let a = '';
  for (let i = 0; i < 12; i++) a += `<path transform="rotate(${i * 30} 60 60)" d="${flame(60, 47.5, 4.4, 22)}"/>`;
  a += `<path d="${flame(60, 66.5, 6.2, 16)}"/><circle cx="60" cy="60" r="11.5"/><circle cx="60" cy="60" r="38.5"/><circle cx="60" cy="60" r="57.5"/>`;
  return `<g transform="translate(-60 -60)"><circle cx="60" cy="60" r="57.5" fill="url(#tp-face)"/>
    <g fill="none" stroke-linejoin="round" stroke-linecap="round">
      <g stroke="#2a0508" stroke-width="2.4" transform="translate(.9 1.1)" opacity=".85">${a}</g>
      <g stroke="#ffe6cf" stroke-width="1.4" transform="translate(-.7 -.8)" opacity=".9">${a}</g>
      <g stroke="#ff8a4a" stroke-width="1.1">${a}</g></g></g>`;
}

function build() {
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>
      <linearGradient id="tp-sky" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#0d4a44"/><stop offset=".35" stop-color="#11606a"/><stop offset=".7" stop-color="#1a3f8a"/><stop offset="1" stop-color="#0b1838"/></linearGradient>
      <linearGradient id="tp-line" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${FAN_H / 2}" spreadMethod="reflect"><stop offset="0" stop-color="#7fa6e8"/><stop offset=".3" stop-color="#5fb8d6"/><stop offset=".65" stop-color="#66d6b4"/><stop offset="1" stop-color="#d8ffe9"/></linearGradient>
      <pattern id="tp-fan" width="${FAN_W}" height="${FAN_H}" patternUnits="userSpaceOnUse" x="15"><path d="${arcade()}" fill="none" stroke="url(#tp-line)" stroke-width="1.1" stroke-linejoin="round" stroke-linecap="round"/></pattern>
      <radialGradient id="tp-face"><stop offset="0" stop-color="#4a0a10"/><stop offset=".35" stop-color="#9e1f1c"/><stop offset=".65" stop-color="#e0552a"/><stop offset=".88" stop-color="#f7a066"/><stop offset="1" stop-color="#ffd7b8"/></radialGradient>
      <radialGradient id="tp-vig" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient>
      <g id="tp-coin">${coinArt()}</g></defs>
    <rect width="${W}" height="${H}" fill="url(#tp-sky)"/>
    <g class="tp-drift"><rect y="${-FAN_H}" width="${W}" height="${H + 2 * FAN_H}" fill="url(#tp-fan)"/></g>
    <rect width="${W}" height="${H}" fill="url(#tp-vig)"/>
    <g class="beatbox tp-coins"></g></svg>`;
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let box = null, layer = null, coins = [], raf = 0, timer = 0, on = false, leaving = 0;
let getAnalyser = () => null, isPlaying = () => false;

/** One coin: somewhere new, its own size, fading in, rippling, fading out. Placed apart from the others where it can be. */
function spawn(t0, life) {
  const g = document.createElementNS(NS, 'g');
  const r = 0.2 + Math.random() * 0.8; // sizes from small to large: radius 25 to 95
  const scale = (25 + r * 70) / 57.5;
  let x = 0, y = 0, best = -1;
  for (let k = 0; k < 8; k++) { // a few tries for the spot farthest from the coins showing
    const cx = 20 + Math.random() * (W - 40), cy = 30 + Math.random() * (H - 60);
    const d = Math.min(...coins.filter((c) => c && c.g !== g).map((c) => Math.hypot(c.x - cx, c.y - cy)), 1e9);
    if (d > best) { best = d; x = cx; y = cy; }
  }
  g.setAttribute('transform', `translate(${f2(x)} ${f2(y)}) scale(${f2(scale)})`);
  const rings = [];
  for (let i = 0; i < NR; i++) {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('fill', 'none');
    g.appendChild(c);
    rings.push(c);
  }
  const u = document.createElementNS(NS, 'use');
  u.setAttribute('href', '#tp-coin');
  g.appendChild(u);
  g.style.opacity = 0;
  layer.appendChild(g);
  return { g, rings, x, y, r: scale * 57.5, t0, life: life ?? 6 + Math.random() * 4, phase: Math.random(), speed: 0.28 + Math.random() * 0.14 };
}

function mount() {
  if (box) return;
  box = document.createElement('div');
  box.id = 'trip';
  box.innerHTML = build();
  document.body.appendChild(box);
  layer = box.querySelector('.tp-coins');
}

function drawRings(c, a) {
  c.rings.forEach((r, i) => {
    const p = (a * c.speed + c.phase + i / NR) % 1;
    r.setAttribute('r', f2(58 + p * 64));
    r.setAttribute('stroke', RING[Math.min(RING.length - 1, Math.floor(p * RING.length))]);
    r.setAttribute('stroke-width', f2(5 * (1 - p) + 1.2));
    r.setAttribute('opacity', f2((1 - p) * 0.9));
  });
}

// The gold band (Miracle Set, original night, Same song) in this mode: the warm coin's colours, slowly changing (owner's
// pick 2, Dec 23), dark where coins sit behind it and light over the fans, so it always stands apart. Five times a second:
// the share of the band with a coin's face behind it (a grid of points), switching with some slack so it doesn't flicker.
let lastBand = 0;
let hueAt = 0;
function bandTone(now) {
  if (now - lastBand < 200) return;
  lastBand = now;
  // one colour clock for the band and the menu bar (a CSS animation would restart whenever the page redraws): a full
  // turn of hue every 40 s
  if (!hueAt) hueAt = now;
  document.documentElement.style.setProperty('--trip-hue', `${(((now - hueAt) / 40000) * 360) | 0}deg`);
  const band = document.querySelector('.orig-banner');
  if (!band) return;
  const r = band.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) return;
  const k = Math.max(innerWidth / W, innerHeight / H), ox = (innerWidth - W * k) / 2, oy = (innerHeight - H * k) / 2;
  const faces = coins.filter((c) => c && +c.g.style.opacity > 0.4).map((c) => ({ x: ox + c.x * k, y: oy + c.y * k, r: c.r * k }));
  let hit = 0, all = 0;
  for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) {
    const x = r.left + (r.width * (i + 0.5)) / 12, y = r.top + (r.height * (j + 0.5)) / 4;
    all++;
    if (faces.some((f) => Math.hypot(f.x - x, f.y - y) < f.r)) hit++;
  }
  const share = hit / all, light = band.classList.contains('tb-light');
  if (light && share > 0.3) band.classList.remove('tb-light');
  else if (!light && share < 0.15) band.classList.add('tb-light');
}

// about 30 frames a second is plenty
let lastDraw = 0;
function tick(now) {
  raf = requestAnimationFrame(tick);
  if (now - lastDraw < 33) return;
  lastDraw = now;
  const t = now / 1000;
  coins.forEach((c, k) => {
    const a = t - c.t0;
    if (a > c.life) { c.g.remove(); coins[k] = spawn(t); return; }
    c.g.style.opacity = f2(Math.max(0, Math.min(1, a / 1.2, (c.life - a) / 1.2)));
    drawRings(c, a);
  });
  bandTone(now);
}

// the beat: low-frequency energy jumping above its running average, from what reaches the speakers;
// with no analyser (or silence from it) a steady 120 bpm while music plays
let n = 0, avg = 0, lastBeat = 0, bins = null;
function beat(now) {
  lastBeat = now;
  box.classList.add('beat');
  setTimeout(() => box && box.classList.remove('beat'), n++ % 4 ? 90 : 150);
}
function listen() {
  const now = performance.now();
  const an = getAnalyser();
  let heard = false;
  if (an) {
    if (!bins || bins.length !== an.frequencyBinCount) bins = new Uint8Array(an.frequencyBinCount);
    an.getByteFrequencyData(bins);
    let e = 0;
    for (let i = 1; i <= 5; i++) e += bins[i]; // ~40-230 Hz: kick and bass
    e /= 5;
    if (e > 8) heard = true;
    if (heard && e > avg * 1.3 && now - lastBeat > 280) beat(now);
    avg = avg * 0.92 + e * 0.08;
  }
  if (!heard && isPlaying() && now - lastBeat >= 500) beat(now);
}

export function setupTrip(opts) {
  getAnalyser = opts.analyser || getAnalyser;
  isPlaying = opts.playing || isPlaying;
}
export const tripOn = () => on;

export function startTrip() {
  if (on) return;
  mount();
  clearTimeout(leaving);
  on = true;
  document.body.classList.remove('down');
  document.body.classList.add('trip');
  coins.forEach((c) => c.g.remove());
  coins = [];
  const t = performance.now() / 1000;
  if (still()) {
    // Reduce Motion: a calm, still version (coins in place, ripples frozen, nothing moving)
    for (let i = 0; i < NC; i++) { const c = spawn(t, 1e9); c.g.style.opacity = 1; drawRings(c, 0); coins.push(c); }
    lastBand = 0; bandTone(1e9);
    return;
  }
  // the first coins come in a little apart, then each one's own clock takes over
  for (let i = 0; i < NC; i++) { coins.push(null); coins[i] = spawn(t + i * 0.45 - 0.5); }
  avg = 0; hueAt = 0;
  raf = requestAnimationFrame(tick);
  timer = setInterval(listen, 40);
}

/** `now`: off at once, no closing circle (Come down's light to white covers the change). */
export function stopTrip(now = false) {
  if (!on) return;
  on = false;
  cancelAnimationFrame(raf);
  clearInterval(timer);
  const done = () => { document.body.classList.remove('trip', 'down'); };
  if (still() || now) return done();
  // coming down: everything closes back to the middle
  document.body.classList.add('down');
  leaving = setTimeout(done, 1650);
}

export const toggleTrip = () => (on ? stopTrip() : startTrip());
