import { GLOW_STOPS, RISE, RISE_OPEN, RISE_LIFT, RISE_FADE, riseEase } from './rise.js';
// The opening (owner's design, Dec 19): song titles fly out of the icon's door along its shafts of
// light, at the same angles, then the door flares to white and the app fades in. About 4.5 s; a tap
// skips it; with Reduce Motion on it is a short fade. The scene comes from scripts/make_icon.py.
import scene from './opening-scene.svg?raw';

const OX = 512, OY = 680; // where the light comes from (low in the door), as in make_icon.py
const ANGLES = [-66, -54, -42, -30, -18, -6, 6, 18, 30, 42, 54, 66];
// the most played songs of 1977-78
const SONGS = ['Estimated Prophet', 'Samson And Delilah', 'Minglewood Blues', "Good Lovin'", 'Playing In The Band',
  'Around And Around', 'Not Fade Away', 'Looks Like Rain', 'Peggy-O', 'Bertha', 'Jack Straw', 'Tennessee Jed',
  'Terrapin Station', 'The Music Never Stopped', 'Brown Eyed Women', 'Deal', 'Friend Of The Devil', 'Big River',
  'Scarlet Begonias', 'Me And My Uncle', 'Passenger', 'El Paso', 'Cassidy', 'Fire On The Mountain',
  'They Love Each Other', 'Promised Land', 'Eyes Of The World', 'Sugar Magnolia', 'Wharf Rat', 'U.S. Blues'];
// Titles stream back to back along every shaft (owner: dense, speeding up toward the edges). Each one
// flies out on the same curve: distance from the door grows exponentially (so it speeds up as it goes)
// and its size grows with distance (as if coming toward you), so titles keep their spacing, never overlap.
const R0 = 30, R1 = 1150; // from the door to past the edge of the screen
const GROW = 2.6; // per second: the speed-up (owner, Dec 29: was 2.3, "smoother but slower" after the depth change)
const SIZE = 0.036; // font size per unit of distance
const EMIT = [0.75, 2.95]; // seconds: when titles leave the door
const GAP = 1.6; // space between titles, in units of font size
const FLIGHT = Math.log(R1 / R0) / GROW;

// timeline, seconds
const T_SCENE = 1.8, T_BEAMS = [0.2, 1.3], T_WHITE = [2.45, 2.45 + RISE], T_HOLD = 2.45 + RISE_OPEN, T_APP = [2.45 + RISE_LIFT, 2.45 + RISE_LIFT + RISE_FADE]; // the Miracle Set's light to white (owner, Dec 23; was a dawn from the horizon)
const TITLE_HOLD = 2.6; // seconds the title stays alone on black before the scene fades in (owner, Dec 19; + its 1.55 s fade-in, Dec 21)
const VIEW_W = 640; // the least of the scene's 1024 width that shows (the fire spans 262-800)
const HORIZON = 708; // just above the horizon line (make_icon.py: 716, the red line from 708)
const END = T_APP[1];

const clamp = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => x * x * (3 - 2 * x);
const mix = (a, b, x) => a + (b - a) * x;

/**
 * Plays the opening over the app (which loads underneath meanwhile). It starts at once (owner, Dec 19: a
 * pause on a still first frame looked like two different openings). Returns a promise that resolves once
 * the screen is fully white (or the opening is over, skipped or not shown): an update found on opening
 * reloads the page then, so it never cuts the animation off halfway.
 */
/** Resolves when the stylesheet has arrived (vite.config.js loads it without blocking the first paint). */
export function cssReady() {
  const l = document.querySelector('link[rel="stylesheet"][media="print"]');
  if (!l) return Promise.resolve();
  return new Promise((r) => { l.addEventListener('load', r, { once: true }); l.addEventListener('error', r, { once: true }); setTimeout(r, 6000); });
}

