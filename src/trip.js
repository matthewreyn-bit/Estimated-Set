// Psychedelic mode (owner's design, Dec 20; mockup 7): a secret triple tap on the song title on Now playing.
// Mirrored Art Nouveau stems rise from the bottom, their tips unfurling and curling again each on its own clock,
// soft rounded arches flow out of the door, the flame layer adds one outline per beat up to 11 and takes one away
// per beat back down, and everything pulses to the music (Web Audio analyser when there is one, else 120 bpm while
// playing). "✕ Come down" always turns it off. Never remembered: reopening the app gives the normal look.
const W = 400, H = 860, CX = 200, DOOR = 640, U = 320, NF = 11;
const P = (x, y) => `${x.toFixed(1)},${y.toFixed(1)}`;
const bez = (p0, p1, p2, p3, t) => { const u = 1 - t; return [u*u*u*p0[0] + 3*u*u*t*p1[0] + 3*u*t*t*p2[0] + t*t*t*p3[0], u*u*u*p0[1] + 3*u*u*t*p1[1] + 3*u*t*t*p2[1] + t*t*t*p3[1]]; };
/** A stem's outline: a tapered ribbon along a curve, ending in a whiplash curl. c: 0 unfurled .. 1 curled. */
function stemPts(p0, p1, p2, p3, w0, dir, curl, c, mx, dy) {
  const pts = [];
  for (let i = 0; i <= 40; i++) pts.push(bez(p0, p1, p2, p3, i / 40));
  if (dir) {
    let [x, y] = pts[pts.length - 1];
    const [px, py] = pts[pts.length - 2];
    let ang = Math.atan2(y - py, x - px), r = 9 * curl * (0.55 + 0.45 * c);
    for (let t = 0; t < 22; t++) { ang += dir * 0.44 * c; r *= 0.93; x += Math.cos(ang) * r; y += Math.sin(ang) * r; pts.push([x, y]); }
  }
  const L = [], R = [];
  const X = (x) => (mx ? W - x : x);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy2 = b[1] - a[1], m = Math.hypot(dx, dy2) || 1;
    const w = w0 * Math.pow(1 - i / pts.length, 0.7) + 0.6;
    L.push(P(X(pts[i][0] - dy2 / m * w), pts[i][1] + dx / m * w + dy)); R.push(P(X(pts[i][0] + dy2 / m * w), pts[i][1] - dx / m * w + dy));
  }
  return `${L.join(' ')} ${R.reverse().join(' ')}`;
}
const stem = (p0, p1, p2, p3, w0) => `<polygon points="${stemPts(p0, p1, p2, p3, w0, 0, 1, 0, false, 0)}"/>`;
const leaf = (x, y, len, ang, fat = 0.42) => {
  const tx = x + Math.cos(ang) * len, ty = y + Math.sin(ang) * len, px = -Math.sin(ang) * len * fat, py = Math.cos(ang) * len * fat;
  return `<path d="M${P(x, y)} C${P(x + px * 1.2 + (tx - x) * 0.2, y + py * 1.2 + (ty - y) * 0.2)} ${P(tx + px * 0.5, ty + py * 0.5)} ${P(tx, ty)} C${P(tx - px * 0.3, ty - py * 0.3)} ${P(x - px * 0.6 + (tx - x) * 0.3, y - py * 0.6 + (ty - y) * 0.3)} ${P(x, y)}Z"/>`;
};
const bud = (x, y, s) => `<path d="M${P(x, y)} C${P(x - 7 * s, y - 6 * s)} ${P(x - 6 * s, y - 18 * s)} ${P(x, y - 26 * s)} C${P(x + 6 * s, y - 18 * s)} ${P(x + 7 * s, y - 6 * s)} ${P(x, y)}Z"/>`;
// the stems that curl at their tips: each copy unfurls and curls again on its own clock
const CURLED = [
  [[197, U], [190, 230], [120, 150], [58, 70], 8, -1, 1.3],
  [[197, U], [186, 240], [152, 150], [126, 44], 6.5, -1, 1],
  [[198, U], [197, 240], [188, 150], [181, 26], 5, 1, 0.8],
  [[196, U], [150, 300], [80, 262], [24, 196], 7, 1, 1.2],
  [[200, 6], [150, -14], [50, 20], [14, 96], 7, -1, 1.1],
];

