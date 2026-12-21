// The On Tour icon, moving (owner's design, Dec 21): the road to the half sun from the tab icon, in the app's red, printed
// like old solid ink with a few small chunks worn out of it. The dashed centre line rolls toward you (each dash grows into
// the next one's place, so the loop never jumps) and the rays light in turn like marquee bulbs. Animation: style.css
// (.road, .road-rays, .road-dashes); none with Reduce Motion.
let n = 0;
// dashes spaced like a road going away: each 1.6 times farther from the horizon than the one before
const DASHES = Array.from({ length: 9 }, (_, k) => 0.5 * 1.6 ** k)
  .filter((o) => o < 16)
  .map((o) => `<path d="M12 ${(12.3 + o).toFixed(2)}v${(o * 0.32).toFixed(2)}"/>`).join('');

export function roadIcon(px) {
  const id = `road${++n}`;
  return `<svg class="road" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" style="stroke: var(--red)" stroke-width="1.15"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <defs>
    <clipPath id="${id}c"><path d="M2 22 10.8 12.3H13.2L22 22Z"/></clipPath>
    <filter id="${id}f" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="7" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="0.22" result="rough"/>
      <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="1" seed="11" result="speck"/>
      <feColorMatrix in="speck" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -30 21.7" result="mask"/>
      <feComposite in="rough" in2="mask" operator="in"/>
    </filter>
  </defs>
  <g filter="url(#${id}f)">
    <path d="M7.6 10.5a4.4 4.4 0 0 1 8.8 0"/>
    <g class="road-rays">
      <path style="--d:.6s" d="M12 1.8v2.2"/><path style="--d:.3s" d="m5.9 4.4 1.5 1.5"/><path style="--d:.9s" d="m18.1 4.4-1.5 1.5"/>
      <path style="--d:0s" d="M2.6 10.5h2.2"/><path style="--d:1.2s" d="M19.2 10.5h2.2"/>
    </g>
    <path d="M2 22 10.8 12.3"/><path d="M22 22 13.2 12.3"/>
    <g clip-path="url(#${id}c)"><g class="road-dashes" stroke-width="1.35" stroke-linecap="butt">${DASHES}</g></g>
  </g>
</svg>`;
}