export function playOpening() {
  let atWhite;
  const white_ = new Promise((r) => { atWhite = r; });
  if (document.visibilityState === 'hidden') { document.getElementById('pre')?.remove(); atWhite(); return white_; }
  const box = document.createElement('div');
  box.id = 'opening';
  box.setAttribute('aria-hidden', 'true');
  // inline, so nothing shows before the stylesheet does: a dark screen, the scene hidden until it fades in
  box.style.cssText = 'position:fixed;inset:0;z-index:1000;background:#0F1D3D';
  // the page's first paint is the title on black (index.html #pre): keep it on top while the scene fades in under
  // it, as a still (shafts lit), then the titles start flying
  const pre = document.getElementById('pre');
  box.style.background = '#000';
  box.innerHTML = `${scene}<div class="op-white"></div>`;
  const title = pre?.querySelector('.pre-title');
  if (title) {
    // from the Home Screen it is already fixed at the screen's centre (index.html .app): leave it exactly there
    if (document.documentElement.classList.contains('app')) title.style.pointerEvents = 'none';
    else title.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;pointer-events:none';
    box.appendChild(title);
  }
  const svg = box.querySelector('svg');
  svg.style.opacity = '0';
  // Framing (owner, Dec 21): the square scene filled the screen's height, so on a tall phone in full screen only
  // the middle 46% of its width showed and the fire was cut at the sides. Show at least VIEW_W of its width; the
  // scene goes on above and below the square (make_icon.py), so the rest of a tall screen is night sky.
  let glowR = 1100; // scene units from the door to the farthest corner of what shows, for the glow
  let dawnTop = 0; // the top of the screen, in scene units: on a tall screen the dawn reaches past it, warm to the top
  const fit = () => {
    const a = innerHeight / Math.max(1, innerWidth);
    if (a * VIEW_W <= 1024) { svg.setAttribute('viewBox', '0 0 1024 1024'); dawnTop = 0; glowR = Math.hypot(Math.max(OX, 1024 - OX), Math.max(OY, 1024 - OY)) + 40; return; }
    const vh = a * VIEW_W, y0 = 1024 - vh; // all the extra height goes to the sky (the sea's reflections end at 1024)
    svg.setAttribute('viewBox', `${((1024 - VIEW_W) / 2).toFixed(1)} ${y0.toFixed(1)} ${VIEW_W} ${vh.toFixed(1)}`);
    dawnTop = Math.min(0, y0);
    const x0 = (1024 - VIEW_W) / 2;
    glowR = Math.hypot(Math.max(OX - x0, x0 + VIEW_W - OX), Math.max(OY - y0, 1024 - OY)) + 40 * VIEW_W / innerWidth;
  };
  fit();
  addEventListener('resize', fit);
  box.querySelector('#op-shafts').setAttribute('opacity', '0'); // the shafts grow out of the door (owner, Dec 23)
  document.body.appendChild(box);
  pre?.remove();
  const white = box.querySelector('.op-white');
  let raf = 0;
  let done = false;

  const finish = (fast) => {
    if (done) return;
    done = true;
    atWhite();
    // never uncover the app before its stylesheet is in (on a slow connection the opening holds at white)
    cssReady().then(() => reveal(fast));
  };
  const reveal = (fast) => {
    cancelAnimationFrame(raf);
    box.style.transition = `opacity ${fast ? 0.3 : 0}s`;
    box.style.opacity = '0';
    box.style.pointerEvents = 'none';
    setTimeout(() => { box.remove(); removeEventListener('resize', fit); }, fast ? 350 : 0);
  };
  box.addEventListener('pointerdown', (e) => { e.preventDefault(); finish(true); });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && finish(false), { once: true });

  begin();
  return white_;

  function begin() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      svg.style.opacity = '1';
      if (title) title.remove();
      setTimeout(() => finish(true), 700);
      return;
    }

    const NS = 'http://www.w3.org/2000/svg';
    const layer = box.querySelector('#op-titles');
    // shadows under the titles (owner, Dec 23: "really flat... shadows that also radiate"): a dark copy of each title
    // behind it, pushed away from the door and a little down, further the further out it flies
    const shade = document.createElementNS(NS, 'g');
    for (const at of ['clip-path', 'font-family', 'font-weight']) if (layer.getAttribute(at)) shade.setAttribute(at, layer.getAttribute(at));
    shade.setAttribute('stroke-linejoin', 'round');
    layer.parentNode.insertBefore(shade, layer);
    // the light to white: the Miracle Set's glow, growing from the door over everything (owner, Dec 23)
    const gdefs = document.createElementNS(NS, 'defs');
    gdefs.innerHTML = `<radialGradient id="op-glow">${GLOW_STOPS}</radialGradient>`;
    svg.appendChild(gdefs);
    const glow = document.createElementNS(NS, 'circle');
    glow.setAttribute('cx', OX); glow.setAttribute('cy', OY); glow.setAttribute('r', '0'); glow.setAttribute('fill', 'url(#op-glow)');
    svg.appendChild(glow);
    const shafts = box.querySelector('#op-shafts');
    // each shaft gets its own run of titles; measure them all at once (one layout), then send them off
    // back to back: the next leaves once the one before has flown its own length plus a gap clear
    const flights = [];
    // Titles are measured, so wait for their typeface (it may still be loading on a fresh open); the scene
    // and the shafts play meanwhile (titles only leave the door at 0.75 s). Never wait past 0.6 s.
    const family = getComputedStyle(layer).fontFamily;
    Promise.race([document.fonts.load(`400 20px ${family}`).catch(() => {}), new Promise((r) => setTimeout(r, 600))])
      .then(() => { if (!done) setUp(); });
    function setUp() {
      const runs = ANGLES.map((a, ray) => Array.from({ length: 18 }, (_, i) => {
        const el = document.createElementNS(NS, 'text');
        el.textContent = SONGS[(ray * 7 + i * 13) % SONGS.length].toUpperCase();
        el.setAttribute('font-size', '100');
        el.setAttribute('letter-spacing', '3');
        el.setAttribute('text-anchor', a >= 0 ? 'start' : 'end'); // both read outward from the door
        el.setAttribute('opacity', '0');
        layer.appendChild(el);
        const sh = [0].map(() => {
          const s2 = el.cloneNode(true);
          s2.setAttribute('paint-order', 'stroke');
          shade.appendChild(s2);
          return s2;
        });
        return { el, a, sh };
      }));
      ANGLES.forEach((a, ray) => {
        let t0 = EMIT[0] + ((ray * 5) % 12) * 0.03; // shafts start a little apart
        runs[ray].forEach((f, i) => {
          // a title's own length, per unit of font size: it may leave once the one ahead is that far out
          // (lengths and gaps grow with distance at the same rate, so then they never touch)
          const em = f.el.getComputedTextLength() / 100 || 0.75 * f.el.textContent.length;
          if (i > 0) t0 += Math.log(1 + SIZE * (em + GAP)) / GROW;
          if (t0 >= EMIT[1]) { f.sh.forEach((s2) => s2.remove()); return f.el.remove(); }
          f.t0 = t0;
          f.on = false;
          flights.push(f);
        });
      });
      for (const f of flights) [f.el, ...f.sh].forEach((e) => e.setAttribute('letter-spacing', '0')); // set per frame with the size
    }

    function frame(t) {
      // the scene fades in from black while the title fades out
      const sc = smooth(clamp(t / T_SCENE));
      svg.style.opacity = sc;
      if (title) title.style.opacity = 1 - sc;
      // the shafts grow out of the door as the scene comes in, not there from the start (owner, Dec 23)
      const beams = smooth(clamp((t - T_BEAMS[0]) / (T_BEAMS[1] - T_BEAMS[0])));
      const glare = smooth(clamp((t - T_WHITE[0] + 0.3) / 1.0));
      shafts.setAttribute('opacity', (0.6 * beams + 0.4 * glare).toFixed(3));
      const k = 0.05 + 0.95 * beams;
      shafts.setAttribute('transform', `translate(${OX} ${OY}) scale(${k.toFixed(3)}) translate(${-OX} ${-OY})`);
      for (const f of flights) {
        const x = (t - f.t0) / FLIGHT;
        if (x <= 0 || x >= 1) {
          if (f.on) { f.el.setAttribute('opacity', '0'); f.sh.forEach((s2) => s2.setAttribute('opacity', '0')); f.on = false; }
          continue;
        }
        f.on = true;
        const r = R0 * Math.exp(GROW * (t - f.t0));
        const rad = (f.a * Math.PI) / 180;
        const px = (OX + r * Math.sin(rad)).toFixed(1);
        const py = (OY - r * Math.cos(rad)).toFixed(1); // from the shafts' own point, down the middle of each shaft (owner, Dec 29)
        // warm and bright near the door, cool and faint toward the edges, as the names in the icon
        const warm = clamp(1 - r / 700);
        const col = `rgb(${Math.round(mix(160, 255, warm))},${Math.round(mix(180, 243, warm))},${Math.round(mix(220, 200, warm))})`;
        const op = smooth(clamp((r - 105) / 80)) * mix(1, 0.2, clamp((r - 300) / 700));
        f.el.setAttribute('x', px);
        f.el.setAttribute('y', py);
        f.el.setAttribute('font-size', (SIZE * r).toFixed(2));
        f.el.setAttribute('letter-spacing', (0.03 * SIZE * r).toFixed(2));
        f.el.setAttribute('fill', col);
        f.el.setAttribute('opacity', op.toFixed(3));
        f.el.setAttribute('transform', `rotate(${f.a >= 0 ? f.a - 90 : f.a + 90} ${px} ${py})`);
        // the shadows: outward along the shaft and down, deeper with distance (near: an outline, far: a long cast)
        const fs = SIZE * r;
        // one soft shadow floating clear of the letters (owner, Dec 23: "keep some space between letters and shadows, not as
        // raised"), thrown away from the door and down, further the further out the title flies
        f.sh.forEach((s2) => {
          // the gap widens toward the screen's edges (owner, Dec 23; Dec 29: "too close", close by the door and further out
          // toward the edges): 0.15 em by the door, 1.5 em far out
          const d = fs * mix(0.15, 1.5, smooth(clamp((r - 80) / 560))), sg = +px >= OX ? 1 : -1;
          // a parallel twin beside the title, across its shaft, on the side away from the middle (owner's pick A, Dec 23:
          // "more mirror the moving titles")
          const sx = (+px + sg * d * Math.abs(Math.cos(rad))).toFixed(1);
          const sy = (+py + d * Math.abs(Math.sin(rad))).toFixed(1);
          s2.setAttribute('x', sx);
          s2.setAttribute('y', sy);
          s2.setAttribute('font-size', fs.toFixed(2));
          s2.setAttribute('letter-spacing', (0.03 * fs).toFixed(2));
          s2.setAttribute('fill', 'rgb(4,4,18)');
          s2.setAttribute('stroke', 'rgba(4,4,18,0.3)');
          s2.setAttribute('stroke-width', (fs * 0.03).toFixed(2));
          s2.setAttribute('opacity', (op * 0.5).toFixed(3));
          s2.setAttribute('transform', `rotate(${f.a >= 0 ? f.a - 90 : f.a + 90} ${sx} ${sy})`);
        });
      }
      // the Miracle Set's light to white grows from the door (owner, Dec 23), then the app shows through
      glow.setAttribute('r', (glowR * 1.6 * riseEase(clamp((t - T_WHITE[0]) / RISE))).toFixed(1));
      if (t >= T_HOLD) atWhite();
      if (t < T_HOLD) {
        white.style.opacity = 0;
      } else {
        svg.style.visibility = 'hidden';
        white.style.opacity = 1;
        box.style.opacity = 1 - smooth(clamp((t - T_APP[0]) / (T_APP[1] - T_APP[0])));
      }
    }

    // for checking frames by hand (tests, a recording): opening.__stop(); opening.__frame(t)
    box.__frame = frame;
    box.__stop = () => cancelAnimationFrame(raf);
    const start = performance.now();
    const step = (now) => {
      const t = (now - start) / 1000;
      if (t >= TITLE_HOLD + END) return finish(false);
      frame(Math.max(0, t - TITLE_HOLD));
      raf = requestAnimationFrame(step);
    };
    frame(0);
    raf = requestAnimationFrame(step);
  }
}