/** The whole scene, built once on first use. */
function build() {
  const half = stem([150, U], [142, 286], [114, 258], [104, 226], 2.6) + bud(104, 230, 1) +
    leaf(150, U - 4, 64, Math.PI * 1.12) + leaf(118, U - 30, 46, Math.PI * 1.28, 0.36) + leaf(60, 214, 30, Math.PI * 1.55, 0.4);
  const rows = Math.ceil(H / U) + 2;
  let units = '';
  const live = [];
  let sd = 5; const rnd = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  for (let r = 0; r < rows; r++) {
    const dy = (r - 1) * U;
    units += `<g transform="translate(0 ${dy})">${half}</g><g transform="translate(${W} ${dy}) scale(-1 1)">${half}</g>`;
    for (const mx of [false, true]) for (const d of CURLED) {
      const id = `st${live.length}`;
      live.push({ id, d, mx, dy, period: 2.6 + rnd() * 6, phase: rnd() * Math.PI * 2 });
      units += `<polygon id="${id}" points="${stemPts(...d, 1, mx, dy)}"/>`;
    }
  }
  // the rounded door and soft arches
  const arch = (k) => { const w = 14 * k, h = 30 * k; return `<path d="M${P(CX - w, DOOR)} L${P(CX - w, DOOR - h + w)} A${w} ${w} 0 0 1 ${P(CX + w, DOOR - h + w)} L${P(CX + w, DOOR)}" fill="none" stroke-width="${(1.8 + k * 0.25).toFixed(1)}"/>`; };
  const flamePoly = (k) => { const w = 30 * k, h = 70 * k;
    const pts = [[-w, 0], [-w, -h * 0.38], [-w * 0.72, -h * 0.5], [-w * 0.72, -h * 0.66], [-w * 0.4, -h * 0.78], [-w * 0.4, -h * 0.9], [0, -h],
      [w * 0.4, -h * 0.9], [w * 0.4, -h * 0.78], [w * 0.72, -h * 0.66], [w * 0.72, -h * 0.5], [w, -h * 0.38], [w, 0]];
    return `<polyline points="${pts.map(([x, y]) => P(CX + x, DOOR + y)).join(' ')}" fill="none" stroke-width="5" stroke-linejoin="round"/>`; };
  const flameDefs = Array.from({ length: NF }, (_, i) => `<g id="fl${i}">${flamePoly(0.75 * Math.pow(1.3, i))}</g>`).join('');
  let water = '';
  for (let i = 0, y = DOOR + 8; y < H + 40; i++) {
    const h = 7 + i * 2.4; let top = '', bot = [];
    for (let x = -20; x <= W + 20; x += 8) { top += `${top ? 'L' : 'M'}${x} ${(y + (2 + i) * Math.sin(x / (22 + i * 5) + i)).toFixed(1)}`; bot.unshift(`L${x} ${(y + h * 0.55 + (2 + i) * Math.sin(x / (22 + i * 5) + i + 0.6)).toFixed(1)}`); }
    water += `<path d="${top} ${bot.join(' ')} Z"/>`; y += h;
  }
  // relief: every shape drawn three times: shadow (below right), lit edge (above left), and a tinted face
  const relief = (id, extra = '') => `<use href="#${id}" x="2.2" y="2.2" fill="rgba(10,0,30,.55)" stroke="rgba(10,0,30,.55)" ${extra}/>` +
    `<use href="#${id}" x="-1.4" y="-1.4" fill="rgba(255,255,255,.42)" stroke="rgba(255,255,255,.42)" ${extra}/>` +
    `<use class="face" href="#${id}" fill="url(#tg)" stroke="url(#tg)" ${extra}/>`;
  let flames = '';
  for (let i = 0; i < NF; i++) flames += `<g class="fl" data-i="${i}">${relief('fl' + i)}</g>`;
  let rings = '';
  for (let i = 0; i < 6; i++) rings += `<g class="ring" style="animation-delay:${(-8 * i / 6).toFixed(2)}s;--s:${1.5 + i * 2.2}">${relief('arch')}</g>`;
  const html = `<div class="sky"></div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>
      <linearGradient id="tg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff7ad9" stop-opacity=".55"/><stop offset=".5" stop-color="#ffd06b" stop-opacity=".5"/><stop offset="1" stop-color="#3dd6ff" stop-opacity=".55"/></linearGradient>
      <g id="arch">${arch(1)}</g>${flameDefs}<g id="units">${units}</g><g id="water">${water}</g>
      <g id="door"><path d="M${P(CX - 13, DOOR)} L${P(CX - 13, DOOR - 18)} A13 13 0 0 1 ${P(CX + 13, DOOR - 18)} L${P(CX + 13, DOOR)}Z"/></g></defs>
    <g class="beatbox">${flames}${rings}<g class="flow">${relief('units')}</g>${relief('water')}<use href="#door" fill="#fff6d0"/>${relief('door')}</g></svg>`;
  return { html, live };
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let box = null, btn = null, live = [], stems = [], raf = 0, timer = 0, on = false, leaving = 0;
let getAnalyser = () => null, isPlaying = () => false;

function mount() {
  if (box) return;
  const scene = build();
  live = scene.live;
  box = document.createElement('div');
  box.id = 'trip';
  box.innerHTML = scene.html;
  document.body.appendChild(box);
  stems = live.map((s) => box.querySelector('#' + s.id));
  btn = document.createElement('button');
  btn.id = 'come-down';
  btn.type = 'button';
  btn.textContent = '✕ Come down';
  btn.addEventListener('click', stopTrip);
  document.body.appendChild(btn);
}

// tendrils: each unfurls and curls again on its own clock (about 30 frames a second is plenty)
let lastDraw = 0;
function tick(now) {
  raf = requestAnimationFrame(tick);
  if (now - lastDraw < 33) return;
  lastDraw = now;
  const t = now / 1000;
  for (let i = 0; i < live.length; i++) {
    const s = live[i];
    const c = 0.08 + 0.92 * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / s.period + s.phase));
    stems[i].setAttribute('points', stemPts(...s.d, c, s.mx, s.dy));
  }
}

