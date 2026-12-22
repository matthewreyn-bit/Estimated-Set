// Inline SVG icons (stroke icons use currentColor).
const s = (body, extra = '') =>
  `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;
const f = (body) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">${body}</svg>`;

const ICONS = {
  gear: s('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
  shuffle: s('<path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="m4 4 5 5"/>'),
  refresh: s('<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 21v-5h-5"/>'),
  train: s('<path d="M9 2.5h6"/><path d="M10 2.5v3.5M14 2.5v3.5"/><rect x="5" y="6" width="14" height="11" rx="6"/><circle cx="12" cy="10.5" r="2"/><path d="M5 17l-2 4h18l-2-4"/><path d="M9 17v4M12 17v4M15 17v4"/>'), // a steam engine seen from the front, the Playing tab (owner, Dec 21; the side view was "too cute")
  coin: s('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="6.2" stroke-width="1.2"/><path d="M12 8.6l1 2.2 2.3.2-1.8 1.5.6 2.3-2.1-1.3-2.1 1.3.6-2.3-1.8-1.5 2.3-.2z" stroke-width="1.1"/>'), // the Miracle Set tab (owner, Dec 21)
  stage: s('<path d="M3.5 19V7.5h1.8v-2h3V4h7.4v1.5h3v2h1.8V19"/><path d="M6.5 19V9.5h11V19" stroke-width="1.3"/><path d="M1 19h22"/>'), // an Art Deco proscenium on a straight stage line (Tonight tab, owner, Dec 21)
  tour: s('<path d="M7.6 10.5a4.4 4.4 0 0 1 8.8 0"/><path d="M12 1.8v2.2"/><path d="m5.9 4.4 1.5 1.5"/><path d="m18.1 4.4-1.5 1.5"/><path d="M2.6 10.5h2.2"/><path d="M19.2 10.5h2.2"/><path d="M2 22 10.8 12.3"/><path d="M22 22 13.2 12.3"/><path d="M12 22v-3"/><path d="M12 16.4v-1.7"/><path d="M12 13.3v-.7"/>'), // a road to the sun going down at its end (owner, Dec 21)
  play: f('<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/>'),
  pause: f('<rect x="6" y="4.5" width="4" height="15" rx="1.2"/><rect x="14" y="4.5" width="4" height="15" rx="1.2"/>'),
  prev: f('<rect x="5" y="5" width="2.4" height="14" rx="1"/><path d="M19 6.2v11.6a1 1 0 0 1-1.55.83L9.3 13a1.2 1.2 0 0 1 0-2l8.15-5.63A1 1 0 0 1 19 6.2z"/>'),
  next: f('<rect x="16.6" y="5" width="2.4" height="14" rx="1"/><path d="M5 6.2v11.6a1 1 0 0 0 1.55.83L14.7 13a1.2 1.2 0 0 0 0-2L6.55 5.37A1 1 0 0 0 5 6.2z"/>'),
  home: s('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9v11a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9"/>'),
  music: s('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
  list: s('<path d="M4 6h16M4 12h16M4 18h16"/>'),
  rose: s('<path d="M12 10.2A1.56 1.56 0 0 1 13.56 12.9A1.56 1.56 0 0 1 10.44 12.9A1.56 1.56 0 0 1 12 10.2Z" stroke-width="1.3"/><path d="M14.83 9.17A2.97 2.97 0 0 1 14.83 14.83A2.97 2.97 0 0 1 9.17 14.83A2.97 2.97 0 0 1 9.17 9.17A2.97 2.97 0 0 1 14.83 9.17Z" stroke-width="1.3"/><path d="M15.59 7.06A3.76 3.76 0 0 1 17.8 13.89A3.76 3.76 0 0 1 12 18.1A3.76 3.76 0 0 1 6.2 13.89A3.76 3.76 0 0 1 8.41 7.06A3.76 3.76 0 0 1 15.59 7.06Z" stroke-width="1.3"/><path d="M12 3.6A4.54 4.54 0 0 1 19.27 7.8A4.54 4.54 0 0 1 19.27 16.2A4.54 4.54 0 0 1 12 20.4A4.54 4.54 0 0 1 4.73 16.2A4.54 4.54 0 0 1 4.73 7.8A4.54 4.54 0 0 1 12 3.6Z" stroke-width="1.5"/>'),
  // the rose, saved: each ring filled lightly, so the centre reads deepest (owner, Dec 21: roses, not hearts)
  roseFill: s('<path d="M12 10.2A1.56 1.56 0 0 1 13.56 12.9A1.56 1.56 0 0 1 10.44 12.9A1.56 1.56 0 0 1 12 10.2Z" fill="currentColor" fill-opacity="0.32" stroke-width="1.3"/><path d="M14.83 9.17A2.97 2.97 0 0 1 14.83 14.83A2.97 2.97 0 0 1 9.17 14.83A2.97 2.97 0 0 1 9.17 9.17A2.97 2.97 0 0 1 14.83 9.17Z" fill="currentColor" fill-opacity="0.32" stroke-width="1.3"/><path d="M15.59 7.06A3.76 3.76 0 0 1 17.8 13.89A3.76 3.76 0 0 1 12 18.1A3.76 3.76 0 0 1 6.2 13.89A3.76 3.76 0 0 1 8.41 7.06A3.76 3.76 0 0 1 15.59 7.06Z" fill="currentColor" fill-opacity="0.32" stroke-width="1.3"/><path d="M12 3.6A4.54 4.54 0 0 1 19.27 7.8A4.54 4.54 0 0 1 19.27 16.2A4.54 4.54 0 0 1 12 20.4A4.54 4.54 0 0 1 4.73 16.2A4.54 4.54 0 0 1 4.73 7.8A4.54 4.54 0 0 1 12 3.6Z" fill="currentColor" fill-opacity="0.32" stroke-width="1.5"/>'),
  heart: s('<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>'),
  heartFill: s('<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" fill="currentColor"/>'),
  chevronDown: s('<path d="m6 9 6 6 6-6"/>', 'stroke-width="2.4"'),
  chevronLeft: s('<path d="m15 18-6-6 6-6"/>', 'stroke-width="2.4"'),
  // a star: the "rare song" clue on the Mystery card (owner's pick A, Dec 22)
  star: s('<path d="M12 3.5l2.4 5.6 6 .5-4.6 4 1.4 5.9L12 16.4l-5.2 3.1 1.4-5.9-4.6-4 6-.5z"/>'),
  eye: s('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeOff: s('<path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.3 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="m2 2 20 20"/>'),
  spinner: s('<circle cx="12" cy="12" r="9" opacity="0.3"/><path d="M21 12a9 9 0 0 0-9-9"/>', 'stroke-width="2.6" class="spin"'),
  search: s('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/>'),
  x: s('<path d="M18 6 6 18M6 6l12 12"/>'),
};

export const icon = (name) => ICONS[name] || '';