// the beat: low-frequency energy jumping above its running average, from what reaches the speakers;
// with no analyser (or silence from it) a steady 120 bpm while music plays
let level = 0, rising = true, n = 0, avg = 0, lastBeat = 0, bins = null;
function beat(now) {
  lastBeat = now;
  if (rising) { level++; if (level >= NF) rising = false; } else { level--; if (level <= 0) rising = true; }
  box.querySelectorAll('.fl').forEach((g) => g.classList.toggle('on', +g.dataset.i < level));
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
  if (still()) {
    // Reduce Motion: a calm, still version (half the flames lit, nothing moving)
    box.querySelectorAll('.fl').forEach((g) => g.classList.toggle('on', +g.dataset.i < 6));
    return;
  }
  level = 0; rising = true; avg = 0;
  raf = requestAnimationFrame(tick);
  timer = setInterval(listen, 40);
}

export function stopTrip() {
  if (!on) return;
  on = false;
  cancelAnimationFrame(raf);
  clearInterval(timer);
  const done = () => { document.body.classList.remove('trip', 'down'); };
  if (still()) return done();
  // coming down: everything shrinks back into the door
  document.body.classList.add('down');
  leaving = setTimeout(done, 1650);
}

export const toggleTrip = () => (on ? stopTrip() : startTrip());
