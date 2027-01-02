import { riseToWhite } from './rise.js';
import '@fontsource/josefin-sans/600.css'; // song titles; the only weight loaded, so titles show it
import '@fontsource/limelight/400.css';
import '@fontsource/poiret-one/latin-400.css'; // the reveal card's date and venue (owner's pick, Dec 21)
import '@fontsource/courier-prime/400.css';
import '@fontsource/courier-prime/700.css';
import './style.css';
import { roadIcon } from './road.js';
import { prepareEra, buildGhostShow, originalShow, versionNights, versionsShow, segueRun, cleanAudio, tapeOf, songSpots, bestNights, arrangeSets, yearNights, songVersions, playQueue, nightsUsed, makeRng, shuffleOrder, pickWeight, bestAudience, nightTier } from './engine.js';
import { icon } from './icons.js';
import { createPlayer } from './player.js';
import { leadFor } from './lead.js';
import { playOpening, cssReady } from './opening.js';
import { playCurtain, fanGreyUrl } from './curtain.js';
import { warmOpenings, setTapeLevels } from './prefetch.js';
import { psychUrl } from './psych.js';
import { setupTrip, startTrip, stopTrip, tripOn } from './trip.js';
import { coin } from './coin.js';
import { playCoinWave } from './coinwave.js';

// the wallpaper's elements as one psychedelic relief behind every screen (owner, Dec 20)
document.documentElement.style.setProperty('--relief', psychUrl());

// The opening plays when the app opens, not after its own reloads (an update, the Enhanced switch).
const SKIP_OPENING = 'estimated-setlist:skip-opening';
const TITLE_ONLY_MS = 1000; // the opening shows only the title on black for its first 2.6 s (opening.js TITLE_HOLD)
let openedAt = 0;
// The opening starts at once; meanwhile check this is the newest version. An old saved copy reloads itself
// once the opening has turned white, so the reload never cuts it off (the new page then skips it).
let opening = null;
if (sessionStorage.getItem(SKIP_OPENING)) {
  sessionStorage.removeItem(SKIP_OPENING);
  // no opening: uncover the app (index.html's cover) once its stylesheet is in, so it never shows unstyled
  cssReady().then(() => {
    const pre = document.getElementById('pre');
    if (!pre) return;
    pre.classList.add('gone');
    setTimeout(() => pre.remove(), 400);
  });
} else {
  openedAt = performance.now();
  // the full opening once a day; every other open that day the title on black, then straight into the page you were on
  // (owner, Dec 31: "playing the entire opening animation each time... feels too much"; pick 2, no white)
  const LS_OPENING_DAY = 'estimated-setlist:opening-day';
  let seen = null;
  try { seen = localStorage.getItem(LS_OPENING_DAY); } catch {}
  const today = new Date().toDateString();
  if (seen === today) opening = shortOpening();
  else {
    try { localStorage.setItem(LS_OPENING_DAY, today); } catch {}
    opening = playOpening();
  }
}
/** The quick opening: index.html's title fades in on black (1.55 s), holds a moment, then the black fades into the app. */
function shortOpening() {
  const pre = document.getElementById('pre');
  const tapped = new Promise((r) => pre?.addEventListener('pointerdown', r, { once: true }));
  return Promise.all([cssReady(), Promise.race([new Promise((r) => setTimeout(r, 2000)), tapped])]).then(() => {
    // the app goes on under the black (the .then below)
    // the title fades off the black first, then the black into the page (owner, Dec 31: the title could still be seen
    // over the page as it opened)
    if (!pre) return;
    const title = pre.querySelector('.pre-title');
    if (title) { title.style.animation = 'none'; title.style.transition = 'opacity 0.4s ease-in'; title.style.opacity = '0'; }
    setTimeout(() => {
      pre.style.transition = 'opacity 0.5s ease-in-out';
      pre.classList.add('gone');
      setTimeout(() => pre.remove(), 600);
    }, title ? 420 : 0);
  });
}
checkForUpdate({ opening });
// the launch colour is black (index.html); the app's navy once the app itself shows
// the page colour stays black too until then (index.html, html:not(.shown)): any edge of the screen the page doesn't
// cover yet while the phone settles the full-screen app shows black, not the app's blue (owner, Dec 20)
const navyTheme = () => { document.documentElement.classList.add('shown'); document.getElementById('theme')?.setAttribute('content', '#0F1D3D'); };
// the app itself (tab bar included) stays hidden until the opening is at full white (index.html, html:not(.app-on)):
// the iPhone could flash the tab bar over the black title while it settled the page (owner, Dec 21)
const appOn = () => document.documentElement.classList.add('app-on');
(opening || cssReady()).then(() => { appOn(); setTimeout(navyTheme, 600); }, () => { appOn(); navyTheme(); });
// a copy of the app kept on the phone, so it opens without waiting for the internet (public/sw.js)
if ('serviceWorker' in navigator && !import.meta.env.DEV) navigator.serviceWorker.register('./sw.js').catch(() => {});

// ------------------------------------------------------------------ config ---
const ERAS = [
  // in time order, left to right (owner, Dec 20). Grouped eras: each show stays inside its own year; the group
  // only picks which year
  // one button per year everywhere (owner, Dec 21: fewer different year pickers); 1975 had only four shows (the touring
  // break), so it goes with 1976
  { key: '1972', label: '1972', ready: true },
  { key: '1973', label: '1973', ready: true },
  { key: '1974', label: '1974', ready: true },
  { key: '1975-76', label: '1975–76', years: ['1975', '1976'], ready: true }, // on since Dec 21, with its trims
  { key: '1977', label: '1977', ready: true },
  { key: '1978', label: '1978', ready: true },
  { key: '1979', label: '1979', ready: false, hidden: true }, // off the site for now (owner, Dec 21); data and trims kept
  // off the app for now (owner, Dec 20); the data stays in public/data. Turn back on: ready: true, drop hidden
  { key: '1989-90', label: '1989–90', years: ['1989', '1990'], ready: false, hidden: true },
  { key: 'any', label: 'Any era', ready: false, hidden: true }, // off the app for now (owner, Dec 20)
];
const LS_STATE = 'ghost-setlist:state';
const LS_SAVED = 'ghost-setlist:saved';
const LS_TOURS = 'estimated-setlist:saved-tours'; // tours kept with Save this tour (owner, Dec 21)
const LS_LAST_TOUR = 'estimated-setlist:last-tour'; // the last tour played, kept a day once a whole show was played
const LAST_TOUR_KEEP = 24 * 3600 * 1000;
const LS_SONGS = 'ghost-setlist:saved-songs'; // songs hearted on Now playing (owner, Dec 21)
// new key: everyone starts with sources hidden again after the rename
const LS_SOURCES = 'estimated-setlist:show-sources';
const LS_BEST = 'estimated-setlist:best-sound';
const LS_KEEP = 'estimated-setlist:keep-segues';
const LS_TESTER = 'estimated-setlist:tester';
let renderingNow = false; // render() is redrawing: a tester note box losing focus then isn't the listener leaving it
// nights heard lately on this phone (owner, Dec 28: rest them so the same favourites don't come back show after show)
const LS_HEARD = 'estimated-setlist:heard-nights';
const HEARD_KEEP = 40; // distinct nights, about the last three shows
const heardNights = new Set((() => { try { return JSON.parse(localStorage.getItem(LS_HEARD)) || []; } catch { return []; } })());
function noteHeard(dates) {
  let changed = false;
  for (const d of dates) { if (!d) continue; heardNights.delete(d); heardNights.add(d); changed = true; }
  if (!changed) return;
  while (heardNights.size > HEARD_KEEP) heardNights.delete(heardNights.values().next().value);
  try { localStorage.setItem(LS_HEARD, JSON.stringify([...heardNights])); } catch {}
}
const LS_POS = 'estimated-setlist:position'; // the song and time last played, to pick up there
const MAX_TRIM_IN = 85; // seconds of tuning skipped at most at the start of a track (the first 90 s are analysed)
const MAX_TRIM_CUT = 60; // a longer cut is used only after a long break in the music (LONG_GAP_TRIM)
const LONG_GAP_TRIM = 20; // seconds without music after the song: clearly over, not a soft passage
const LS_WISH = 'estimated-setlist:wish';
const LS_WISHES = 'estimated-setlist:saved-wishes'; // Miracle Sets kept with the rose (owner, Dec 23)
// When the coin's animation plays (owner, Dec 21: "I don't want the animation to get overused"; then "first time opening
// per day and then when a new miracle setlist is created and play is tapped"): the first time the Miracle Set tab is
// opened each day, and on Play for a set made since its last play (`wish.fresh`: set when the set is empty, so the songs
// added after a Clear or into a new set make a new one; cleared when it plays).
const LS_COIN_DAY = 'estimated-setlist:coin-day';
const coinWaveDue = () => localStorage.getItem(LS_COIN_DAY) !== new Date().toDateString();
const coinOk = () => !document.querySelector('.coin-wave') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
const LS_ENHANCED = 'estimated-setlist:enhanced'; // unset: on everywhere (owner, Dec 20; was off on iPhone and Safari)

// ------------------------------------------------------------------- state ---
const state = {
  view: 'tonight',
  eraKey: '1977',
  era: null,
  ghost: null, // { era, template, seed, items }
  queue: [],
  cur: -1, // queue index
  fileIdx: 0,
  playing: false,
  mystery: false,
  revealed: false,
  guess: null,
  guesses: [],
  versionsSpan: 'year', // Same song: always its own year ('years' was taken out, owner Dec 21)
  wish: ((w) => (w.items.length || (w.fresh = true), w))(load(LS_WISH, { years: [], items: [] })), wishQuery: '', // Miracle Set: years [] = all; items [{ name, date|null, srcPos }]
  saved: load(LS_SAVED, []),
  savedSongs: load(LS_SONGS, []),
  lastTour: ((t) => (t && Date.now() - t.at < LAST_TOUR_KEEP ? t : null))(load(LS_LAST_TOUR, null)),
  savedAll: new Set(), // Saved sections shown in full ("Show all N")
  savedWishes: load(LS_WISHES, []), // [{ id, set: { years, items, split }, savedAt }]
  savedTours: load(LS_TOURS, []), // [{ seed, meta, items: [{ name, date, srcPos, label, order }], savedAt }]
  showSources: load(LS_SOURCES, false), // off by default, so the show plays as one night
  bestSound: load(LS_BEST, true), // soundboard nights first; audience tapes only when needed
  tester: load(LS_TESTER, false), // the owner's listening test: tap what you hear, it marks the log (Dec 27)
  keepSegues: load(LS_KEEP, true), // a segue no other night played comes whole from the original night
};
// a saved Miracle Set changed before saved sets kept themselves saved (Dec 23) catches its copy in Saved up when the app opens
{
  const core = (w) => JSON.stringify({ years: w.years, items: w.items, split: !!w.split });
  const e = state.savedWishes.find((x) => x.id === state.wish.savedId);
  if (e && core(e.set) !== core(state.wish)) { e.set = JSON.parse(core(state.wish)); localStorage.setItem(LS_WISHES, JSON.stringify(state.savedWishes)); }
}
// saved Miracle Sets have a number for their default name, "My Night 1, 2, 3…" (owner, Dec 26), kept when others go
{
  let top = Math.max(0, ...state.savedWishes.map((x) => x.n || 0));
  const fresh = state.savedWishes.filter((x) => !x.n).sort((a, b) => a.savedAt - b.savedAt);
  fresh.forEach((x) => { x.n = ++top; });
  if (fresh.length) localStorage.setItem(LS_WISHES, JSON.stringify(state.savedWishes));
}
const eras = {};
const $ = (sel) => document.querySelector(sel);

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function persist() {
  const { eraKey, ghost, revealed, guess, mix, fromPos } = state;
  localStorage.setItem(LS_STATE, JSON.stringify({ eraKey, mysteryOn: state.mystery, ghost, revealed, guess, mix, fromPos }));
}

// ----------------------------------------------------------------- helpers ---
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function fmtDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${+m}/${+d}/${y.slice(2)}`;
}
const showName = (s) => `${fmtDate(s.date)} ${shortVenue(s.venue)}`;
const shortVenue = (v) => (v.includes(',') ? v.split(',').pop().trim() : v);
const place = (s) => [s.city, s.state && s.state !== 'Unknown' ? s.state : s.country].filter(Boolean).join(', ');
const fmtTime = (t) => (Number.isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '0:00');
const template = () => state.era?.byDate[state.ghost?.template];
const hidden = () => state.mystery && !state.revealed && !state.ghost?.original;
const isOriginal = () => !!state.ghost?.original;
/** "Same song, 3 nights" (owner, Dec 21): one hearted song from three nights of its year, played like a whole night. */
const isVersions = () => !!state.ghost?.versions;
// "Same song" shows (3 nights, across the years, your picks): how many nights, which years, and their wording
const NUM = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const numWord = (n) => NUM[n] || String(n);
const vNights = (g) => new Set(g.items.map((x) => x.date)).size;
const vSpan = (g) => {
  const ys = g.items.map((x) => x.date.slice(0, 4)).sort();
  return ys[0] === ys[ys.length - 1] ? ys[0] : `${ys[0]}–${ys[ys.length - 1].slice(2)}`;
};
const vTitle = (g) => g.title || 'Same song, 3 nights';
const isWish = () => !!state.ghost?.wish;
const vSub = (g) => g.sub || `${g.song} across ${vSpan(g)}`;
// every year on the app, and all of them as one (a "Same song" show can mix years)
const readyYears = () => ERAS.filter((e) => e.ready).flatMap((e) => e.years || [e.key]);
/** The year buttons, the same on every page (1975–76 is one button for both years). */
const yearButtons = () => ERAS.filter((e) => e.ready && !e.hidden);
let mixed = null;
async function loadAll() {
  await Promise.all(readyYears().map((y) => loadEra(y)));
  if (!mixed) {
    const ys = readyYears().map((y) => eras[y]);
    mixed = { era: 'mix', shows: ys.flatMap((e) => e.shows), byDate: Object.assign({}, ...ys.map((e) => e.byDate)),
      trims: Object.assign({}, ...ys.map((e) => e.trims || {})), loved: ys.find((e) => e.loved)?.loved || null, rated: ys.find((e) => e.rated)?.rated || null,
      recent: heardNights, tourW: new Map(ys.flatMap((e) => [...(e.tourW || [])])) };
  }
  return mixed;
}
/** Back to one year's data before building a show from it (a "Same song" show may have left all years loaded). */
function plainEra() {
  if (state.era?.era === 'mix') state.era = eras[state.eraKey];
}
/** What the "Back to…" button calls the show you came from (the word "mix" isn't used in the app). */
// owner, Dec 21: always the app's own name (it said "the mystery show" while the mystery was unsolved)
const backName = () => 'your Estimated Setlist';
// a Miracle Set keeps the show you came from (a mystery included) one tap away (owner, Dec 21)
const backToShowButton = () => (state.mix ? `<button class="back-mix" data-action="back-mix">${icon('prev')}<span>Back to ${backName()}</span></button>` : '');
const backButton = () => (state.ghost?.shuffle ? backToShowButton() : isWish()
  // one way back on a gold band, to where you came from (owner, Dec 21): the Miracle Set's is Edit Miracle Set
  ? '<button class="back-mix" data-action="go" data-view="wish">Edit Miracle Set</button>'
  : isVersions()
  // comparing versions: stop any time and choose what's next (owner, Dec 21)
  ? '<button class="back-mix" data-action="done-comparing">Done comparing</button>'
  // a Miracle Set song's whole night (owner, Dec 21): back to the Miracle Set, at that song
  : isOriginal() && state.stubBack
  // a Ticket Stub's real show (owner, Dec 27): back to the stub
  ? `<button class="back-mix" data-action="stub-back-to">${icon('prev')}<span>Back to your stub</span></button>`
  : isOriginal() && state.wishBack
  ? `<button class="back-mix" data-action="wish-back">${icon('prev')}<span>Back to your Miracle Set</span></button>`
  : isOriginal() && state.mix
  ? `<button class="back-mix" data-action="back-mix">${icon('prev')}<span>Back to ${backName()}</span></button>` : '');
const curEntry = () => state.queue[state.cur];
const curItemIndex = () => (curEntry() ? curEntry().items[0] : -1);

/** Sources shown in a mystery: songs from the mystery night read '?' in the dates column; this says so. */
function srcKey() {
  return state.showSources && hidden() && state.ghost.items.some((x) => x.kind === 'own')
    ? '<span class="src-key">from the mystery night <b>?</b></span>' : '';
}

function sourceLabel(it) {
  if (!state.showSources || isOriginal()) return '';
  if (it.kind === 'none') return 'no recording';
  if (it.kind === 'own' && hidden()) return '?'; // the key above the setlist says what it means
  const d = fmtDate(it.date);
  if (it.kind === 'own') return `tonight · ${d}`; // the date last, lined up with the other rows' dates (owner, Dec 21)
  if (it.kind === 'reprise') return `reprise · ${d}`;
  return d;
}

let toastTimer;
let toastUndo = null; // the Miracle Set as it was before the last add or take-out (owner, Dec 23: no undo)
function toast(msg, ms = 3500, undo = null) {
  const el = $('#toast');
  toastUndo = undo;
  el.innerHTML = esc(msg) + (undo ? ' <button class="toast-undo" data-action="toast-undo">Undo</button>' : '');
  if (undo) ms = Math.max(ms, 6000);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), ms);
}

// -------------------------------------------------------------------- data ---
const groupOf = (k) => ERAS.find((e) => e.key === k || e.years?.includes(k));
const yearsOf = (k) => groupOf(k)?.years || [k];
/** The era as the listener chose it: "1972–74" for a 1973 show in that group (doesn't give the year away). */
const eraLabel = () => groupOf(state.eraKey)?.label || state.eraKey;
const showByDate = (d) => eras[d.slice(0, 4)]?.byDate[d];
const loadGroup = (k) => Promise.all(yearsOf(k).map(loadEra));

/** In a grouped era, a year at random, weighted by how many of its nights have a recording. */
function pickYear(k) {
  const ys = yearsOf(k);
  const w = ys.map((y) => eras[y].shows.filter((s) => s.rec).length);
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ys.length; i++) if ((r -= w[i]) < 0) return ys[i];
  return ys[ys.length - 1];
}

// how loud each tape is (scripts/tape_levels.py): loaded once, before any show plays; without it tapes are sampled
let tapeLevelsLoad = null;
async function loadEra(key) {
  tapeLevelsLoad ||= fetch(`data/levels.json${typeof __BUILD__ === 'undefined' ? '' : `?v=${__BUILD__}`}`)
    .then((r) => (r.ok ? r.json() : {})).then(setTapeLevels).catch(() => {});
  if (!eras[key]) {
    const v = typeof __BUILD__ === 'undefined' ? '' : `?v=${__BUILD__}`; // a new build fetches fresh data (see sw.js)
    const res = await fetch(`data/era-${key}.json${v}`);
    if (!res.ok) throw new Error(`Couldn't load ${key} data`);
    eras[key] = prepareEra(await res.json());
    // where the music starts and ends in each track (optional: playback works without it)
    eras[key].trims = await fetch(`data/trims-${key}.json${v}`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    applyFixes(eras[key].trims, await loadFixes(v));
    eras[key].recent = heardNights;
    eras[key].tourW = tourWeights(eras[key].shows);
  }
  // how much each night is played on the Archive, and how listeners rate it: tiers in the picks (engine.js nightTier); optional
  if (!eras[key].loved) { try { eras[key].loved = (await loadLoved()) || null; } catch { eras[key].loved = null; } }
  if (!eras[key].rated) { try { eras[key].rated = (await loadRated()) || null; } catch { eras[key].rated = null; } }
  await tapeLevelsLoad;
  return eras[key];
}

/**
 * The show starts like the tape (owner, Dec 21: "Yes add tape tuning"): when the first song is its tape's first song but
 * that tape has its tuning on a track of its own (`rec.intro`) and the song's own track has no lead-in (under 5 s before
 * the first note), the show starts on the last TUNING_TAIL s of that tuning track and runs straight into the song, as
 * the tape does. Not for Same song shows (they start on the song). The player fetches that piece from the end of the
 * file (`tail`).
 */
const TUNING_TAIL = 10;
function withTuning(e) {
  // only where the tuning runs into the song with no break (owner: seamless first; else a load pause between them)
  // every kind of show, a Miracle Set too (owner, Dec 26: its first song started with no crowd)
  if (!player.joinsFiles) return e;
  const show = state.era?.byDate[e.date];
  const intro = show?.rec?.intro;
  const last = intro?.[intro.length - 1];
  if (!last || show.trackAt?.[0] !== e.track || e.id !== show.rec.id || (e.trimIn ?? 0) >= 5 || !(last.len >= 5)) return e;
  return {
    ...e,
    files: [last.f, ...e.files],
    urls: [`https://archive.org/download/${e.id}/${encodeURIComponent(last.f)}`, ...e.urls],
    trimIn: undefined,
    introAt: Math.max(0, last.len - TUNING_TAIL),
    introLen: last.len,
  };
}

/**
 * The crowd before a song, from its own tape (owner, Dec 21: 10/9/77 Estimated Prophet came in "too fast" after Mama
 * Tried 2/26/77): tapes are often split right on the first note, so a song's own track can start on the music (`lead`
 * in the trims: under 4 s, found by find_tuning.py) while its crowd and tuning sit at the end of the track before it.
 * Where the show changes nights onto such a song, it starts on the last seconds of that track (only its measured crowd,
 * never the music before it: `gap`) and runs straight into the song, as the tape does, so the new night has about
 * LEAD_IN s of its own crowd before the first note. Only where files join with no break.
 */
const LEAD_IN = 12; // owner, Dec 28 (tester marks: 7-9 s was "not enough crowd/tuning"); was 8
const LEAD_DRY = 14; // was 11
const BORROW_AFTER = 8;

// Hand fixes for single tracks (public/data/fixes.json, owner, Jan 2): a track whose analysis is off gets its values
// replaced, or `noBorrow` (no crowd taken from its end for the song after it). Found from tester marks.
let fixesP = null;
function loadFixes(v = '') {
  fixesP ||= fetch(`data/fixes.json${v}`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return fixesP;
}
function applyFixes(trims, fixes) {
  for (const [k, f] of Object.entries(fixes || {})) {
    if (k.startsWith('_') || !k.includes('/')) continue;
    const { why, ...vals } = f;
    trims[k] = { ...(trims[k] || {}), ...vals };
  }
}
function withLeadIn(e, prev) {
  if (!player.joinsFiles || e.introAt != null || (!prev.first && (prev.run || prev.id) === (e.run || e.id))) return e;
  const rec = state.era?.byDate[e.date]?.rec;
  const t = state.era?.trims || {};
  // varied like the player's own lead-ins (owner, Dec 29), a little more after a dry ending
  const want = prev.first ? 10 : leadFor(e.urls[0]) + (prev.trimGap > 0 ? 0 : LEAD_DRY - LEAD_IN);
  const mine = t[`${e.id}/${e.files[0]}`];
  // a track that starts on the music (`lead`), or (Dec 29) one whose own head of crowd is shorter than the lead-in wanted:
  // the rest comes from the end of the track before, the crowd and tuning right before this song on its own night
  const lead = mine?.lead ?? (e.trimIn != null && e.trimIn <= want - 3 ? e.trimIn : null);
  if (lead == null || !rec || e.track == null) return e;
  let file, len, room;
  if (e.track > 0) {
    const p = rec.tracks[e.track - 1];
    const end = t[`${e.id}/${p?.f[p.f.length - 1]}`];
    // one file, and its end measured as crowd (cut over gap: the next song already starts on it)
    if (!p || (p.id || rec.id) !== e.id || p.f.length !== 1 || !(end?.gap > 0) || end.cut > end.gap || end.noBorrow) return e;
    // only the calm end of that gap, never the cheer right after that song's last note (owner, Jan 2: "another song's
    // ending, crowd noise, new song's crowd, then the beginning"): the piece starts BORROW_AFTER s past it
    [file, len, room] = [p.f[0], p.len, end.gap - BORROW_AFTER];
  } else {
    const last = e.id === rec.id && rec.intro?.[rec.intro.length - 1]; // the tape's own tuning track
    if (!last) return e;
    [file, len, room] = [last.f, last.len, last.len];
  }
  // the song before ends dry (no applause measured at its end: on some tapes it sits on a track of its own, which the app
  // doesn't have; owner, Dec 21: Loser 5/19/77 into Me And My Uncle 4/23/77): a little more of the new tape's crowd (want)
  const take = Math.min(want - lead, room);
  if (!(take >= 3) || !(len > take + 1)) return e;
  return {
    ...e,
    files: [file, ...e.files],
    urls: [`https://archive.org/download/${e.id}/${encodeURIComponent(file)}`, ...e.urls],
    trimIn: undefined,
    introAt: len - take,
    introLen: len,
    leadIn: take + lead,
  };
}

/**
 * The show's first song always starts with crowd and tuning (owner, Dec 26: a Miracle Set's first song started on the
 * music). A song that opened its own night keeps what came before it on the tape, talk and tuning included, up to
 * OPENER_PRE s (`firstPre`, player.js inFor); else FIRST_PRE (10 s) before the first note. A track that starts on the music
 * borrows the crowd from the track before it on its tape (`withLeadIn`), or the tape's tuning track (`withTuning`).
 */
const OPENER_PRE = 45;
function isNightOpener(e) {
  const sh = state.era?.byDate[e.date];
  return !!sh?.trackAt && e.track != null && e.track === sh.trackAt.find((t) => t != null);
}
function firstSong(e) {
  if (isNightOpener(e)) e = { ...e, firstPre: OPENER_PRE };
  const t = withTuning(e);
  if (t !== e) return t;
  if (e.trimIn >= 5) return e;
  const l = withLeadIn(e, { trimGap: 0, first: true });
  if (l !== e || e.trimIn >= 3 || !player.joinsFiles) return l;
  // still nothing before the first note (a segue in, or no crowd measured on the track before): the last seconds of the
  // night's own tuning track, the same tape's crowd
  const rec = state.era?.byDate[e.date]?.rec;
  const last = e.id === rec?.id && rec.intro?.[rec.intro.length - 1];
  if (!(last?.len >= 5)) return e;
  return { ...e, files: [last.f, ...e.files], urls: [`https://archive.org/download/${e.id}/${encodeURIComponent(last.f)}`, ...e.urls],
    trimIn: undefined, introAt: Math.max(0, last.len - TUNING_TAIL), introLen: last.len };
}
const firstPreFor = (date, srcPos) => {
  const sh = showByDate(date);
  return sh?.trackAt && sh.trackAt[srcPos] === sh.trackAt.find((t) => t != null) ? OPENER_PRE : 10;
};

function setGhost(ghost, { keepMystery = false, keepPlayer = false } = {}) {
  const prevHelps = state.ghost?.helps && { ...state.ghost.helps, template: state.ghost.template };
  if (!keepPlayer) stop();
  // leaving the whole-night mode any other way than the "Back to…" button lets the show you came from go
  if (!ghost.original && ghost !== state.mix?.ghost) state.mix = null;
  if (!ghost.original) state.fromPos = null;
  if (ghost.wish || ghost.versions || !ghost.original) state.wishBack = null;
  if (ghost.versions || !ghost.original) state.stubBack = null; // the Miracle Set's (and the stub's) way back ends with any other show
  // a song that had no recording when this show was built may have one now (a data fix: owner, Dec 21, 12/31/78's
  // And We Bid You Good Night stayed struck out in a show built before the fix): take it from the original night's
  // own track, when that track holds this song alone
  const tplShow = state.era?.byDate[ghost.template];
  if (tplShow?.trackAt) ghost.items.forEach((it, i) => {
    const t = tplShow.trackAt[i];
    if (it.kind === 'none' && t != null && tplShow.rec.tracks[t].pos.length === 1) Object.assign(it, { kind: 'own', date: tplShow.date, srcPos: i });
  });
  if (ghost.shuffle && ghost.title === 'Shuffle') { ghost.title = 'On Tour'; ghost.song = 'On Tour'; } // renamed (owner, Dec 21)
  if (ghost.wish) { // a set started before the rename (owner, Dec 21): its title and set label too
    if (ghost.title === 'Wish Set') ghost.title = 'Miracle Set';
    for (const it of ghost.items) if (it.setLabel === 'Your Wish Set') it.setLabel = 'Your Miracle Set';
  }
  state.ghost = ghost;
  state.resume = null;
  state.showAll = false;
  state.queue = playQueue(state.era, ghost).map((e, i) => {
    const t = state.era.trims || {};
    // Safety limits: the analysis can mistake a soft ending for leftover tape, so a cut over 60 s is used
    // only when the music then stays away for 20 s or more (the song is clearly over).
    const tin = t[`${e.id}/${e.files[0]}`]?.in;
    const end = t[`${e.id}/${e.files[e.files.length - 1]}`] || {};
    const cutOk = end.cut <= MAX_TRIM_CUT || end.gap >= LONG_GAP_TRIM;
    const out = { ...e, trimIn: tin <= MAX_TRIM_IN ? tin : undefined, trimCut: cutOk ? end.cut : undefined, trimGap: cutOk ? end.gap : undefined };
    return i === 0 ? firstSong(out) : out;
  }).map((e, i, q) => (i === 0 ? e : withLeadIn(e, q[i - 1])));
  if (!keepPlayer) {
    player.setQueue(state.queue);
    state.cur = -1;
  }
  if (!keepMystery) {
    state.revealed = false;
    state.guess = null;
  } else if (prevHelps && prevHelps.template === ghost.template) ghost.helps = prevHelps;
  state.guesses = pickGuesses();
  if (state.mystery && !ghost.original) setTimeout(() => Promise.resolve(loadSetlists()).catch(() => {}), 0); // for the reveal's Tidbit
  persist();
}

function rebuild(templateDate) {
  plainEra();
  setGhost(buildGhostShow(state.era, state.era.byDate[templateDate], (Math.random() * 2 ** 32) >>> 0, { bestSound: state.bestSound, keepSegues: state.keepSegues }));
}

function surprise() {
  if (groupOf(state.eraKey)?.years) {
    state.eraKey = pickYear(state.eraKey);
    state.era = eras[state.eraKey];
  }
  plainEra();
  const choices = state.era.shows.filter((s) => s.rec && s.date !== state.ghost?.template);
  rebuild(makeRng((Math.random() * 2 ** 32) >>> 0).pick(choices).date);
}

function pickGuesses() {
  const tpl = template();
  if (!tpl) return [];
  const rng = makeRng(state.ghost.seed ^ 0x9e3779b9);
  // decoys from every year of a grouped era, so the dates don't give the year away
  // and never a night the songs come from (owner, Dec 21): with sources shown, those dates are listed in the
  // setlist while the mystery night reads "?", so a decoy among them could be crossed off
  const used = new Set(state.ghost.items.map((it) => it.date));
  const all = yearsOf(state.eraKey).flatMap((y) => eras[y]?.shows || []).filter((s) => s !== tpl && s.rec);
  const fresh = all.filter((s) => !used.has(s.date));
  const others = fresh.length >= 3 ? fresh : all;
  const out = new Set([tpl.date]);
  while (out.size < Math.min(4, others.length + 1)) out.add(rng.pick(others).date);
  return [...out].sort();
}

async function switchEra(key) {
  const e = ERAS.find((x) => x.key === key);
  if (!e?.ready) return toast(`${e.label} is coming soon, once its recordings have been checked.`);
  await loadGroup(key);
  state.eraKey = e.years ? pickYear(key) : key;
  state.era = eras[state.eraKey];
  surprise();
  render();
}

// ------------------------------------------------------------------- audio ---
const enhancedPref = load(LS_ENHANCED, null);
const player = createPlayer({
  enhanced: enhancedPref ?? true,
  onBlocked: () => toast('Tap play to start.'),
  onTrack(entry, file) {
    // a new tour's first song is on screen while the old song plays out its last seconds (changeNow): keep it there
    if (state.coming != null && entry < state.coming && performance.now() < state.comingUntil) { state.fileIdx = file; return render(); }
    state.coming = null;
    state.tourPending = false;
    if (entry !== state.cur) { noteSong(entry); noteHeard((state.queue[entry]?.items || []).map((x) => state.ghost?.items[x]?.date)); }
    state.cur = entry;
    state.fileIdx = file;
    if (state.ghost?.shuffle) { setTimeout(() => extendShuffle(), 3000); rememberTour(); }
    maybeAutoReveal();
    savePosition();
    updateMediaSession();
    render();
  },
  onTime: () => {
    updateProgress();
    if (performance.now() - lastPosSave > 5000) savePosition();
  },
  onPlayState(p) {
    state.playing = p;
    // an update waits while music plays: the refresh would stop it (owner, Dec 21)
    document.body.classList.toggle('music-on', p);
    renderPlayButtons();
  },
  onLoading(v) {
    state.loading = v;
    renderPlayButtons();
  },
  onError(entry) {
    toast("Couldn't load this recording — skipping to the next song.");
    // only if we're still on the song that failed (not if the listener already moved on)
    setTimeout(() => state.cur === entry && next(), 1200);
  },
  onEnd: () => endOfShow(),
});

// for checking playback from the browser console: estimatedSetlist.player.seamless
window.estimatedSetlist = { player, state, firstSong: (e) => firstSong(e), clues: () => ({ pickClue, clueFacts, CLUE_KINDS }), tidbitFor: async (d) => { await loadEra(d.slice(0, 4)); await loadSetlists(); return nightTidbit(showByDate(d)); }, setLoading: (v) => { state.loading = v; renderPlayButtons(); }, playOriginal: (...a) => playOriginal(...a), wishList: () => wishList(), nightRole: (d, p, w) => nightRole(d, p, w), nextTour: (g) => nextShuffleOrder(g) }; // setLoading: for tests of the waiting message
// fetch the reveal card's typeface ahead of time, so the night never shows in a stand-in font first
setTimeout(() => document.fonts?.load("400 31px 'Poiret One'").catch(() => {}), 3000);
// the sideways cover's pattern (index.html #turn, style.css)
document.documentElement.style.setProperty('--fan-grey', fanGreyUrl());

function playEntry(i, fileIdx = 0, at = null) {
  state.resume = null;
  // a song picked by the listener (Next, Back, a tap) wins over a tour change still waiting to fade in
  clearTimeout(nowTimer);
  state.coming = null;
  state.blendUntil = 0;
  if (!state.queue[i]) return stop();
  player.play(i, fileIdx, at);
}

// ------------------------------------------------- pick up where you left off ---
let lastPosSave = -1e9;
function savePosition() {
  lastPosSave = performance.now();
  const c = player.current;
  if (!state.ghost) return;
  const { template: tpl, seed } = state.ghost;
  // the place the screens show (owner, Dec 31: after a new tour was picked, a reload came back on the old song, its setlist
  // cut short): a paused place moved to the new first song, or a new tour's first song still blending in
  const w = !state.playing && state.resume ? state.resume
    : state.coming != null && performance.now() < state.comingUntil ? { entry: state.coming, file: 0, t: 0 }
    : c ? { entry: c.entry, file: c.file, t: Math.floor(player.time().t) } : null;
  if (!w) return;
  try { localStorage.setItem(LS_POS, JSON.stringify({ tpl, seed, entry: w.entry, file: w.file, t: w.t })); } catch {}
}
function clearPosition() {
  try { localStorage.removeItem(LS_POS); } catch {}
}
/** After a reload: show the last song as current, ready to carry on from the same second. */
function restorePosition() {
  const p = load(LS_POS, null);
  const g = state.ghost;
  if (!p || p.tpl !== g.template || p.seed !== g.seed || !state.queue[p.entry]) return;
  state.resume = { entry: p.entry, file: p.file || 0, t: Math.max(0, (p.t || 0) - 2) };
  state.cur = p.entry;
  state.fileIdx = state.resume.file;
  state.view = 'playing';
  toast("Tape's cued up where you left it. Tap play.", 4000); // owner's pick 4, Dec 29
  // the lock screen and a car's Play can pick it up too, without opening Playing first (owner's friend, Dec 30)
  try { updateMediaSession(); } catch {}
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && savePosition());
  window.addEventListener('pagehide', savePosition);
}

function stop() {
  player.stop();
  state.playing = false;
  document.body.classList.remove('music-on');
}

// tap: Play tapped in the app (not the lock screen or the car's buttons), the only time a fresh audio engine may be made
function togglePlay(tap = false) {
  const r = state.resume;
  if (r) return playEntry(r.entry, r.file, r.t);
  if (state.cur < 0) return playEntry(0);
  player.toggle({ tap });
  render();
}

let lastSkip = 0;
const next = () => {
  // one press = one song, even if the phone reports the tap twice
  if (performance.now() - lastSkip < 600) return;
  lastSkip = performance.now();
  return state.cur + 1 < state.queue.length ? playEntry(state.cur + 1) : endOfShow();
};
// Back goes to the song before, wherever you are in this one (owner, Dec 28: it only went back to the start of the song,
// "a bit back", which read as broken); on the first song it starts that song over. Lock screen, Playing and On Tour alike.
const prev = () => { const at = state.resume ? state.resume.entry : state.cur; playEntry(at > 0 ? at - 1 : 0); };

function endOfShow() {
  if (state.ghost?.shuffle) return extendShuffle(0, true); // Shuffle never ends: the next running order
  stop();
  clearPosition();
  if (hidden()) reveal(true);
  // an Estimated Setlist or a Miracle Set that ends goes on the road (owner, Dec 21): On Tour starts at once, from memory
  // a Ticket Stub night too (owner, Dec 23), and a complete show (owner, Dec 29)
  const stubNight = state.ghost?.song === 'Ticket Stub';
  if (isWish() || stubNight || !isVersions()) {
    const wasWish = isWish() || stubNight;
    const ended = state.ghost;
    return startShuffle().then(() => {
      // an Estimated Setlist that has ended plays from the top if you go back to it
      if (state.mix?.ghost === ended) { state.mix.pos = null; state.mix.revealed = state.mix.revealed || state.revealed; }
      if (!state.ghost?.shuffle) return render();
      // the "On the road" card (owner's design, Dec 21): closes by itself, or Keep rolling / a tap outside
      roadFrom = stubNight ? 'Your night is over.' : wasWish ? 'Your Miracle Set is over.' : "That's the show.";
      overlay = 'road';
      render();
      clearTimeout(roadTimer);
      roadTimer = setTimeout(() => { if (overlay === 'road') { overlay = null; render(); } }, 9000);
    });
  }
  // after the last version: a card with what to do next (owner, Dec 21: "That's all three.")
  if (isVersions()) {
    overlay = 'after';
    state.afterMode = 'end';
    afterAuto();
    return render();
  }
  render();
}

// While a finger is on the progress bar it shows where it is; the song moves once, when it's let go (owner's log, Dec 27:
// every step of a drag reloaded the song, which often started it over first)
let scrubbing = false;
function updateProgress() {
  const bar = $('#progress');
  if (!bar || scrubbing) return;
  const r = state.resume ? { t: state.resume.t, d: NaN } : player.time();
  const t = r.t;
  // until the player knows the length, use the track's length from the data
  const d = Number.isFinite(r.d) ? r.d : curEntry()?.len ?? NaN;
  bar.max = Number.isFinite(d) ? d : 1;
  bar.value = t;
  bar.style.setProperty('--pct', `${Number.isFinite(d) && d ? (t / d) * 100 : 0}%`);
  $('#t-now').textContent = fmtTime(t);
  $('#t-total').textContent = fmtTime(d);
}

const busy = () => state.playing && state.loading;
// One rule for the waiting message everywhere (owner, Dec 21): only when the wait lasts past a blip, 3 s of play on with
// no sound (owner: a very quick pause made it distracting); a quicker load shows nothing (the play button's spinner only).
// Once shown it stays at least WAIT_HOLD, so it can be read, then goes. Miracle Set on Playing: the black band; elsewhere the
// red note on the paper and the mini player's line.
const WAIT_SHOW = 3000;
const WAIT_HOLD = 4000; // owner, Dec 21: 2.5 s was short for the line and the small print
let waitOn = false;
let waitTimer = null;
let waitSince = 0;
let waitOff = null;
const waiting = () => waitOn;
const playIcon = () => icon(busy() ? 'spinner' : state.playing ? 'pause' : 'play');
const playLabel = () => (busy() ? 'Loading — tap to pause' : state.playing ? 'Pause' : 'Play');

// While the Internet Archive sends a song: a line of between-tunes stage patter, so listeners know
// something is happening and that the wait is the Archive's. Written for the app in the spirit of
// the band's banter (the first is the owner's favourite); not attributed quotes.
const BANTER = [
  "We're trying to get everything exactly perfect…", // the owner's line: first each day
  "This is what they call dead air…", // the owner's, Dec 27: second each day, then in the mix with the rest
  "Hang on, folks, the Archive's still sending the tape…",
  "Bear with us, somebody down at the Archive is threading the next reel…",
  "We'll be right with you, the tape's coming down the line from the Archive…",
  "Little delay up here… the Archive's a bit slow tonight…",
  "Give the Archive a second to find the right reel…",
  "Tuning up while the Archive catches up…",
  "It's not the band, it's the tape… the Archive's sending it now…",
  "Everybody hang loose…", // the owner's, Jan 2
];
const BANTER_EVERY = 15000; // ms between lines (owner: slower)
const LS_BANTER_DAY = 'estimated-setlist:banter-day';
const LS_BANTER_DAY2 = 'estimated-setlist:banter-day-2'; // the second line of the day has been seen
let banterIdx = 0;
let banterTimer = null;
let banterSeen = null;
/** The owner's favourite opens each day (and the very first wait); after that, any of the others. */
function pickBanter() {
  const today = new Date().toDateString();
  let first = false, second = false;
  try {
    first = localStorage.getItem(LS_BANTER_DAY) !== today;
    second = !first && localStorage.getItem(LS_BANTER_DAY2) !== today;
  } catch {}
  banterIdx = first ? 0 : second ? 1 : 1 + Math.floor(Math.random() * (BANTER.length - 1));
  // only counts as seen once it has been on screen (quick loads never show it)
  clearTimeout(banterSeen);
  const key = first ? LS_BANTER_DAY : second ? LS_BANTER_DAY2 : null;
  if (key) banterSeen = setTimeout(() => { if (waiting()) try { localStorage.setItem(key, today); } catch {} }, 1500);
}
// the line as big as the song title, "Waiting on the Internet Archive" under it (owner, Dec 21)
const banterHtml = () =>
  `<b>“${esc(BANTER[banterIdx])}”</b><small>Waiting on the Internet Archive</small>`;

function renderBanter() {
  // the On Tour card keeps its own look, the words on the card (owner, Dec 21: "really like... the error message that popped up on the card")
  document.querySelectorAll('.wait-band, .wait-note').forEach((n) => {
    n.hidden = !waiting();
    if (waiting()) n.innerHTML = banterHtml();
  });
  const sub = $('#mini-sub');
  if (sub) sub.textContent = waiting() ? 'Waiting on the Internet Archive…' : miniSub();
}

function renderPlayButtons() {
  document.querySelectorAll('[data-action="toggle"]').forEach((b) => {
    b.innerHTML = playIcon();
    b.setAttribute('aria-label', playLabel());
  });
  if (busy()) { clearTimeout(waitOff); waitOff = null; }
  if (busy() && !waitOn && !waitTimer) {
    waitTimer = setTimeout(() => {
      waitTimer = null;
      if (!busy()) return;
      waitOn = true;
      waitSince = Date.now();
      pickBanter();
      banterTimer = setInterval(() => {
        banterIdx = 1 + (banterIdx % (BANTER.length - 1));
        renderBanter();
      }, BANTER_EVERY);
      renderBanter();
    }, WAIT_SHOW);
  } else if (!busy()) {
    clearTimeout(waitTimer);
    waitTimer = null;
    const left = waitOn && state.playing ? WAIT_HOLD - (Date.now() - waitSince) : 0;
    if (left > 0) {
      if (!waitOff) waitOff = setTimeout(() => { waitOff = null; if (!busy() && waitOn) { waitOn = false; clearInterval(banterTimer); banterTimer = null; renderBanter(); } }, left);
    } else {
      waitOn = false;
      clearInterval(banterTimer);
      banterTimer = null;
    }
  }
  renderBanter();
}

function updateMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const e = curEntry();
  if (!e) return;
  const it = state.ghost.items[e.items[0]];
  const src = state.era.byDate[e.date];
  const tpl = template();
  navigator.mediaSession.metadata = new MediaMetadata({
    title: e.items.map((i) => state.ghost.items[i].name).join(' > '),
    artist: !state.showSources ? 'Grateful Dead' : it.kind === 'own' && hidden() ? 'Grateful Dead · mystery night' : `Grateful Dead · ${fmtDate(src.date)} ${src.city}`,
    album: hidden() ? `Estimated Setlist · mystery ${eraLabel()} show` : `Estimated Setlist · ${fmtDate(tpl.date)} ${shortVenue(tpl.venue)}`,
  });
  // Play only plays and Pause only pauses (owner's friend, Dec 30: in the car, Play could pause a show the system had stopped)
  navigator.mediaSession.setActionHandler('play', () => {
    if (state.resume || state.cur < 0 || !player.playing) return togglePlay();
    player.resume();
    render();
  });
  navigator.mediaSession.setActionHandler('pause', () => { if (player.playing) { player.toggle(); render(); } });
  navigator.mediaSession.setActionHandler('nexttrack', next);
  navigator.mediaSession.setActionHandler('previoustrack', prev);
}

// -------------------------------------------------------- the whole original night ---
/**
 * Play the night a version came from, start to finish, from its own tape. The mix you were
 * listening to is kept (with your place in it), and the "Back to…" button returns to it.
 */
async function playOriginal(date, eraKey = state.eraKey, startPos = null, tagPos = null, asked = false) {
  // opening a night partway in asks first (owner, Dec 29): pick up at that song, or from the top
  if (startPos > 0 && !asked) {
    const sh = (await loadEra(eraKey)).byDate[date];
    const song = sh?.sets.flatMap((st) => st.songs)[startPos];
    if (song) {
      state.startAsk = { date, eraKey, startPos, tagPos, song: song.name, show: [sh.venue, sh.city].filter(Boolean).join(', ') };
      overlay = 'start';
      return render();
    }
  }
  if (!isOriginal()) {
    const c = player.current || (state.resume && { entry: state.resume.entry, file: state.resume.file });
    const t = state.resume ? state.resume.t : Math.floor(player.time().t);
    state.mix = { eraKey: state.eraKey, ghost: state.ghost, revealed: state.revealed, guess: state.guess,
      pos: c ? { entry: c.entry, file: c.file, t } : null };
  }
  // the mystery night itself: hearing it gives the answer away
  if (state.mix && date === state.mix.ghost.template) { state.mix.revealed = true; revealSaved(state.mix.ghost); }
  const was = curEntry();
  const t = state.resume ? state.resume.t : player.time().t;
  const fileIdx = state.resume ? state.resume.file : state.fileIdx || 0;
  state.eraKey = eraKey;
  state.era = await loadEra(eraKey);
  const show = state.era.byDate[date];
  setGhost(originalShow(state.era, show), { keepMystery: true, keepPlayer: true });
  state.fromPos = tagPos;
  persist();
  startAtSame(was, startPos == null ? 0 : state.queue.findIndex((e) => e.items.includes(startPos)), fileIdx, t);
  go('playing');
  // owner's pick, Dec 29 (wording 2): the gold band already names the show
  if (!asked) toast("Playin' it right here. When it ends, the tour rolls on.", 6000); // the sheet said it
}

/**
 * After switching setlists: carry on at entry `target`. If it is the very song that was on (same
 * recording file), keep it going without a break, or start it at the same second; otherwise start
 * that song from its beginning.
 */
/** File f of queue entry `from` as a file of entry `to` (a borrowed lead-in shifts the song's files by one; withLeadIn). */
function fileIn(from, f, to) {
  const k = from && to ? to.urls.indexOf(from.urls[f]) : -1;
  return k >= 0 ? k : 0;
}

function startAtSame(was, target, fileIdx, t) {
  const e = state.queue[Math.max(0, target)];
  const same = was && e && was.id === e.id && was.track === e.track;
  fileIdx = same ? fileIn(was, fileIdx, e) : 0;
  if (same && state.playing && player.adopt(state.queue, target, fileIdx)) return;
  player.setQueue(state.queue);
  state.cur = -1;
  playEntry(Math.max(0, target), same ? fileIdx : 0, same ? Math.max(0, t - 1) : null);
}

async function backToMix({ play = false, at = -1 } = {}) {
  const m = state.mix;
  if (!m) return;
  const name = backName();
  state.eraKey = m.eraKey;
  state.era = await loadEra(m.eraKey);
  const was = curEntry();
  const playingNow = state.playing;
  const t = player.time().t;
  const fileIdx = state.fileIdx || 0;
  setGhost(m.ghost, { keepMystery: true, keepPlayer: true });
  state.mix = null;
  state.revealed = m.revealed;
  state.guess = m.guess;
  // still on the song you came from (the same recording): carry on in the mix without a break
  const back = m.pos && state.queue[m.pos.entry];
  if (playingNow && back && was && back.id === was.id && back.track === was.track && player.adopt(state.queue, m.pos.entry, fileIn(was, fileIdx, back))) {
    persist();
    go('playing');
    return toast(`Back to ${name}.`);
  }
  player.setQueue(state.queue);
  state.cur = -1;
  if (m.pos && state.queue[m.pos.entry]) {
    state.resume = { entry: m.pos.entry, file: m.pos.file || 0, t: Math.max(0, m.pos.t - 2) };
    state.cur = m.pos.entry;
    state.fileIdx = state.resume.file;
  }
  persist();
  go('playing');
  const qi = at >= 0 ? state.queue.findIndex((e) => e.items.includes(at)) : -1;
  if (qi >= 0) { state.resume = null; playEntry(qi); return toast(`Back to ${name}.`); }
  if (play) {
    togglePlay();
    return toast(`Back to ${name}.`);
  }
  toast(`Back to ${name}. Tap play to carry on.`);
}

/** Turn the original night you're hearing into a mix: its setlist, rebuilt from other nights. */
function rebuildThis() {
  const date = state.ghost.template;
  state.mix = null;
  rebuild(date);
  state.revealed = true; // you chose this show: no mystery
  persist();
  toast('Rebuilt from other nights. Tap play.');
  go('tonight');
}

/** Link text with a › that stays on the same line as the last word. */
function linkText(html) {
  const k = html.lastIndexOf(' ');
  return `${html.slice(0, k + 1)}<span class="nowrap">${html.slice(k + 1)}<span class="chev">&nbsp;›</span></span>`;
}

// the show's player page on Relisten's website: their iPhone app takes over every other relisten.net link and opens on its
// home screen, not the show (owner, Dec 21), but it leaves /embed/ pages to the browser
const relistenUrl = (date) => `https://relisten.net/embed/grateful-dead/${date.replace(/-/g, '/')}`;

// ----------------------------------------------------------------- mystery ---
/** Once a show's mystery is revealed (or the show was picked by name), its saved copies show their night too. */
function revealSaved(g) {
  let changed = false;
  for (const s of state.saved) if (s.mystery && s.ghost.template === g.template && s.ghost.seed === g.seed) { s.mystery = false; changed = true; }
  if (changed) localStorage.setItem(LS_SAVED, JSON.stringify(state.saved));
  revealSongs((s) => s.template === g.template && s.seed === g.seed);
}
function revealSongs(match) {
  let changed = false;
  for (const s of state.savedSongs) if (s.mystery && match(s)) { s.mystery = false; changed = true; }
  if (changed) localStorage.setItem(LS_SONGS, JSON.stringify(state.savedSongs));
}
function maybeAutoReveal() {
  const it = state.ghost.items[curItemIndex()];
  if (hidden() && it?.setLabel === 'Encore') reveal(true);
}

function reveal(auto = false) {
  state.revealed = true;
  persist();
  revealSaved(state.ghost);
  const c = curtainFor(auto);
  render();
  $('#overlay').scrollTop = 0;
  playCurtain(c);
}

/** What the curtain's card says for the show in state (the one playing, or your Estimated Setlist via onMix). */
function curtainFor(auto = false) {
  const tpl = template();
  // the encore curtain rises on the night's show (curtain.js); the music plays on underneath
  const g = state.guess;
  const guessed = g ? showByDate(g) : null;
  return {
    date: fmtDate(tpl.date),
    venue: shortVenue(tpl.venue),
    city: place(tpl),
    verdict: verdictText(g, tpl, `${fmtDate(g || tpl.date)} ${guessed ? shortVenue(guessed.venue) : ''}`.trim()),
    win: !!g && g === tpl.date,
    tidbit: nightTidbit(tpl),
    encore: auto,
    button: auto && state.playing ? 'Back to the encore' : 'Back to the music',
  };
}


// ---- the Tidbit on the reveal card (owner, Dec 22: "more about the set list ... a learning about the band rather than
// wonky archive info"): one fact from the night's setlist, best first: a song played for the first time ever (or the only
// time ever), a song back after a year or more, a rare song that year, the year's only show to open (or close) with a
// song, its place in a run of nights at one hall; else its opener and closer. From every setlist 1965-95
// (setlists.json); before that has loaded, from the year's own shows (no first-ever or long-break facts then).
// The setlist source has a few slips (it lists an Estimated Prophet on 2/22/74; its real first was 2/26/77), so a song
// whose performance that night has no other within a year of it gets no first-ever or long-break fact, and a first-ever
// fact needs the night to be the earliest listing of all (2/26/77 then names only Terrapin: a fact left out, never a
// false one). Long breaks say "over N years", true even when a slip shortens the gap.
const NOT_A_SONG = /^(drums|space|jam|tuning|.* jam)$/i;
const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
const NUMWORD = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
let songHistory = null; // name -> sorted days it was played
// Dec 26 (owner: the tidbits were too repetitive): every true fact for the night is gathered, of many kinds, and one is
// picked at random, avoiding the kinds shown on the last few reveals (`estimated-setlist:tidbit-kinds`); the pick is kept
// with the show (helps.tidbit) so the curtain card and the Mystery page say the same.
const LS_TIDBIT = 'estimated-setlist:tidbit-kinds';
function nightTidbit(tpl) {
  const g = state.ghost;
  const keep = g && g.template === tpl.date;
  if (keep && g.helps?.tidbit?.d === tpl.date && g.helps.tidbit.set === setlistsReady()) return g.helps.tidbit.text;
  const facts = tidbitFacts(tpl);
  if (!facts.length) return '';
  const recent = load(LS_TIDBIT, []);
  const fresh = facts.filter((f) => !recent.includes(f.kind));
  const pool = (fresh.length ? fresh : facts).flatMap((f) => (f.strong ? [f, f] : [f]));
  const f = pool[Math.floor(Math.random() * pool.length)];
  if (keep) {
    (g.helps ||= { crossed: [], wrong1: null, open: {} }).tidbit = { d: tpl.date, set: setlistsReady(), text: f.text };
    localStorage.setItem(LS_TIDBIT, JSON.stringify([f.kind, ...recent.filter((k) => k !== f.kind)].slice(0, 4)));
    persist();
  }
  return f.text;
}
function tidbitFacts(tpl) {
  const year = tpl.date.slice(0, 4);
  const all = setlistsReady()
    ? setlists.list.map((x) => ({ day: x.day, venue: x.venue, sets: x.sets.filter((st) => !/encore/i.test(st.label)).length, names: x.sets.flatMap((st) => st.songs.map((sg) => sg.name)), segs: x.sets.flatMap((st) => st.songs.map((sg) => sg.segue)) }))
    : yearsOf(year).flatMap((y) => eras[y]?.shows || []).map((x) => ({ day: x.date, venue: x.venue, names: x.flat.map((f) => f.name), segs: x.flat.map((f) => !!f.segue) }));
  const me = all.find((x) => x.day === tpl.date) || { day: tpl.date, venue: tpl.venue, names: tpl.flat.map((f) => f.name), segs: tpl.flat.map((f) => !!f.segue) };
  const names = [...new Set(me.names)].filter((n) => !NOT_A_SONG.test(n));
  if (!names.length) return [];
  const out = [];
  const add = (kind, text, strong = false) => out.push({ kind, text, strong });
  const yr = all.filter((x) => x.day.startsWith(year));
  const and = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0]);
  if (setlistsReady()) {
    if (!songHistory) {
      const raw = new Map();
      for (const x of all) for (const n of new Set(x.names)) { if (!raw.has(n)) raw.set(n, []); raw.get(n).push(x.day); }
      songHistory = raw;
    }
    const only = names.filter((n) => songHistory.get(n)?.length === 1 && songHistory.get(n)[0] === me.day);
    if (only.length) add('only', `The only time they ever played ${and(only)}.`, true);
    const lone = (n) => { // that night's performance has no other within a year: maybe a slip in the source
      const ds = songHistory.get(n) || [], i = ds.indexOf(me.day);
      return !((i > 0 && dayNo(me.day) - dayNo(ds[i - 1]) <= 365) || (i < ds.length - 1 && dayNo(ds[i + 1]) - dayNo(me.day) <= 365));
    };
    const firsts = names.filter((n) => songHistory.get(n)?.[0] === me.day && !lone(n));
    if (firsts.length) {
      const list = firsts.length > 4 ? [...firsts.slice(0, 3), `${NUMWORD[firsts.length - 3] || firsts.length - 3} more`] : firsts;
      add('first', `The first time they ever played ${and(list)}.`, true);
    }
    const lasts = names.filter((n) => songHistory.get(n)?.at(-1) === me.day && songHistory.get(n).length > 1 && !lone(n));
    if (lasts.length) add('last', `The last time they ever played ${and(lasts.slice(0, 3))}.`, true);
    let back = null;
    for (const n of names) {
      if (lone(n)) continue;
      const ds = songHistory.get(n) || [];
      const i = ds.indexOf(me.day);
      // the one before must be real too: a lone listing (2/22/74's Estimated Prophet) is a slip, not a performance
      const real = (j) => (j > 0 && dayNo(ds[j]) - dayNo(ds[j - 1]) <= 365) || (j < ds.length - 1 && dayNo(ds[j + 1]) - dayNo(ds[j]) <= 365 && ds[j + 1] !== me.day);
      if (i > 0 && real(i - 1)) { const gap = dayNo(me.day) - dayNo(ds[i - 1]); if (gap >= 365 && (!back || gap > back.gap)) back = { n, gap }; }
    }
    if (back) {
      const yrs = Math.floor(back.gap / 365);
      add('back', `Their first ${back.n} in over ${yrs === 1 ? 'a year' : `${NUMWORD[yrs] || yrs} years`}.`, true);
    }
    // an old friend: a song in their sets for years by then (its first listing with company within a year)
    const since = names.map((n) => {
      const ds = (songHistory.get(n) || []).filter((d, i, a) => (i > 0 && dayNo(d) - dayNo(a[i - 1]) <= 365) || (i < a.length - 1 && dayNo(a[i + 1]) - dayNo(d) <= 365));
      return [n, ds[0]];
    }).filter(([, d]) => d && +year - +d.slice(0, 4) >= 5).sort((a, b) => (a[1] < b[1] ? -1 : 1))[0];
    if (since) add('since', `They first played ${since[0]} back in ${since[1].slice(0, 4)}.`);
  }
  const count = (n) => yr.filter((x) => x.names.includes(n)).length;
  const byCount = names.filter((n) => !/Sunshine Daydream|Reprise|Jam\b|Drums|Space/i.test(n)).map((n) => [n, count(n)]).sort((a, b) => a[1] - b[1]);
  const rare = byCount[0] || ['', 99];
  if (rare[1] === 1) add('rare', `Their only ${rare[0]} of ${year}.`, true);
  else if (rare[1] <= 5) add('rare', `They played ${rare[0]} just ${NUMWORD[rare[1]]} times in ${year}.`);
  const top = byCount.at(-1) || ['', 0];
  if (top[1] >= yr.length / 2 && top[1] >= 25 && yr.length >= 30) add('staple', `${top[0]} was a ${year} staple: ${top[1]} of ${yr.length} shows.`);
  // nights at one hall
  const sorted = all.filter((x) => x.venue === me.venue).sort((a, b) => (a.day < b.day ? -1 : 1));
  const k = sorted.findIndex((x) => x.day === me.day);
  if (k >= 0) {
    let a = k, b = k;
    while (a > 0 && dayNo(sorted[a].day) - dayNo(sorted[a - 1].day) <= 2) a--;
    while (b < sorted.length - 1 && dayNo(sorted[b + 1].day) - dayNo(sorted[b].day) <= 2) b++;
    const n = b - a + 1;
    if (n >= 2 && n <= 8) add('run', `The ${k === b && n > 2 ? 'last' : ORDINAL[k - a]} night of a ${NUMWORD[n]}-night run at ${shortVenue(me.venue)}.`);
    const there = yr.filter((x) => x.venue === me.venue).length;
    if (there >= 4 && !(n >= 2 && n === there)) add('hall', `They played ${shortVenue(me.venue)} ${NUMWORD[there] || there} times in ${year}.`);
  }
  // the venue, the tour, the year (owner, Dec 27: song, venue, tour or era trivia, never what the setlist already shows)
  const sv = shortVenue(me.venue);
  if (setlistsReady() && sorted.length === 1 && all.every((x) => x === me || !x.venue.includes(sv))) add('venue', `The only time they ever played ${shortVenue(me.venue)}.`, true);
  const days = yr.map((x) => x.day).sort();
  if (yr.length >= 10 && days[0] === me.day) add('year', `Their first show of ${year}.`);
  if (yr.length >= 10 && days.at(-1) === me.day) add('year', `Their last show of ${year}.`);
  // time off the road, from the gaps between shows (exact, unlike the month-based tour names)
  const span = (d) => (d >= 56 ? `${NUMWORD[Math.round(d / 30)] || Math.round(d / 30)} months` : `${NUMWORD[Math.floor(d / 7)]} weeks`);
  const di = days.indexOf(me.day);
  if (setlistsReady() && di >= 0) {
    const allDays = [...new Set(all.map((x) => x.day))].sort();
    const j = allDays.indexOf(me.day);
    const before = j > 0 ? dayNo(me.day) - dayNo(allDays[j - 1]) : 0;
    const after = j < allDays.length - 1 ? dayNo(allDays[j + 1]) - dayNo(me.day) : 0;
    if (before >= 21) add('road', `Their first show in ${span(before)}.`);
    else if (after >= 21) add('road', `Their last show for ${span(after)}.`);
  }
  const tour = tourOf(me.day);
  if (/^(Europe|Egypt)/.test(tour)) add('tour', /^Egypt/.test(tour) ? 'One of three nights by the pyramids in Egypt.' : `From the ${tourName(tour)}.`);
  return out;
}

// ------------------------------------------------------------------ saving ---
function isSaved() {
  const g = state.ghost;
  return state.saved.some((s) => s.ghost.template === g.template && s.ghost.seed === g.seed);
}
// ------------------------------------------------------------ saved songs ---
// The heart beside the song title keeps that song: the version from the night it came from (owner, Dec 21: it had
// saved the whole show, which was confusing; the show now has its own "Save show" button on the show card).
const songKey = (e) => `${e.date}#${e.pos}`;
function songHere() {
  const entry = curEntry() || state.queue[0];
  if (!entry) return null;
  const g = state.ghost;
  const it = g.items[entry.items[0]];
  const sh = showByDate(entry.date);
  return { date: entry.date, pos: it.srcPos, name: entry.items.map((k) => g.items[k].name).join(' > '),
    venue: sh?.venue || '', place: sh ? place(sh) : '',
    mystery: it.kind === 'own' && hidden(), template: g.template, seed: g.seed };
}
function isSongSaved() {
  const h = songHere();
  return !!h && state.savedSongs.some((s) => songKey(s) === songKey(h));
}
function toggleSongSave() {
  const h = songHere();
  if (!h) return;
  if (isSongSaved()) {
    state.savedSongs = state.savedSongs.filter((s) => songKey(s) !== songKey(h));
    toast(`Removed ${h.name} from Saved.`);
  } else {
    state.savedSongs.unshift({ ...h, savedAt: Date.now() });
    const from = h.mystery ? ' · from the mystery night' : state.showSources || isOriginal() ? ` · the version from ${fmtDate(h.date)}` : '';
    toast(`Saved ${h.name}${from}`);
  }
  localStorage.setItem(LS_SONGS, JSON.stringify(state.savedSongs));
  render();
}
async function openSavedSong(i) {
  const s = state.savedSongs[i];
  // hearing the night gives it away: the song (and any other from that mystery) shows its night from now on
  if (s.mystery) revealSongs((x) => x.date === s.date);
  return playOriginal(s.date, s.date.slice(0, 4), s.pos, null);
}
function toggleSave(draw = true) {
  const g = state.ghost;
  if (g.original) return; // complete original nights aren't saved here (owner, Dec 21): Relisten keeps those
  if (isSaved()) {
    state.saved = state.saved.filter((s) => !(s.ghost.template === g.template && s.ghost.seed === g.seed));
    toast('Removed from Saved.');
  } else {
    // a mystery saved before it's revealed stays a mystery in the Saved tab until it is (owner, Dec 21)
    state.saved.unshift({ eraKey: state.eraKey, ghost: g, savedAt: Date.now(), mystery: hidden() });
    toast('Show saved. Find it in the Saved tab.');
  }
  localStorage.setItem(LS_SAVED, JSON.stringify(state.saved));
  if (draw) render();
}
async function openSaved(i) {
  const s = state.saved[i];
  state.eraKey = s.eraKey;
  state.era = await loadEra(s.eraKey);
  setGhost(s.ghost);
  if (state.mystery && !s.mystery) { state.revealed = true; persist(); } // one you saved knowing the night opens revealed
  go('tonight');
}

function setSources(on) {
  state.showSources = on;
  try { localStorage.setItem(LS_SOURCES, JSON.stringify(on)); } catch {}
  updateMediaSession();
  render();
}

const sourcesButton = (extra = '') => isOriginal() ? '' :
  `<button class="src-btn ${extra} ${state.showSources ? 'on' : ''}" data-action="toggle-sources" aria-pressed="${state.showSources}">${icon(state.showSources ? 'eyeOff' : 'eye')}<span>${state.showSources ? 'Hide sources' : 'Show sources'}</span></button>`;

// ----------------------------------------------------------------- render ---
const LS_LAST_VIEW = 'estimated-setlist:last-view';
const TAB_VIEWS = ['tonight', 'playing', 'wish', 'shuffle', 'saved'];
function go(view) {
  // leaving a search box: close the keyboard (and any zoom it brought)
  if (document.activeElement?.matches?.('input')) document.activeElement.blur();
  state.view = view === 'songs' ? 'shuffle' : view === 'shows' ? 'wish' : view; // the Songs tab became Shuffle, the Shows tab the Miracle Set (owner, Dec 21)
  // the app reopens on this page (owner, Dec 31)
  if (TAB_VIEWS.includes(state.view)) try { localStorage.setItem(LS_LAST_VIEW, JSON.stringify(state.view)); } catch {}
  render();
  window.scrollTo(0, 0);
}

function render() {
  if (!state.era || !state.ghost) return;
  const v = state.view;
  document.body.dataset.view = v;
  // a redraw while typing a tester note keeps the box, its words and the keyboard (owner, Dec 28)
  const typingNote = document.activeElement?.classList?.contains('tester-note');
  renderingNow = true;
  $('#view').innerHTML =
    v === 'tonight' ? tonightView() : v === 'playing' ? playingView() : v === 'shuffle' ? shuffleView() : v === 'wish' ? wishView() : savedView();
  renderingNow = false;
  if (typingNote) $('.tester-note:not([hidden])')?.focus();
  $('#tabs').innerHTML = tabsView();
  const mini = $('#mini');
  // the Shuffle card has its own controls: no player bar under it
  // no bar where the page already shows the song and its play button: Playing, the On Tour card, Tonight's strip
  mini.hidden = !(state.cur >= 0 && v !== 'playing' && !(v === 'shuffle' && state.ghost.shuffle)
    && !(v === 'tonight' && state.ghost.original));
  if (!mini.hidden) mini.innerHTML = miniView();
  document.body.classList.toggle('has-mini', !mini.hidden);
  renderOverlay();
  updateProgress();
  tickers();
}

/**
 * Now playing header (owner, Dec 19): one banner line that always scrolls sideways like a ticker (the text
 * twice, back to back, looping; owner: "not animated" when it fit). Other .tick lines scroll only if too long. The loop is timed from the page's
 * clock, so a re-render picks it up where it was instead of jumping back to the start.
 */
const TICK_SPEED = 28; // px per second
function tickers() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const el of document.querySelectorAll('.tick')) {
    const inner = el.querySelector('.tick-in');
    if (!inner || (!el.classList.contains('always') && inner.scrollWidth <= el.clientWidth + 1)) continue;
    const html = inner.innerHTML;
    inner.innerHTML = `<span>${html}</span><span aria-hidden="true">${html}</span>`;
    const dur = inner.firstElementChild.offsetWidth / TICK_SPEED;
    el.classList.add('scrolling');
    inner.style.animationDuration = `${dur.toFixed(2)}s`;
    inner.style.animationDelay = `-${((performance.now() / 1000) % dur).toFixed(2)}s`;
  }
}

/** With sources on: the venue and city of the night a song came from. */
function venueLine(it) {
  if (isVersions() && it.date) {
    const sh = state.era.byDate[it.date];
    return `<span class="song-venue">${fmtDate(it.date)} · ${esc(sh.venue)}, ${esc(place(sh))}</span>`;
  }
  if (!state.showSources || isOriginal() || it.kind === 'none' || (it.kind === 'own' && hidden())) return '';
  const src = state.era.byDate[it.date];
  return `<span class="song-venue">${esc(src.venue)}, ${esc(place(src))}</span>`;
}

function songRow(it, i, { compact = false } = {}) {
  const ci = curEntry()?.items || [];
  const isCur = ci.includes(i);
  const past = state.cur >= 0 && !isCur && i < ci[0];
  const cls = ['song', isCur && 'current', past && 'past', it.kind === 'none' && 'missing'].filter(Boolean).join(' ');
  const tag = compact ? 'div' : 'button';
  return `<${tag} class="${cls}" ${compact ? '' : `data-action="jump" data-i="${i}"`}>
    <span class="song-main">
      <span class="song-name">${esc(it.name)}${it.segue ? '<span class="arrow" aria-label="segues into">›</span>' : ''}</span>
      ${isOriginal() && i === state.fromPos ? '<span class="from-tag">The version you just heard</span>' : ''}
      ${venueLine(it)}
    </span>
    ${state.showSources ? `<span class="song-src${it.kind === 'own' && hidden() ? ' mystery-src' : ''}">${esc(sourceLabel(it))}</span>` : ''}
  </${tag}>`;
}

/** The songs from i on that no tape has, in the same set, as one line: "8 songs missing from the tape" and their names. */
function missingRun(i) {
  const its = state.ghost.items;
  const run = [];
  for (let k = i; k < its.length && its[k].kind === 'none' && its[k].setLabel === its[i].setLabel; k++) run.push(its[k]);
  const n = run.length;
  const what = `${n === 1 ? 'One song' : `${n} songs`} missing from the tape${isOriginal() ? '' : 's'}`;
  return `<div class="song missing-run"><span class="miss-head">${what}</span><span class="miss-names">${run.map((x) => esc(x.name)).join(', ')}</span></div>`;
}

function setlistGroups(rowFn, { skipFirstLabel = false } = {}) {
  const out = [];
  let label = null;
  // the key to the red '?' sits on the right just above the encore, under the last song's line (owner, Dec 21); with
  // no encore, at the end
  const key = srcKey() ? `<p class="sheet-hint set-key">${srcKey()}</p>` : '';
  let keyed = false;
  state.ghost.items.forEach((it, i) => {
    if (it.setLabel !== label) {
      const first = label === null;
      if (!first && it.setLabel === 'Encore' && key) { out.push(key); keyed = true; }
      label = it.setLabel;
      if (!(first && skipFirstLabel)) out.push(`<div class="set-label">${esc(label)}</div>`);
    }
    // songs no tape has, back to back in one set: one red line with their names instead of crossed-out rows (owner, Dec 21)
    if (it.kind === 'none') {
      const pv = state.ghost.items[i - 1];
      if (!(pv && pv.kind === 'none' && pv.setLabel === it.setLabel)) out.push(missingRun(i));
    } else out.push(rowFn(it, i));
    // comparing versions: each night ends with a link to its complete show (owner, Dec 21)
    const nx = state.ghost.items[i + 1];
    // the Miracle Set too (owner, Dec 21), each song's night opening at that song
    // an Estimated Setlist with sources shown too (owner, Dec 29: like the Miracle Set), each night opening at that song;
    // never a song from the mystery night while it's hidden (the link would give it away)
    const mixLink = !isOriginal() && state.showSources && it.date && it.kind !== 'none' && !(it.kind === 'own' && hidden());
    if ((isVersions() || mixLink) && it.date && (!nx || nx.date !== it.date || (isWish() && nx.wishK !== it.wishK))) {
      let first = isWish() ? state.ghost.items.find((x) => x.wishK === it.wishK && x.date === it.date) : state.ghost.items.find((x) => x.date === it.date);
      if (mixLink) { let j = i; while (j > 0 && state.ghost.items[j - 1].date === it.date) j--; first = state.ghost.items[j]; } // the run's first song
      out.push(`<button class="night-full" data-action="after-night" data-date="${it.date}" data-pos="${first.srcPos}"${isWish() || mixLink ? ` data-start="${first.srcPos}"` : ''} aria-label="Complete show ${fmtDate(it.date)}">Complete show<span class="chev">&nbsp;›</span></button>`); // the date is on the row above (owner, Dec 29: shown twice)
    }
  });
  if (key && !keyed) out.push(key);
  return out.join('');
}

function tonightView() {
  const tpl = template();
  const g = state.ghost;
  // something other than an Estimated Setlist is playing: Tonight keeps yours (owner, Dec 21)
  if (g.original && (state.cur >= 0 || state.resume)) return tonightAway();
  const n = g.items.length;
  // Lift the curtain at the bottom of the setlist, on the "+ N more" / "Show less" line, so it isn't tapped by accident
  // right away (owner, Dec 21; it sat beside the title); Set 1 and Show sources share the top row, as on Now playing
  const lift = hidden() ? `<button class="lift-btn" data-action="reveal">${icon('eye')}<span>Lift the curtain</span></button>` : '';
  const head = `<div class="sheet-head card-head"><div class="set-label">${esc(g.items[0]?.setLabel || '')}</div>${g.versions ? '' : sourcesButton()}</div>`;
  // the key to the red '?' at the bottom of the setlist (owner, Dec 21)
  const key = srcKey() ? `<p class="sheet-hint set-key">${srcKey()}</p>` : '';
  // while a show plays, the whole setlist (owner, Dec 21); before, the first three songs and "+ N more"
  const whole = state.showAll || (g.versions && n <= 3);
  const preview = head + (whole
    ? setlistGroups((it, i) => songRow(it, i), { skipFirstLabel: true })
    : g.items.slice(0, 3).map((it, i) => songRow(it, i)).join('') + key);
  const moreBtn = n <= 3 ? '<span></span>'
    : state.showAll ? '<button class="more" data-action="show-all" aria-expanded="true">Show less</button>'
    : `<button class="more" data-action="show-all" aria-expanded="false">+ ${n - 3} more ${hidden() ? 'songs' : '· see the whole setlist'}</button>`;
  const title = g.versions ? esc(g.song) : hidden() ? 'Estimated Setlist' : `${fmtDate(tpl.date)} ${esc(shortVenue(tpl.venue))}`;
  const sub = hidden()
    ? `${eraLabel()} · ${n} songs${rebuilt(g)}`
    : g.wish ? `${n} songs from ${vNights(g)} night${vNights(g) === 1 ? '' : 's'}, ${vSpan(g)}`
    : g.versions ? `${vNights(g)} nights${vSpan(g).length === 4 ? ` of ${vSpan(g)}` : `, ${vSpan(g)},`} back to back`
    : `${esc(place(tpl))} · ${n} songs${g.original ? ' · the complete show, as played' : rebuilt(g)}`;
  return `
  <header class="top">
    <div>
      <h1 class="brand">Estimated Setlist</h1>
      <p class="tagline">One real setlist, rebuilt from shows across the same year.</p>
    </div>
    <button class="round ghost-btn" data-action="settings" aria-label="About and settings">${icon('gear')}</button>
  </header>
  <!-- the years and Surprise me above the card, like the Miracle Set (owner, Dec 30) -->
  <p class="section-label">Years</p>
  <div class="chips">
    ${ERAS.filter((e) => !e.hidden).map((e) => `<button class="chip ${e.key === groupOf(state.eraKey)?.key ? 'on' : ''} ${e.ready ? '' : 'soon'}" data-action="era" data-era="${e.key}" ${e.ready ? '' : 'aria-disabled="true"'}>${e.label}${e.ready ? '' : '<small>soon</small>'}</button>`).join('')}
  </div>
  <button class="btn-outline tonight-surprise" data-action="surprise">Surprise me — pick another show</button>
  <section class="card label">
    <p class="eyebrow">${g.versions ? esc(vTitle(g)) : g.original ? 'The complete show' : hidden() ? 'Mystery mode' : "Tonight's show"}</p>
    <div class="title-row"><h2 class="show-title">${hidden() || g.original ? title
      : `<button class="night-link" data-action="whole-night" data-date="${tpl.date}" data-pos="${state.cur >= 0 ? curItemIndex() : ''}" aria-label="Hear the complete show of ${fmtDate(tpl.date)}">${linkText(title)}</button>`}</h2></div>
    <p class="show-sub">${sub}</p>
    ${state.cur >= 0 ? `<p class="loading-note wait-note" role="status" ${waiting() ? '' : 'hidden'}>${banterHtml()}</p>` : ''}
    ${state.cur >= 0 ? '' : `<div class="card-play"><button class="btn-play" data-action="play-show">${icon('play')}<span>${g.wish ? 'Play my Miracle Set' : g.versions ? (vNights(g) === 2 ? 'Play both' : `Play all ${numWord(vNights(g))}`) : g.original ? 'Play the complete show' : 'Play this show'}</span></button></div>`}
    <div class="preview">${preview}<div class="more-row">${moreBtn}${lift}</div></div>
    <div class="card-actions" ${state.cur >= 0 && g.versions && !g.wish ? 'hidden' : ''}>
      ${g.wish ? `<button class="reshuffle-btn" data-action="go" data-view="wish"><span>Edit Miracle Set</span></button>${state.mix ? `<button class="reshuffle-btn" data-action="back-mix">${icon('prev')}<span>Back to ${backName()}</span></button>` : ''}` : g.versions ? '' : g.original
        ? `<button class="reshuffle-btn" data-action="rebuild-this" aria-label="Rebuild this setlist from other nights">${icon('refresh')}<span>Rebuild</span></button>`
        : `<button class="reshuffle-btn" data-action="reshuffle" aria-label="New nights: same setlist, every song from another night">${icon('refresh')}<span>New nights</span></button>`}
      ${g.versions || g.original ? '' : `<button class="reshuffle-btn save-show ${isSaved() ? 'on' : ''}" data-action="save" aria-label="${isSaved() ? 'Remove this show from Saved' : 'Save this show'}">${icon(isSaved() ? 'roseFill' : 'rose')}<span>${isSaved() ? 'Saved' : 'Save show'}</span></button>`}
    </div>
    ${g.versions ? '' : `<p class="fine reshuffle-hint">${g.original ? 'Rebuild plays this setlist with every song from a different night.' : 'New nights keeps this setlist and picks other nights for every song.'}</p>`}
    ${g.wish ? '' : backButton()}
  </section>
  <section class="panel">
    <div>
      <p class="panel-title">Mystery mode</p>
      <p class="panel-sub">${state.mystery ? 'On: guess the show before the curtain lifts at the encore' : 'Off: the show is named from the start'}</p>
    </div>
    <label class="switch"><input type="checkbox" data-action="mystery" ${state.mystery ? 'checked' : ''} aria-label="Mystery mode"><span></span></label>
  </section>
`;
}

const rebuilt = (g) => (state.showSources && !g.original ? ` rebuilt from ${nightsUsed(g)} nights` : '');

function noteFor(entry) {
  const g = state.ghost;
  if (g.original) return null;
  const i = entry.items[0];
  const it = g.items[i];
  if (entry.items.length > 1) return ['One track', 'These songs run together on the tape'];
  if (it.kind === 'run') {
    const left = it.runLen - it.runIndex - 1;
    if (left > 0) return ['Segue kept', `Next ${left === 1 ? 'song comes' : `${left} songs come`} from the same night`];
    return ['Segue kept', `Last of ${it.runLen} songs from this night`];
  }
  if (it.kind === 'drums') return ['Drums', 'From the same night as the song before'];
  if (it.kind === 'reprise') return ['Reprise', 'Same night as the first half'];
  if (it.kind === 'own' && it.runLen > 1) return ['Segue kept', hidden() ? 'From the mystery night itself' : 'No other night played this segue, so it comes from the original night'];
  if (it.kind === 'own') return ['Own version', hidden() ? 'From the mystery night itself' : 'No other night in this era played it'];
  return null;
}

function playingView() {
  const g = state.ghost;
  if (g.shuffle) return shuffleView(true);
  const tpl = template();
  const entry = curEntry() || state.queue[0];
  const i = entry.items[0];
  const it = g.items[i];
  const src = state.era.byDate[entry.date];
  const names = entry.items.map((k) => g.items[k].name).join(' > ');
  const note = state.showSources ? noteFor(entry) : null;
  const srcLine =
    it.kind === 'own' && hidden()
      ? 'from <b>??/??/??</b> · the mystery night'
      : `from <b>${fmtDate(src.date)}</b> · ${esc(src.venue)}, ${esc(place(src))}${gemTag(src.date, it.srcPos)}`;
  return `
  <header class="np-top">
    <button class="round ghost-btn" data-action="go" data-view="tonight" aria-label="Back to Tonight">${icon('chevronDown')}</button>
    <div class="np-of">
      ${hidden() ? `<span class="tick always"><span class="tick-in">Playing an Estimated Setlist · <b>${eraLabel()} · can you name it?</b></span></span>`
        : g.wish ? `<span class="tick always"><span class="tick-in">Playing your Miracle Set · <b>${g.items.length} songs</b> · ${vNights(g)} night${vNights(g) === 1 ? '' : 's'}, ${vSpan(g)}</span></span>`
        : g.versions ? `<span class="tick always"><span class="tick-in">${esc(vTitle(g))} · <b>${esc(g.song)}</b> · ${vNights(g)} nights, ${vSpan(g)}</span></span>`
        : g.original ? `<span class="tick always"><span class="tick-in">Playing the complete show · <b>${fmtDate(tpl.date)} ${esc(shortVenue(tpl.venue))}</b></span></span>`
        : `<button class="night-link tick always" data-action="whole-night" data-date="${tpl.date}" data-pos="${i}" aria-label="Hear the complete show of ${fmtDate(tpl.date)}, at this song"><span class="tick-in">Playing the setlist of <b>${fmtDate(tpl.date)} ${esc(shortVenue(tpl.venue))}<span class="chev">&nbsp;›</span></b></span></button>`}
    </div>
    <div class="np-actions">
      <button class="round ghost-btn" data-action="settings" aria-label="About and settings">${icon('gear')}</button>
    </div>
  </header>
  ${g.versions ? `<div class="orig-banner"><p><b>${esc(vTitle(g))}</b><span>${esc(vSub(g))}</span></p>${backButton()}</div>`
    : g.original ? `<div class="orig-banner"><p><b>The complete show</b><span>${twoTapes(showByDate(g.template)) ? 'two tapes, start to finish' : 'one tape, start to finish'}</span></p>${backButton()}</div>` : ''}
  ${state.mystery && !g.original ? `<button class="pill-red" data-action="mystery-open">${hidden() ? 'Mystery mode on · make a guess' : 'Mystery solved · see the answer'}</button>` : ''}
  <p class="np-pos">${esc(it.setLabel)} · song ${i + 1} of ${g.items.length}</p>
  <div class="np-title-row"><h2 class="np-title">${esc(names)}</h2><button class="np-heart ${isSongSaved() ? 'saved' : ''}" data-action="save-song" aria-label="${isSongSaved() ? 'Remove this song from Saved' : 'Save this song'}">${icon(isSongSaved() ? 'roseFill' : 'rose')}</button></div>
  <p class="loading-note wait-note np-wait" role="status" ${waiting() ? '' : 'hidden'}>${banterHtml()}</p>
  ${g.original ? `<p class="np-src orig-src">${g.versions ? `<button class="night-link" data-action="after-night" data-date="${src.date}" data-pos="${g.items.find((x) => x.date === src.date).srcPos}" aria-label="Hear the complete show of ${fmtDate(src.date)}">${linkText(`<b>${fmtDate(src.date)}</b> · ${esc(src.venue)}, ${esc(place(src))}`)}</button>` : `<b>${fmtDate(src.date)}</b> · ${esc(src.venue)}, ${esc(place(src))}`}${src.rec ? ` <span class="rec-kind">· ${tapeKind(src, it.srcPos)}</span>` : ''}</p>` : ''}
  ${state.showSources && !g.original ? `<p class="np-src">${it.kind === 'own' && hidden() ? srcLine : `<button class="night-link" data-action="whole-night" data-date="${src.date}" data-pos="${it.srcPos}" data-tag="1" aria-label="Hear the complete show this version is from">${linkText(srcLine)}</button>`}${src.rec ? ` <span class="rec-kind">· ${tapeKind(src, it.srcPos)}</span>` : ''}</p>
  ${note ? `<p class="np-note"><span class="note-pill">${note[0]}</span>${note[1]}</p>` : '<p class="np-note"></p>'}` : '<div class="np-gap"></div>'}
  ${g.original ? `<p class="np-link">Also on <a href="${relistenUrl(src.date)}" target="_blank" rel="noopener">Relisten ↗</a> · <a href="https://archive.org/details/${encodeURIComponent(tapeOf(src, src.trackAt[it.srcPos]))}" target="_blank" rel="noopener">Internet Archive ↗</a></p>` : ''}
  <input type="range" id="progress" class="progress" min="0" max="1" step="0.1" value="0" aria-label="Seek">
  <div class="times"><span id="t-now">0:00</span><span id="t-total">${fmtTime(entry.len)}</span></div>
  <div class="controls">
    <button class="ctl" data-action="prev" aria-label="Previous song">${icon('prev')}</button>
    <button class="ctl big" data-action="toggle" aria-label="${playLabel()}">${playIcon()}</button>
    <button class="ctl" data-action="next" aria-label="Next song">${icon('next')}</button>
  </div>
  <button class="come-down" data-action="come-down">Come down</button>
  ${testerPanel()}
  <section class="sheet label">
    <div class="sheet-head"><div class="set-label">${esc(g.items[0]?.setLabel || '')}</div>${sourcesButton()}</div>
    ${setlistGroups((it2, k) => songRow(it2, k), { skipFirstLabel: true })}
    <p class="credit">Recordings stream from the Internet Archive's Live Music Archive.</p>
  </section>`;
}

// ---------------------------------------------------------- tester mode ---
// The owner's listening test (Dec 27): tap what you hear; each tap marks the playback log with the song, the second and
// the last change of song, so a report needs no journal. "Share log" sends the marks first, then the whole log.
const TESTER_MARKS = [
  ['tape', 'Great sound'], // owner, Dec 28: split from "Sounded great", so a mark says if it's the tape or the change
  ['smooth', 'Smooth change'],
  // owner, Dec 31: the least used (first song, not enough, too quiet: 1-2 taps each) swapped for where the crowd/tuning
  // runs short, and drops, which came in typed under Something else
  ['start', 'Not enough tuning at start'],
  ['end', 'Not enough tuning at end'],
  ['long', 'Too much crowd/tuning'],
  ['drop', 'Drop during song'],
  ['jump', 'Too loud / volume jump'],
  ['abrupt', 'Cut off / abrupt change'],
  ['gap', 'Gap or silence'],
  ['sound', 'Poor sound quality'], // owner, Dec 28: the mark carries the tape (date, kind, id) so a bad tape shows apart from playback
  ['other', 'Something else…'],
];
function testerPanel() {
  if (!state.tester) return '';
  return `<div class="tester"><p class="tester-head">${testerHead()}</p>
    <div class="tester-marks">${TESTER_MARKS.map(([k, t]) => `<button class="tester-mark${k === 'tape' || k === 'smooth' ? ' great' : ''}${tPick?.keys.has(k) ? ' lit' : ''}" data-action="tester-mark" data-k="${k}">${t}</button>`).join('')}</div>
    <input class="tester-note" type="text" enterkeyhint="done" placeholder="What did you hear? A few words" aria-label="What did you hear?" value="${esc(tPick?.words || '')}"${tPick?.keys.has('other') ? '' : ' hidden'}>
    <div class="tester-foot">${tPick || tLast.length ? '<button class="tester-share" data-action="tester-undo">Undo last mark</button>' : ''}<button class="tester-share" data-action="tester-share">Share log</button></div></div>`;
}
// Several at once (owner, Dec 27: "too abrupt and too loud"): taps within 3 s of each other light up together and go in the
// log as one mark, with the song and second of the first tap; a second tap on a lit one takes it back out.
const TESTER_WAIT = 5000;
let tPick = null; // { keys: Map(k -> label), song, change, timer }
// marks saved this visit, newest last, so a wrong one can be taken back out (owner, Dec 29: "I hit the wrong message")
const tLast = [];
/** " · tape: 5/8/77 soundboard gd77-05-08..." for the song on now (which tape it was, and what kind) */
function testerTape(e) {
  try {
    const it = state.ghost.items[e.items[0]];
    const sh = showByDate(e.date);
    return ` · tape: ${fmtDate(e.date)} ${sh?.rec ? tapeKind(sh, it.srcPos) : '?'} ${e.id || ''}`;
  } catch { return ''; }
}
function testerMark(k) {
  let label = TESTER_MARKS.find((x) => x[0] === k)?.[1] || k;
  // Something else: a box in the panel, not the phone's prompt (owner, Dec 27: the prompt stopped the music)
  if (k === 'other' && !tPick?.keys.has('other')) label = 'Something else: (no words)';
  if (!tPick) {
    const e = curEntry();
    const at = fmtTime(player.time().t);
    tPick = { keys: new Map(),
      song: e ? `song ${state.cur + 1} ${e.items.map((x) => state.ghost.items[x]?.name).join(' > ')} at ${at}${testerTape(e)}` : 'nothing playing',
      change: [...player.log].reverse().find((l) => /next song|first song|join|blend|from memory|loading|moved to|tapped/i.test(l) && !/TESTER/.test(l)) };
  }
  if (tPick.keys.has(k)) tPick.keys.delete(k); else tPick.keys.set(k, label);
  clearTimeout(tPick.timer);
  testerLights();
  if (!tPick.keys.size) { tPick = null; return testerLights(); }
  const box = $('.tester-note');
  // Something else waits for the words, however long typing takes to start (owner, Dec 28: it was sent before typing began)
  if (tPick.keys.has('other')) { tPick.timer = setTimeout(testerCommit, NOTE_GIVE_UP); if (k === 'other' && box) { box.hidden = false; box.value = tPick.words || ''; box.focus(); } return; }
  if (box) { box.hidden = true; box.value = ''; }
  if (box && !box.hidden && document.activeElement === box) return;
  tPick.timer = setTimeout(testerCommit, TESTER_WAIT);
}
const NOTE_GIVE_UP = 180000; // a Something else left with no words is saved as it is after 3 minutes
const NOTE_AFTER = 2500; // words typed and the box left: saved this long after, unless typing goes on
/** The box was left (Done, Enter, a tap elsewhere): with words, save soon; with none, keep waiting for them. */
function testerNoteDone(box = $('.tester-note'), now = false) {
  if (!tPick || !tPick.keys.has('other')) return;
  const words = (box?.value ?? tPick.words ?? '').trim();
  tPick.words = words;
  if (!words && !now) return; // not typed yet: wait (owner, Dec 28)
  tPick.keys.set('other', `Something else: ${words || '(no words)'}`);
  clearTimeout(tPick.timer);
  if (now) return testerCommit();
  tPick.timer = setTimeout(testerCommit, NOTE_AFTER);
}
const testerHead = () => (!tPick ? 'Tester mode · tap what you just heard'
  : tPick.keys.has('other') ? 'Type a few words, then Done' : 'Tap any others · saving in a moment');
// (a redraw while typing replaces the box: the words go in from the old one)
document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.classList?.contains('tester-note')) { ev.preventDefault(); ev.target.blur(); } });
document.addEventListener('focusout', (ev) => { if (!renderingNow && ev.target.classList?.contains('tester-note')) testerNoteDone(ev.target); });
// typing again after leaving the box: don't save mid-thought
document.addEventListener('focusin', (ev) => { if (ev.target.classList?.contains('tester-note') && tPick?.keys.has('other')) { clearTimeout(tPick.timer); tPick.timer = setTimeout(testerCommit, NOTE_GIVE_UP); } });
document.addEventListener('input', (ev) => { if (ev.target.classList?.contains('tester-note') && tPick) tPick.words = ev.target.value; });
function testerLights() {
  document.querySelectorAll('.tester-mark').forEach((b) => b.classList.toggle('lit', !!tPick?.keys.has(b.dataset.k)));
  document.querySelectorAll('.tester-head').forEach((h) => { h.textContent = testerHead(); });
  testerFoot();
}
function testerCommit() {
  if (!tPick) return;
  if (tPick.keys.has('other')) tPick.keys.set('other', `Something else: ${(tPick.words || '').trim() || '(no words)'}`);
  document.querySelectorAll('.tester-note').forEach((b) => { b.hidden = true; b.value = ''; });
  const labels = [...tPick.keys.values()];
  const line = `★ TESTER ${labels.join(' + ')} · ${tPick.song}${tPick.change ? ` · last change: ${tPick.change}` : ''}`;
  player.note(line);
  tLast.push({ line, labels });
  tPick = null;
  testerLights();
  testerFoot();
  toast(`Marked: ${labels.map((l) => l.replace(/…$/, '')).join(' + ')}`, 2200);
}
/** Undo last mark: taps still waiting are dropped first, else the last saved mark leaves the log */
function testerUndo() {
  if (tPick) {
    clearTimeout(tPick.timer);
    tPick = null;
    document.querySelectorAll('.tester-note').forEach((b) => { b.hidden = true; b.value = ''; });
    testerLights(); testerFoot();
    return toast('Taps cleared, nothing saved', 2200);
  }
  const m = tLast.pop();
  if (!m) return;
  player.unnote(m.line);
  testerFoot();
  toast(`Took out: ${m.labels.map((l) => l.replace(/…$/, '')).join(' + ')}`, 2500);
}
/** show or hide Undo last mark without redrawing the page */
function testerFoot() {
  document.querySelectorAll('.tester-foot').forEach((f) => {
    const want = !!(tPick || tLast.length);
    const has = f.querySelector('[data-action="tester-undo"]');
    if (want && !has) f.insertAdjacentHTML('afterbegin', '<button class="tester-share" data-action="tester-undo">Undo last mark</button>');
    if (!want && has) has.remove();
  });
}
async function testerShare() {
  testerNoteDone(undefined, true);
  testerCommit(); // taps still waiting go in first
  const log = player.log;
  const marks = log.filter((l) => l.includes('★ TESTER'));
  const text = `Tester marks (${marks.length}):\n${marks.join('\n') || 'none'}\n\nFull log:\n${log.join('\n')}\n${navigator.userAgent}`;
  try { if (navigator.share) return await navigator.share({ title: 'Estimated Setlist log', text }); } catch (err) { if (err?.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into a message to Claude.'); }
  catch { toast('Couldn\'t share: use Copy the log under the gear.'); }
}

function miniSub() {
  const e = curEntry();
  if (!e) return '';
  const it = state.ghost.items[e.items[0]];
  if (isVersions()) return `${vTitle(state.ghost)} · ${showName(showByDate(e.date))}`;
  if (isOriginal()) return `The complete show · ${showName(template())}`;
  // the setlist's lone '?' has its key next to it; on its own here it confused (owner, Dec 19)
  if (state.showSources && it.kind === 'own' && hidden()) return '??/??/?? · the mystery night';
  return state.showSources ? sourceLabel(it) : hidden() ? 'Estimated Setlist' : showName(template());
}

function miniView() {
  const e = curEntry();
  return `<button class="mini-body" data-action="go" data-view="playing">
      <b>${esc(e.items.map((k) => state.ghost.items[k].name).join(' > '))}</b>
      <span id="mini-sub">${esc(waiting() ? 'Waiting on the Internet Archive…' : miniSub())}</span>
    </button>
    <button class="ctl mini-toggle" data-action="toggle" aria-label="${playLabel()}">${playIcon()}</button>`;
}

/** The years the Shows tab lists: the ones turned on, else the year of the show you're on. */


/**
 * Saved's sections (owner's picks, Dec 23): an empty section isn't shown, one line at the bottom names what else can be
 * kept here (2B); a section over FOLD_AT items shows the first ones and "Show all N <items>" (4).
 * Each section: [key, heading, noun for "Show all", name in the bottom line, rows, extra before the rows].
 */
const FOLD_AT = 5;
function savedSections(list) {
  const shown = list.filter(([, , , , rows]) => rows.length);
  const empty = list.filter(([, , , , rows]) => !rows.length).map(([, , , name]) => name);
  const out = shown.map(([key, head, noun, , rows, extra = '']) => {
    const all = state.savedAll.has(key) || rows.length <= FOLD_AT;
    return `<p class="section-label saved-head">${head}</p>${extra}${(all ? rows : rows.slice(0, FOLD_AT)).join('')}${all ? '' : `<button class="saved-more" data-action="saved-all" data-key="${key}">Show all ${rows.length} ${noun}</button>`}`;
  }).join('');
  const names = empty.length > 1 ? `${empty.slice(0, -1).join(', ')} and ${empty[empty.length - 1]}` : empty[0];
  if (!shown.length) return '<p class="empty">Nothing saved yet. Setlists, Miracle Sets, tours, songs and stubs you save will show up here.</p>';
  return out + (empty.length ? `<p class="saved-hint">${names[0].toUpperCase() + names.slice(1)} you save will show up here too.</p>` : '');
}
/** Take saved item i out of a Saved list, with Undo (owner, Dec 23). */
function delSaved(list, i, key, name) {
  const before = JSON.stringify(list);
  list.splice(i, 1);
  localStorage.setItem(key, JSON.stringify(list));
  render();
  toast(`${name} taken out of Saved`, 3500, () => {
    list.splice(0, list.length, ...JSON.parse(before));
    localStorage.setItem(key, before);
    render();
  });
}
function savedView() {
  // only Estimated Setlists: a complete original night saved by an older version isn't listed (owner, Dec 22)
  const rows = state.saved
    .map((s, i) => {
      if (s.ghost.original) return '';
      const e = eras[s.eraKey];
      const tpl = e?.byDate[s.ghost.template];
      const name = s.mystery ? `Estimated Setlist · ${esc(groupOf(s.eraKey)?.label || s.eraKey)}` : `Setlist of ${tpl ? `${fmtDate(tpl.date)} ${esc(shortVenue(tpl.venue))}` : s.ghost.template}`;
      const nights = new Set(s.ghost.items.map((x) => x.date)).size;
      return `<div class="saved-row">
        <button class="sr-main" data-action="open-saved" data-i="${i}"><b>${name}</b><small>${s.mystery ? 'not yet revealed' : s.eraKey} · ${s.ghost.items.length} songs from ${nights} nights · saved ${new Date(s.savedAt).toLocaleDateString()}</small></button>
        <button class="round small-x" data-action="del-saved" data-i="${i}" aria-label="Delete">${icon('x')}</button>
      </div>`;
    })
    .filter(Boolean);
  const songs = state.savedSongs
    .map((s, i) => {
      const where = s.mystery ? 'the mystery night · not yet revealed' : [fmtDate(s.date), s.venue && esc(s.venue) + (s.place ? `, ${esc(s.place)}` : '')].filter(Boolean).join(' ');
      const open = state.versionsOpen === i;
      return `<div class="saved-row">
        <button class="sr-main" data-action="open-saved-song" data-i="${i}"><b>${esc(s.name)}</b><small>${where}</small></button>
        <button class="round small-x" data-action="del-saved-song" data-i="${i}" aria-label="Delete">${icon('x')}</button>
      </div><div class="saved-sub">${s.mystery ? '' : `${inWish(s) ? '<span class="in-wish">In your Miracle Set ✓</span>' : `<button class="add-wish" data-action="heart-to-wish" data-i="${i}">+ Add to Miracle Set</button>`}<span class="sub-dot">·</span>`}<button class="add-wish versions-link" data-action="versions" data-i="${i}" aria-expanded="${open}">${open ? 'Close 3 nights' : 'Same song, 3 nights'}</button></div>${open ? versionsCard(s, i) : ''}`;
      // "Same song, 3 nights" is a text link beside "+ Add to Miracle Set" (owner's pick 2, Dec 23: the white pill was too intrusive)
    })
    .filter(Boolean);
  return `
  <header class="top tab-top"><div><div class="title-line"><h1 class="brand small">Saved</h1><button class="round ghost-btn" data-action="settings" aria-label="About and settings">${icon('gear')}</button></div><p class="tagline">The keepers. Setlists, Miracle Sets, tours, songs and stubs worth another spin.</p></div></header>
  <div class="show-list">
    ${savedSections([
      ['setlists', 'Estimated Setlists', 'setlists', 'Setlists', rows],
      ['wishes', 'Miracle Sets', 'Miracle Sets', 'Miracle Sets', state.savedWishes.map((m, i) => `<div class="saved-row">
        <button class="sr-main" data-action="open-saved-wish" data-i="${i}"><b>${esc(wishName(m))}</b><small>${esc(m.set.years.length ? m.set.years.join(', ') : 'All years')} · ${m.set.items.length} song${m.set.items.length === 1 ? '' : 's'}${m.set.items[0] ? ` · opens with ${esc(m.set.items[0].name)}` : ''}${m.set.betty ? ' · Betty boards' : ''}</small></button>
        <button class="sr-pencil" data-action="saved-wish-name" data-i="${i}" aria-label="Name ${esc(wishName(m))}">${PENCIL}</button>
        <button class="round small-x" data-action="del-saved-wish" data-i="${i}" aria-label="Delete">${icon('x')}</button>
      </div>`)],
      ['tours', 'Tours', 'tours', 'tours', state.savedTours.map((t, i) => `<div class="saved-row">
        <button class="sr-main" data-action="open-saved-tour" data-i="${i}"><b>${esc(savedTourTitle(t))}</b><small>${t.items.length} song${t.items.length === 1 ? '' : 's'} from ${new Set(t.items.map((x) => x.date)).size} night${new Set(t.items.map((x) => x.date)).size === 1 ? '' : 's'} · saved ${new Date(t.savedAt).toLocaleDateString()}</small></button>
        <button class="round small-x" data-action="del-saved-tour" data-i="${i}" aria-label="Delete">${icon('x')}</button>
      </div>`)],
      ['songs', 'Songs', 'songs', 'songs', songs, state.savedSongs.length >= 2 ? `<button class="saved-hearts" data-action="wish-hearts">${icon('rose')}<span>Make a Miracle Set from my ${state.savedSongs.length} songs</span></button>` : ''],
      // Ticket Stubs last: not fully working yet (owner, Dec 23)
      ['stubs', 'Ticket Stubs', 'stubs', 'stubs', state.stubs.map((t, i) => `<div class="saved-row">
        <button class="sr-main" data-action="open-stub" data-i="${i}"><b>${fmtDate(t.date.slice(0, 10))} ${esc(shortVenue(t.venue))}</b><small>${esc(place(t))} · ${t.songs} songs · saved ${new Date(t.savedAt).toLocaleDateString()}</small></button>
        <button class="round small-x" data-action="del-stub" data-i="${i}" aria-label="Delete">${icon('x')}</button>
      </div>`)],
    ])}
  </div>`;
}

/**
 * The songs heard for saved song i: the song alone, or its whole segue run on the hearted night (owner, Dec 21:
 * Scarlet > Fire, Help > Slip > Franklin's stay together), and the two other nights (picked once, "New nights" picks again).
 */
const versionPicks = new Map();
function runNames(s) {
  const sh = eras[s.date.slice(0, 4)]?.byDate[s.date];
  if (!sh?.flat[s.pos]) return { names: [s.name.split(' > ')[0]], first: s.pos };
  const [a, b] = segueRun(sh, s.pos);
  return { names: sh.flat.slice(a, b + 1).map((x) => x.name), first: a };
}
/** The nights for saved song i: in its own year (two more) or across the years (one from each of three other years). */
function versionsFor(s, i, fresh = false) {
  const span = state.versionsSpan;
  const era = eras[s.date.slice(0, 4)];
  if (!era || (span === 'years' && !readyYears().every((y) => eras[y]))) return null;
  const { names, first } = runNames(s);
  const key = `${s.date}/${s.pos}/${span}`;
  if (fresh || !versionPicks.has(key)) {
    const rng = makeRng((Math.random() * 2 ** 32) >>> 0);
    versionPicks.set(key, span === 'years'
      ? yearNights(Object.fromEntries(readyYears().map((y) => [y, eras[y]])), names, s.date.slice(0, 4), rng)
      : versionNights(era, names, s.date, rng, 2, (versionPicks.get(key) || []).map((v) => v.date)));
  }
  const list = [{ date: s.date, srcPos: first, mine: true }, ...versionPicks.get(key)].sort((x, y) => (x.date < y.date ? -1 : 1));
  for (const v of list) v.label = names.length > 1 || span === 'years' ? (v.mine && s.mystery ? 'The mystery night' : fmtDate(v.date)) : 'Same song, 3 nights';
  return list;
}
/** Minutes of a night's run: each track counted once (one track can hold two songs). */
/** What kind of tape song p of a night plays from (a two-tape night has a soundboard for part of it). */
/** One line in the playback log per song: its place, name(s), night and tape, so the owner can name a change by its songs
 * ("Mexicali into Me and My Uncle had a jump") and it can be found (owner, Dec 23). */
function noteSong(entry) {
  try {
    const q = state.queue[entry], g = state.ghost;
    if (!q || !g) return;
    const its = q.items.map((k) => g.items[k]).filter(Boolean);
    const it = its[0];
    const date = it.date || g.template;
    const sh = showByDate(date);
    const where = sh ? `${fmtDate(date)} ${shortVenue(sh.venue)}` : fmtDate(date);
    const kind = sh && it.srcPos != null ? tapeKind(sh, it.srcPos) : '';
    player.note(`▶ song ${entry + 1}: ${its.map((x) => x.name).join(' > ')} · ${where}${kind ? ` · ${kind}` : ''}${q.id ? ` · ${q.id}` : ''}`);
  } catch {}
}
function tapeKind(show, p) {
  const t = show.rec.tracks[show.trackAt[p]];
  const kind = t?.id ? t.kind : show.rec.kind;
  const sbd = t?.id ? t.grade === 'sbd' : show.rec.sbd;
  return kind === 'mtx' ? 'matrix' : sbd ? 'soundboard' : 'audience';
}
const twoTapes = (show) => !!show?.rec?.tracks.some((t) => t.id);
function runLength(sh, first, n) {
  const seen = new Set();
  let len = 0;
  for (let k = 0; k < n; k++) {
    const t = sh?.trackAt[first + k];
    if (t == null || seen.has(t)) continue;
    seen.add(t);
    len += sh.rec.tracks[t]?.len || 0;
  }
  return len;
}
/** The Archive address of the track holding song srcPos of that night (as playQueue writes it). */
function trackUrl(date, srcPos) {
  const sh = showByDate(date);
  const t = sh?.rec?.tracks[sh.trackAt[srcPos]];
  return t ? `https://archive.org/download/${tapeOf(sh, sh.trackAt[srcPos])}/${encodeURIComponent(t.f[0])}` : null;
}
/** A song's opening as the player will start it as the first song: from 10 s before the first note when the trims
 * analysis found it (FIRST_PRE), so a first Play starts from memory (On Tour, the Miracle Set). */
function firstOpening(date, srcPos) {
  const url = trackUrl(date, srcPos), sh = showByDate(date);
  if (!url) return null;
  const tin = eras[date.slice(0, 4)]?.trims?.[`${tapeOf(sh, sh.trackAt[srcPos])}/${sh.rec.tracks[sh.trackAt[srcPos]].f[0]}`]?.in;
  return { url, at: tin && tin <= MAX_TRIM_IN ? Math.max(0, tin - firstPreFor(date, srcPos)) : null };
}
const warm = (pairs) => setTimeout(() => warmOpenings(pairs.map(([d, p]) => trackUrl(d, p)).filter(Boolean)), 0);
const playAllLabel = (n) => (n === 2 ? 'Play both' : `Play all ${numWord(n)}`);
function versionsCard(s, i) {
  const span = state.versionsSpan;
  // the "Across the years" switch was tried and taken out (owner, Dec 21: it cluttered the screen); yearNights stays in engine.js
  const seg = '';
  const list = versionsFor(s, i);
  if (!list) return `<div class="card label log versions">${seg}<p class="fine">Loading…</p></div>`;
  const { names } = runNames(s);
  const song = names.join(' > ');
  warm(list.map((v) => [v.date, v.srcPos])); // so Play starts from memory
  const ys = list.map((v) => v.date.slice(0, 4)).sort();
  const when = span === 'years' ? `${ys[0]}–${ys[ys.length - 1].slice(2)}` : s.date.slice(0, 4);
  const rows = list.map((v, k) => {
    const sh = showByDate(v.date);
    const len = runLength(sh, v.srcPos, names.length);
    const myst = v.mine && s.mystery;
    return `<button class="song ${v.mine ? 'current' : ''}" data-action="play-versions" data-i="${i}" data-k="${k}">
      <span class="song-main"><span class="song-name">${myst ? 'The mystery night' : fmtDate(v.date)}</span>
      ${v.mine ? '<span class="from-tag">The version you saved</span>' : ''}
      <span class="song-venue">${myst ? 'not yet revealed' : `${esc(sh.venue)} · ${esc(place(sh))}`}</span></span>
      <span class="song-src">${len ? fmtTime(len) : ''}</span></button>`;
  }).join('');
  const few = span === 'years'
    ? list.length < 4 ? `<p class="fine">${list.length === 1 ? 'No other year has' : `Only ${numWord(list.length - 1)} other year${list.length === 2 ? ' has' : 's have'}`} ${esc(song)} on tape here.</p>` : ''
    : list.length < 3 ? `<p class="fine">Only ${list.length === 1 ? 'this night has' : `${list.length} nights have`} ${esc(song)} on tape in ${s.date.slice(0, 4)}.</p>` : '';
  return `<div class="card label log versions">${seg}
    <p class="set-label"><button class="v-close" data-action="versions" data-i="${i}" aria-label="Close the 3 nights">${esc(song)}${span === 'years' ? `, ${when}` : ` across ${when}`}&nbsp;<span class="nm-up">⌃</span></button></p>
    <div class="setlist">${rows}</div>${few}
    <div class="versions-actions">
      <button class="btn-play" data-action="play-versions" data-i="${i}" data-k="0">${icon('play')}<span>${playAllLabel(list.length)}</span></button>
      ${list.length > 1 ? `<button class="reshuffle-btn" data-action="new-versions" data-i="${i}">${icon('shuffle')}<span>New nights</span></button>` : ''}
    </div>
  </div>`;
}

/**
 * Play a "Same song" show (3 nights, across the years, or your picks) from its k-th night. Like a whole night:
 * "Back to…" returns to your show. `list`: [{ date, srcPos, label }] in date order.
 */
async function startVersions(names, list, k, { title, sub } = {}, from = {}, make = null, { startItem = 0, stay = false } = {}) {
  if (!isOriginal()) {
    const c = player.current || (state.resume && { entry: state.resume.entry, file: state.resume.file });
    const t = state.resume ? state.resume.t : Math.floor(player.time().t);
    state.mix = { eraKey: state.eraKey, ghost: state.ghost, revealed: state.revealed, guess: state.guess,
      pos: c ? { entry: c.entry, file: c.file, t } : null };
  }
  if (state.mix && list.some((v) => v.date === state.mix.ghost.template)) { state.mix.revealed = true; revealSaved(state.mix.ghost); }
  state.eraKey = list[0].date.slice(0, 4);
  state.era = await loadAll();
  const g = make ? make(state.era) : versionsShow(state.era, names, list);
  if (title) g.title = title;
  if (sub) g.sub = sub;
  Object.assign(g, from);
  setGhost(g, { keepMystery: true });
  persist();
  playEntry(make ? Math.max(0, state.queue.findIndex((e) => e.items.includes(startItem))) : Math.max(0, state.queue.findIndex((e) => e.items.includes(k * names.length))));
  if (stay) render();
  else go('playing');
}

/** Play saved song i's nights in a row, from the k-th. */
async function playVersions(i, k) {
  const s = state.savedSongs[i];
  const list = versionsFor(s, i);
  if (!list) return;
  if (s.mystery) revealSongs((x) => x.date === s.date); // hearing it with its date gives it away
  const { names } = runNames(s);
  const years = state.versionsSpan === 'years';
  return startVersions(names, list, k, years
    ? { title: 'Same song, across the years', sub: `${names.join(' > ')}, ${vSpan({ items: list })}` } : {},
  { saved: { date: s.date, pos: s.pos } });
}

// ------------------------------------------------------------------ Songs tab ---
// (owner, Dec 21): search a title, pick the nights you want, hear them back to back
let songIndex = null;
async function loadSongIndex() {
  if (!songIndex) {
    await loadAll();
    songIndex = songVersions(readyYears().map((y) => eras[y]));
  }
  return songIndex;
}
const fold = (t) => t.toLowerCase().replace(/[^a-z0-9 ]/g, '');





// ---------------------------------------------------------------- Miracle Set ---
// (owner's design, Dec 21, from the coin on Shows): your own set, each song from the night you choose. Years can be
// combined (none picked = all). Type a song to see all its nights in those years; type a date or venue after it
// ("Morning Dew 5/8/77") for that one. The night already offered is the one listeners play most (the Archive's play
// counts for all of that night's tapes, `loved.json`, by scripts/fetch_loved.py); "Choose one for me" leaves the night to
// the app, a different one each play.
let loved = null;
const loadLoved = () => loved || (loved = fetch(`data/loved.json${typeof __BUILD__ === 'undefined' ? '' : `?v=${__BUILD__}`}`)
  .then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((j) => (loved = j)));
const GRADE_W = [1, 0.6, 0.3]; // a soundboard night first, unless an audience tape is far more played
// listener ratings per night ([stars, reviews], scripts/fetch_loved.py): hidden gems in the picks
let rated = null;
const loadRated = () => rated || (rated = fetch(`data/rated.json${typeof __BUILD__ === 'undefined' ? '' : `?v=${__BUILD__}`}`)
  .then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((j) => (rated = j)));
// a night listeners rate in its year's top quarter but rarely play (engine.js nightTier 'gem'): a small gold label right
// after the venue (owner's pick A, placement 1, Dec 31), so people find more great shows
const gemTag = (date, pos = null) => {
  const L = loved && !(loved instanceof Promise) ? loved : null;
  const R = rated && !(rated instanceof Promise) ? rated : null;
  if (!(L && R && nightTier(date, L, R) === 'gem')) return '';
  // tappable: a small card says why (owner, Dec 31); pos = the song to pick up at, none in a complete show
  return ` <button class="gem-tag" data-action="gem" data-date="${date}"${pos != null ? ` data-pos="${pos}"` : ''}>★ Hidden gem</button>`;
};
/** Why a night is a hidden gem (owner, Dec 31): its real rating and reviews, and a way to its complete show. */
function gemView() {
  const a = state.gemAsk;
  const r = rated?.[a.date] || [];
  const stars = r[0] ? `, with ${(Math.round(r[0] * 10) / 10).toFixed(1)} stars from ${r[1]} reviews` : '';
  return `<div class="lift-sheet hearts-sheet gem-sheet" role="dialog" aria-label="Hidden gem">
    <h2><span class="gem-star">★</span> Hidden gem</h2>
    <span class="after-rule"></span>
    <p class="gem-when">${fmtDate(a.date)} · ${esc(showByDate(a.date)?.venue || '')}</p>
    <p class="gem-why">Listeners on the Internet Archive rate this night among the best of ${a.date.slice(0, 4)}${stars}, but it gets played far less than the famous ones.</p>
    ${a.pos != null ? `<button class="gem-go" data-action="after-night" data-date="${a.date}" data-pos="${a.pos}" data-start="${a.pos}">Hear the complete show ›</button>` : ''}
  </div>`;
}
const lovedScore = (v) => ((loved && loved[v.date]) || 0) * (GRADE_W[v.grade] ?? 0.3);
const wishYears = () => (state.wish.years.length ? state.wish.years : readyYears());
/** Is this night's song on a Betty Cantor-Jackson board (the tape the app plays for it names her; owner, Dec 29)? */
const isBettyV = (v) => {
  const r = showByDate(v.date)?.rec;
  if (!r?.betty) return false;
  const t = r.tracks.find((x) => x.pos.includes(v.srcPos));
  return !!t && !t.id; // a second tape on that night isn't hers
};
// "Betty board only" (owner's pick A, Dec 29): every list, suggestion and pick on the Miracle Set page keeps to her boards
const inYears = (v) => wishYears().includes(v.date.slice(0, 4)) && (!state.wish.betty || isBettyV(v));
const BETTY_TAG = '<span class="bb">BETTY</span>';
const MAX_WISH = 30;
function saveWish(keepUndo = false) {
  state.wishChange = null; // any change to the set closes a song's open nights (rows may have moved)
  if (!keepUndo) state.wishUndo = null; // Undo of "Line it up for me" lasts until the next edit
  if (!state.wish.items.length) state.wish.fresh = true; // the next songs make a new set: its first Play gets the coin
  localStorage.setItem(LS_WISH, JSON.stringify(state.wish));
  // a saved set keeps itself saved: every change goes to its copy in Saved too (owner, Dec 23: an added song "didn't
  // actually save" because the copy waited for the rose to be tapped again)
  const saved = wishEntry();
  if (saved && wishCore(saved.set) !== wishCore(state.wish)) { saved.set = JSON.parse(wishCore(state.wish)); storeWishes(); }
  // edits reach the Miracle Set that's playing (owner, Dec 21), once the editing settles
  clearTimeout(liveTimer);
  liveTimer = setTimeout(liveWish, 400);
}

/**
 * Live edits (owner, Dec 21): when the Miracle Set is playing, an edit (order, songs added or taken out, years, arrangement)
 * applies to it at once. The song on now carries on without a break, the songs already heard stay where they were, and
 * every song still to come follows the edited set. A "Choose one for me" song keeps the night it was given. The player
 * takes the new setlist only between moments it can swap safely (not mid-blend); otherwise it tries again shortly.
 */
let liveTimer = null;
function liveWish(tries = 0) {
  clearTimeout(liveTimer);
  const g = state.ghost;
  const e = state.queue[state.cur];
  if (!g?.wish || g.detached || !e || !songIndex || !state.era) return;
  const upTo = Math.max(...e.items);
  let end = upTo; // the rest of a segue run already under way stays with it
  while (g.items[end]?.segue && g.items[end + 1]) end++;
  const key = (x) => `${x.date}:${x.srcPos}`;
  const played = g.items.slice(0, end + 1).map((it) => ({ name: it.name, date: it.date, srcPos: it.srcPos, label: it.setLabel }));
  const done = new Set(played.map(key));
  const given = new Map();
  for (const it of g.items) if (!given.has(it.name)) given.set(it.name, { date: it.date, srcPos: it.srcPos });
  const list = [...played, ...wishList(given).filter((x) => !done.has(key(x)))];
  const same = list.length === g.items.length && list.every((x, k) => key(x) === key(g.items[k]) && x.label === g.items[k].setLabel);
  if (same) return;
  const old = { ghost: g, queue: state.queue };
  const fileIdx = state.fileIdx || 0;
  const t = player.time().t;
  const ng = wishMaker(list)(state.era);
  ng.title = g.title;
  ng.sub = `${list.length} songs, each from the night you chose`;
  setGhost(ng, { keepMystery: true, keepPlayer: true });
  const target = state.queue.findIndex((q) => q.items.includes(upTo));
  if (state.playing) {
    if (target >= 0 && player.adopt(state.queue, target, fileIdx)) {
      player.note?.('Miracle Set edited while playing: the songs to come follow the new order');
      persist();
      if (state.view !== 'wish') render();
      return;
    }
    // not a moment the player can swap (a blend, a load): put things back and try again shortly
    state.ghost = old.ghost;
    state.queue = old.queue;
    if (tries < 40) liveTimer = setTimeout(() => liveWish(tries + 1), 1000);
    return;
  }
  // paused: the new setlist, at the same place in the same song
  const f = fileIn(old.queue[state.cur], fileIdx, state.queue[target]);
  player.setQueue(state.queue);
  state.cur = target;
  state.resume = { entry: target, file: f, t: Math.max(0, t - 1) };
  state.fileIdx = f;
  persist();
  if (state.view !== 'wish') render();
}

// Reordering the Miracle Set (owner's pick A, Dec 21): press the dotted handle and drag; the song lifts, the others make
// room, a red line shows where it lands. Dropping it keeps the order as shown (an arranged order included) with the
// song moved, as "My order". A segue run is one row, so it moves as one.
document.addEventListener('pointerdown', (ev) => {
  const grip = ev.target.closest('.w-grip');
  if (!grip || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  const row = grip.closest('.w-item');
  const rows = [...document.querySelectorAll('.wish .w-item')];
  const from = rows.indexOf(row);
  if (from < 0) return;
  ev.preventDefault();
  grip.setPointerCapture(ev.pointerId);
  const rects = rows.map((r) => r.getBoundingClientRect());
  const step = (j) => (rows[j + 1] ? rects[j + 1].top - rects[j].top : rects[j].height);
  const h = step(from);
  const y0 = ev.clientY, sy0 = scrollY;
  let lastY = y0, dragging = true;
  const line = document.createElement('div');
  line.className = 'w-line';
  line.style.left = rects[0].left + 'px';
  line.style.width = rects[0].width + 'px';
  document.body.appendChild(line);
  row.classList.add('lift');
  for (const r of rows) if (r !== row) r.classList.add('make-room');
  let to = from;
  const update = () => {
    const dy = lastY - y0 + (scrollY - sy0); // page scrolls under the finger near the edges
    row.style.transform = `translateY(${dy}px) scale(1.03)`;
    const mid = rects[from].top + rects[from].height / 2 + dy;
    to = from;
    while (rows[to + 1] && mid > rects[to + 1].top + rects[to + 1].height / 2) to++;
    while (to > 0 && mid < rects[to - 1].top + rects[to - 1].height / 2) to--;
    rows.forEach((r, j) => {
      if (r === row) return;
      r.style.transform = from < to && j > from && j <= to ? `translateY(${-h}px)` : to < from && j >= to && j < from ? `translateY(${h}px)` : '';
    });
    const top = to <= from ? rects[to].top : rects[to].top + rects[to].height - rects[from].height;
    line.style.top = top - 5 - (scrollY - sy0) + 'px';
    line.style.opacity = to === from ? 0 : 1;
  };
  const move = (e) => { lastY = e.clientY; update(); };
  const edge = () => { // a long set: scroll while the finger is near the top or above the tab bar
    if (!dragging) return;
    const v = lastY < 90 ? -(90 - lastY) / 6 : lastY > innerHeight - 150 ? (lastY - innerHeight + 150) / 6 : 0;
    if (v) { scrollBy(0, v); update(); }
    requestAnimationFrame(edge);
  };
  requestAnimationFrame(edge);
  const end = () => {
    dragging = false;
    grip.removeEventListener('pointermove', move);
    grip.removeEventListener('pointerup', end);
    grip.removeEventListener('pointercancel', end);
    line.remove();
    if (to === from) {
      for (const r of rows) { r.style.transform = ''; r.classList.remove('lift', 'make-room'); }
      return;
    }
    const moved = rows.slice();
    moved.splice(to, 0, moved.splice(from, 1)[0]);
    const w = state.wish;
    // the set each song lands in: the bars in My order (the first bar is the set break, the second the encore); from an
    // arranged order, the set it was shown in, and a moved song takes the set of the song now above it (owner, Dec 21)
    let part = 1, bars = 0;
    const songs = [];
    for (const r of moved) {
      if (r.dataset.bar) { part = ++bars === 1 ? 2 : 3; continue; }
      const k = +r.dataset.k;
      const set = bars || !r.dataset.set ? part : (r === row ? +(songs[songs.length - 1]?.set || r.dataset.set) : +r.dataset.set);
      songs.push({ x: w.items[k], set });
    }
    w.items = songs.map(({ x, set }) => ({ ...x, part: set }));
    w.split = true;
    state.wish.arrange = 'added';
    state.wish.nightSkip = 0;
    saveWish();
    render();
  };
  grip.addEventListener('pointermove', move);
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
});
/** The song typed at the start of the search, and what follows it (a date, venue or city): { name, rest } or null. */
function wishParse(q) {
  const words = q.trim().split(/\s+/).filter(Boolean);
  const byFold = new Map([...songIndex.keys()].map((n) => [fold(n).replace(/\s+/g, ' '), n]));
  for (let k = words.length; k > 0; k--) {
    const name = byFold.get(fold(words.slice(0, k).join(' ')).replace(/\s+/g, ' '));
    if (name) return { name, rest: words.slice(k) };
  }
  return null;
}
const nightText = (v) => {
  const sh = showByDate(v.date);
  return `${fmtDate(v.date)} ${v.date} ${sh.venue} ${sh.city} ${sh.state || ''}`.toLowerCase();
};
/** A song on its night with the songs it segued with there (owner, Dec 21: Help > Slip > Franklin's, Scarlet > Fire
 * stay together), when the tape has the whole run: { first, names }. */
/**
 * Does the song at date/srcPos (with its segue run) hold this role on its night? 'open': it opened the night; 'close': its
 * run closed the night's last set before the encore; 'break': its run closed Set 1 (with a set after it); 'mid': its run
 * ended no set (no set-break talk, no goodnight).
 */
function nightRole(date, srcPos, want) {
  const sh = showByDate(date);
  if (!sh?.sets) return want === 'mid';
  const r = wishRun(date, srcPos), end = r.first + r.names.length - 1;
  let at = 0, closes = null;
  const main = sh.sets.filter((st) => !/encore/i.test(st.label));
  for (const st of sh.sets) {
    if (end === at + st.songs.length - 1) closes = st === main[main.length - 1] ? 'last' : /encore/i.test(st.label) ? 'encore' : st === main[0] ? 'first' : 'set';
    at += st.songs.length;
  }
  if (want === 'open') return r.first === 0;
  if (want === 'close') return closes === 'last';
  if (want === 'break') return closes === 'first';
  return !closes;
}
function wishRun(date, srcPos) {
  const sh = showByDate(date);
  const one = { first: srcPos, names: [sh?.flat[srcPos]?.name] };
  if (!sh?.flat[srcPos]) return one;
  const [a, b] = segueRun(sh, srcPos);
  return a < b && cleanAudio(sh, a, b - a + 1) ? { first: a, names: sh.flat.slice(a, b + 1).map((x) => x.name) } : one;
}
const runTitle = (x) => (x.date ? wishRun(x.date, x.srcPos).names.join(' > ') : x.name);
const favourite = (nights) => nights.reduce((a, b) => (lovedScore(b) > lovedScore(a) ? b : a), nights[0]);
// Saving Miracle Sets (owner, Dec 23: "make it like the red rose saves other places"): the rose beside the set's title
// keeps a copy in Saved; the copy follows the set (state.wish.savedId) until it's taken out; an edit shows the rose empty
// again until it's tapped, which brings the copy up to date.
const wishCore = (w) => JSON.stringify({ years: w.years, items: w.items, split: !!w.split, noSets: !!w.noSets, betty: !!w.betty });
const wishEntry = () => state.savedWishes.find((x) => x.id === state.wish.savedId);
const wishSaved = () => { const e = wishEntry(); return !!e && wishCore(e.set) === wishCore(state.wish); };
/** A saved Miracle Set's name: the listener's own (✎), else My Night and its number. */
const wishName = (e) => (e ? e.name || `My Night ${e.n || ''}`.trim() : 'My Night');
const PENCIL = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11.5 2.5l2 2L6 12H4v-2z M10 4l2 2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
/** ✎: name a Miracle Set (an unsaved one on the page is saved first, under that name). */
// Names in title case (owner, Dec 29: "betty board only" → "Betty Board Only" without the caps key; the phone's name box
// can't be told to capitalize words): each word's first letter up, small words in the middle left small, the rest as typed
const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to']);
function titleCase(t) {
  const w = t.split(/(\s+)/);
  const last = w.length - 1;
  return w.map((x, i) => (/^\s+$/.test(x) || !x ? x : i > 0 && i < last && SMALL_WORDS.has(x) ? x : x[0].toUpperCase() + x.slice(1))).join('');
}
function nameWish(e) {
  if (!e) {
    if (!state.wish.items.length) return;
    toggleWishSave(true);
    e = wishEntry();
    if (!e) return;
  }
  const v = window.prompt('Name this Miracle Set', e.name || '');
  if (v == null) return render();
  e.name = titleCase(v.trim().slice(0, 40)) || undefined; // left empty: back to My Night and its number
  storeWishes();
  toast(e.name ? `Named “${e.name}”` : `Back to ${wishName(e)}`);
  render();
}
function storeWishes() { localStorage.setItem(LS_WISHES, JSON.stringify(state.savedWishes)); }
function toggleWishSave(quiet = false) {
  const w = state.wish, e = wishEntry();
  if (e && wishSaved()) {
    state.savedWishes.splice(state.savedWishes.indexOf(e), 1);
    toast('Taken out of Saved');
  } else {
    const set = JSON.parse(wishCore(w));
    // already in Saved (owner, Dec 23: the rose sat empty on a set kept in Saved, from before saved sets kept themselves
    // saved; tapping it updated that copy, no duplicate, but nothing said so): say so instead of "Saved"
    const same = !e && state.savedWishes.find((x) => wishCore(x.set) === wishCore(w));
    if (e) { Object.assign(e, { set, savedAt: Date.now() }); toast('Already in Saved · updated with your changes'); }
    else if (same) { w.savedId = same.id; toast('Already in Saved'); }
    else {
      w.savedId = Date.now().toString(36);
      const n = Math.max(0, ...state.savedWishes.map((x) => x.n || 0)) + 1;
      state.savedWishes.unshift({ id: w.savedId, set, savedAt: Date.now(), n });
      if (!quiet) toast(`Saved as My Night ${n}`);
    }
  }
  storeWishes();
  localStorage.setItem(LS_WISH, JSON.stringify(w));
}
/** Opens a saved Miracle Set on the Miracle Set page; the set there is kept in Saved first if it isn't (nothing lost). */
function openSavedWish(i) {
  const e = state.savedWishes[i];
  if (!e) return;
  const w = state.wish;
  let kept = false;
  if (w.items.length && !wishSaved() && e.id !== w.savedId) { toggleWishSave(); kept = true; }
  // a Miracle Set playing is another set now: it plays on as it was, and edits to the one opened don't reach it (found
  // Dec 23: the owner's Playing list showed the old set's songs, then the whole opened set after them)
  if (state.ghost?.wish) state.ghost.detached = true;
  state.wish = { ...JSON.parse(JSON.stringify(e.set)), savedId: e.id };
  state.wishUndo = null;
  saveWish(true);
  go('wish');
  window.scrollTo(0, 0);
  toast(kept ? 'Your other set is in Saved too' : 'Your Miracle Set is back', 3000);
}
const yearsLabel = (ys = state.wish.years) => {
  if (!ys.length) return 'all years';
  return ys.length === 1 ? ys[0] : `${ys.slice(0, -1).join(', ')} and ${ys[ys.length - 1]}`;
};

// Arrange my set (owner, Dec 21): as added, like a real night (the one that played the most of the songs, in the years
// picked), or each song in its usual spot in one year or in all years. Computed, never stored in the items; segue runs
// are units named by their first song, so they stay together.
const ARRANGE = ['added', 'real', 'year', 'all'];
const spotsCache = new Map();
function spotsFor(years) {
  const key = years.join(',');
  if (!spotsCache.has(key)) spotsCache.set(key, songSpots(years.flatMap((y) => eras[y]?.shows || [])));
  return spotsCache.get(key);
}
/** "That year": the one year picked, else the year most of the set's nights come from. */
function arrangeYear() {
  const w = state.wish;
  if (w.years.length === 1) return w.years[0];
  const n = {};
  w.items.forEach((x) => { if (x.date) n[x.date.slice(0, 4)] = (n[x.date.slice(0, 4)] || 0) + 1; });
  const ys = Object.keys(n).sort((a, b) => n[b] - n[a]);
  return ys[0] || wishYears()[0];
}
const unitKey = (x) => (x.date ? wishRun(x.date, x.srcPos).names[0] : x.name);
/** The set in its arranged order: [{ label, rows: [{ k, usual }] }], or null for "as added"; plus the night followed. */
function wishArranged() {
  const w = state.wish;
  const mode = ARRANGE.includes(w.arrange) ? w.arrange : 'added';
  if (mode === 'added' || w.items.length < 2) return { sets: null };
  const keys = w.items.map(unitKey);
  if (mode === 'real') {
    const nights = bestNights(wishYears().flatMap((y) => eras[y]?.shows || []), keys, loved || {});
    if (!nights.length) return { sets: arrangeSets(keys, spotsFor(wishYears())) };
    const pick = nights[(w.nightSkip || 0) % nights.length];
    return { sets: arrangeSets(keys, spotsFor([pick.show.date.slice(0, 4)]), pick.show), night: pick, of: keys.length };
  }
  return { sets: arrangeSets(keys, spotsFor(mode === 'year' ? [arrangeYear()] : readyYears())) };
}
/** My order with sets (owner, Dec 21): each song's set (1, 2, 3 = encore) and its place, in playing order. The listener's
 * order always comes first: until a bar is dragged it is one set (the bars wait at the bottom); after that each song keeps
 * the set it was put in, and a song added later goes to the end of set 2. */
function myOrder() {
  const w = state.wish, n = w.items.length;
  if (!w.split) return w.items.map((x, k) => ({ x, k, set: 1 })); // your order, one set, until a bar is dragged
  return w.items.map((x, k) => ({ x, k, set: x.part === 1 ? 1 : x.part === 3 ? 3 : 2 })).sort((a, b) => a.set - b.set || a.k - b.k);
}
const SET_NAME = { 1: 'Set 1', 2: 'Set 2', 3: 'Encore' };
// songs per set in the real shows of each year (2-set shows; set 2 counts Drums and Space): the Miracle Set's suggestion
const SET_SIZE = { 1972: [14, 11], 1973: [14, 11], 1974: [13, 12], 1975: [11, 11], 1976: [11, 11], 1977: [10, 9], 1978: [10, 9] };
function setTip() {
  const ys = wishYears().filter((y) => SET_SIZE[y]);
  const sizes = ys.map((y) => Math.round((SET_SIZE[y][0] + SET_SIZE[y][1]) / 2)); // a set, either one
  const one = new Set(ys.map((y) => groupOf(y)?.key || y)).size === 1;
  const lo = Math.min(...sizes), hi = Math.max(...sizes);
  const size = !sizes.length ? 'about 10 to 14 songs' : lo === hi ? `about ${lo} songs` : `${lo} to ${hi} songs`;
  const when = one && sizes.length ? ` in ${eraLabelFor(ys[0])}` : '';
  return `${size[0].toUpperCase()}${size.slice(1)} a set${when}, then the encore.`;
}
const GRIP = '<svg viewBox="0 0 16 16" aria-hidden="true"><g fill="currentColor"><circle cx="5" cy="3" r="1.5"/><circle cx="11" cy="3" r="1.5"/><circle cx="5" cy="8" r="1.5"/><circle cx="11" cy="8" r="1.5"/><circle cx="5" cy="13" r="1.5"/><circle cx="11" cy="13" r="1.5"/></g></svg>';
/** Is Miracle Set song x the one playing now? (its night, or for "Choose one for me", its name) */
function wishNow(x) {
  const g = state.ghost;
  const e = state.queue[state.cur];
  if (!g?.wish || !e) return false;
  const it = g.items[e.items[0]];
  if (!it) return false;
  if (!x.date) return it.name === x.name || g.items.some((o, k) => o.wishK === state.wish.items.indexOf(x) && e.items.includes(k));
  const r = wishRun(x.date, x.srcPos);
  return it.date === x.date && it.srcPos >= r.first && it.srcPos < r.first + r.names.length;
}
function wishItemRow(x, i, no, usual = false, set = 0) {
  const sh = x.date && showByDate(x.date);
  const grip = state.wish.items.length > 1
    ? `<span class="w-grip" aria-label="Drag to move ${esc(x.name)}" role="button">${GRIP}</span>` : '';
  const now = wishNow(x);
  const night = wishNight(x, i);
  // a tap on the song plays it (owner, Dec 26: tap to play everywhere, no ▶); Change night and Original night are links. Was: (Dec 21) so a tap meant to
  // play a song never opens its night
  return `<div class="w-item ${grip ? 'drag' : ''} ${now ? 'now' : ''}" data-k="${i}"${set ? ` data-set="${set}"` : ''}>${grip}<span class="no">${no}.</span>
      <span class="w-main-col"><button class="w-item-main" data-action="wish-play-at" data-i="${i}" aria-label="${now ? `${esc(x.name)} is playing` : `Play ${esc(x.name)}`}"><b>${esc(runTitle(x))}${usual ? '<span class="usual">usual spot</span>' : ''}</b>
        ${now ? '<span class="now-tag">Now playing</span>' : ''}
        <small>${sh ? `${fmtDate(x.date)} · ${esc(shortVenue(sh.venue))}, ${esc(place(sh))}` : night ? `Chosen for you · this time ${fmtDate(night.date)}` : (x.betty ? 'Chosen for you · a different Betty board each play' : 'Chosen for you · a different night each play, with its segues')}</small></button>
        <span class="w-links"><button class="w-night-link" data-action="wish-change" data-i="${i}" aria-expanded="${state.wishChange === i}">${state.wishChange === i ? 'Close ⌃' : 'Other versions ›'}</button>${night ? `<button class="w-night-link w-whole" data-action="wish-whole" data-i="${i}">Full show ›</button>` : ''}</span></span>
      <button class="w-x" data-action="wish-remove" data-i="${i}" aria-label="Take ${esc(x.name)} out">✕</button></div>${state.wishChange === i
        ? `<div class="w-change">${wishResults(x.name, i)}</div>` : ''}`; // its nights open right under the song (owner, Dec 26)
}

/** "How would the boys have played it?" (owner, Dec 21): hidden under Play until tapped; one line and one button, then a
 * single line with Undo. The listener's order stays the default. */
/** "Want a set break and encore?" (owner, Dec 21): tappable text under Play that shows the two bars in the list. */
// One link under Play (owner, Dec 21: "too cluttered"), opening a small sheet (shapeView); after Line it up or Fill out,
// one line with Undo
function setsLink() {
  if (state.wishUndo) return '<p class="boys-done">Set up like a real show · <button class="arr-link" data-action="wish-undo">Undo</button></p>';
  // the sheet always opens from here (owner, Dec 22: once a set break was in, Line it up couldn't be found)
  // the Miracle Set is yours to pick: the app never fills it for you (owner, Dec 22: that's just Tonight without the mystery)
  // sets and encore are on by default (owner, Dec 28: so the set suggestions are there to find); one tappable text turns
  // them off (back to one set, order as shown) or on again
  const w = state.wish;
  const mine = w.noSets ? ['sets-on', 'Turn on sets and encore'] : ['shape-off', 'Turn off sets and encore'];
  const boys = w.items.length >= 2 ? '<button class="boys-link" data-action="shape-boys">Set it up like a real show</button>' : '';
  return `<div class="sets-links"><button class="boys-link" data-action="${mine[0]}">${mine[1]}</button>${boys}</div>`;
}
function shapeView() {
  return `<div class="lift-sheet shape-sheet" role="dialog" aria-label="Set break and encore">
    <button class="shape-x" data-action="shape-close" aria-label="Close">✕</button>
    <h2>Set break and encore</h2>
    <span class="after-rule"></span>
    <p>${esc(setTip())}</p>
    <button class="btn-play" data-action="shape-boys"><span>Set it up like a real show</span></button>
    ${state.wish.split ? '<button class="after-opt" data-action="shape-off">Take out the set break and encore</button>'
    : state.setsOpen ? '<button class="after-opt" data-action="shape-hide">Hide the set break and encore</button>'
    : '<button class="after-opt" data-action="shape-self">I\'ll place them myself</button>'}
  </div>`;
}
// never suggested for a set: not songs you'd pick (Drums, Space...) or parts of another (Sunshine Daydream)
const NOT_SUGGESTED = /^(drums|space|jam|tuning|rhythm devils|sunshine daydream|.*reprise.*|.*jam)$/i;
/** The songs played most often in set n (1, 2 or 3 = encore) in the years picked, not already in the set (owner, Dec 28). */
function setSuggestions(n) {
  const ys = new Set(wishYears());
  const have = new Set(state.wish.items.flatMap((x) => (x.date ? wishRun(x.date, x.srcPos).names : [x.name])));
  const count = new Map();
  for (const sh of setlists.list) {
    if (!ys.has(sh.day.slice(0, 4))) continue;
    for (const st of sh.sets) {
      const k = st.label === 'Encore' ? 3 : st.label === 'Set 1' ? 1 : 2;
      if (k !== n) continue;
      for (const nm of new Set(st.songs.map((x) => x.name))) count.set(nm, (count.get(nm) || 0) + 1);
    }
  }
  return [...count].filter(([nm]) => !NOT_SUGGESTED.test(nm) && !have.has(nm) && (songIndex.get(nm) || []).some(inYears))
    .sort((a, b) => b[1] - a[1]).slice(0, 8).map(([nm]) => nm);
}
/**
 * How many songs a real Set 1, Set 2 and encore held in the years picked (median per show, from setlists.json; songs only:
 * no Drums, Space, jams, tuning or reprises, as the Miracle Set doesn't suggest those). Owner, Dec 28: after each song added,
 * say how many more make a typical set, so you know when to start Set 2 and the encore. Null until the setlists are in.
 */
const setSizeCache = new Map();
function typicalSets() {
  if (!setlistsReady()) { loadSetlists().catch(() => {}); return null; }
  const ys = wishYears();
  const key = ys.join(',');
  if (setSizeCache.has(key)) return setSizeCache.get(key);
  const ysSet = new Set(ys);
  const per = { 1: [], 2: [], 3: [] };
  for (const sh of setlists.list) {
    if (!ysSet.has(sh.day.slice(0, 4)) || sh.sets.length < 2) continue;
    const n = { 1: 0, 2: 0, 3: 0 };
    for (const st of sh.sets) n[st.label === 'Encore' ? 3 : st.label === 'Set 1' ? 1 : 2] += st.songs.filter((x) => !NOT_SUGGESTED.test(x.name)).length;
    if (!n[1] || !n[2]) continue;
    for (const k of [1, 2, 3]) per[k].push(n[k]);
  }
  const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
  const out = per[1].length ? { 1: med(per[1]), 2: med(per[2]), 3: Math.max(1, med(per[3])) } : null;
  setSizeCache.set(key, out);
  return out;
}
/** Songs heard in each set of the Miracle Set (a segue run counts each of its songs). */
function wishSetCounts() {
  const c = { 1: 0, 2: 0, 3: 0 };
  for (const { x, set } of myOrder()) c[set] += (x.date ? wishRun(x.date, x.srcPos).names : [x.name]).filter((nm) => !NOT_SUGGESTED.test(nm)).length;
  return c;
}
/** The line after a song is added: how many more make a typical set, or that it's time for the next one. */
function setProgress(name, set) {
  // no year picked: freeform, no counting (owner, Dec 28)
  const t = state.wish.years.length ? typicalSets() : null;
  if (!t) return `${name} added to your Miracle Set`;
  const c = wishSetCounts();
  const yrs = state.wish.years.length ? ` in ${yearsLabel()}` : '';
  if (state.wish.noSets) {
    const night = t[1] + t[2] + t[3], have = c[1] + c[2] + c[3];
    return have < night ? `${name} added. ${night - have} more for a typical night${yrs}.` : `${name} added. That's a full night${yrs}.`;
  }
  const left = t[set] - c[set];
  const nextUp = set === 1 ? (c[2] ? '' : ' Time to start Set 2.') : set === 2 ? (c[3] ? '' : ' On to the encore.')
    : c[1] >= t[1] && c[2] >= t[2] ? ' Your night is complete.' : '';
  const nm = set === 3 ? 'encore' : SET_NAME[set];
  if (left > 0) return `${name} added. ${left} more for a typical ${nm}${yrs}.`;
  if (left === 0) return set === 3 ? `${name} added. That's the encore.${nextUp}` : `${name} added. That's a full ${nm}${yrs}.${nextUp}`;
  return `${name} added. ${c[set]} songs in ${set === 3 ? 'the encore' : nm} now (usually about ${t[set]}${yrs}).${set < 3 ? nextUp : ''}`;
}
function wishSetSug(n) {
  if (!setlistsReady()) {
    loadSetlists().then(() => state.view === 'wish' && render(), () => toast("Couldn't load the setlists. Check your connection."));
    return '<div class="w-sug"><p class="w-note">Loading the setlists…</p></div>';
  }
  const names = setSuggestions(n);
  return `<div class="w-sug"><p class="w-sug-head">Often played in ${SET_NAME[n]} in ${esc(yearsLabel())}</p>
    ${names.map((nm) => `<button class="w-sug-row" data-action="wish-sug-song" data-name="${esc(nm)}" aria-expanded="${state.wishSugSong === nm}"><span>${esc(nm)}</span><i>${state.wishSugSong === nm ? 'Close ⌃' : '+ Add'}</i></button>${state.wishSugSong === nm ? `<div class="w-change">${wishResults(nm)}</div>` : ''}`).join('')
      || '<p class="w-note">Nothing more to suggest here.</p>'}
    <button class="w-sug-close" data-action="wish-sug" data-set="${n}">Close ⌃</button></div>`;
}
/** Puts the set in an arranged order (real / year / all) as My order: songs reordered, each in its set. */
function lineUp(mode) {
  const w = state.wish;
  w.arrange = mode;
  w.nightSkip = 0;
  const a = wishArranged();
  w.arrange = 'added';
  if (!a.sets) return false;
  w.items = a.sets.flatMap((st) => st.rows.map((r) => ({ ...w.items[r.k], part: st.label === 'Encore' ? 3 : st.label === 'Set 2' ? 2 : 1 })));
  w.split = true;
  return a;
}
/** One button: the real night that played most of the songs when one played at least half; else each song where it
 * usually went (in the one year picked, or across the years). */
function boysLineUp() {
  const w = state.wish;
  state.wishUndo = JSON.stringify({ items: w.items, split: !!w.split });
  const real = lineUp('real');
  if (!(real && real.night && real.night.hit * 2 >= real.of)) {
    Object.assign(w, JSON.parse(state.wishUndo));
    const groups = new Set(wishYears().map((y) => groupOf(y)?.key || y));
    lineUp(groups.size === 1 ? 'year' : 'all');
  }
  saveWish(true);
  render();
  setTimeout(offerAfterLineUp, 700);
}

function wishView() {
  typicalSets(); // the setlists, so the first song added can say how many more make a set
  const head = `<header class="top tab-top"><div><div class="title-line"><h1 class="brand small">${state.stub || state.stubFinding ? 'You were there' : 'Miracle Set'}</h1><button class="round ghost-btn" data-action="settings" aria-label="About and settings">${icon('gear')}</button></div>
    <p class="tagline">${state.stub || state.stubFinding ? 'Your night, rebuilt song by song.' : 'Your songs, from the nights you choose'}</p></div></header>`;
  if (!songIndex || !loved || loved instanceof Promise) {
    Promise.all([loadSongIndex(), loadLoved()]).then(() => state.view === 'wish' && render(), () => toast("Couldn't load the songs. Check your connection."));
    return `${head}<p class="empty">Loading the songs…</p>`;
  }
  if (state.stubFinding) return head + stubFinder();
  if (state.stub) {
    if (!setlistsReady()) {
      loadSetlists().then(() => state.view === 'wish' && render(), () => toast("Couldn't load the setlists. Check your connection."));
      return `${head}<p class="empty">Loading your night…</p>`;
    }
    const v = stubView();
    if (v) return head + v;
  }
  const w = state.wish;
  const chips = yearButtons().map((e) => { const on = yearsOf(e.key).every((y) => w.years.includes(y)); return `<button class="w-chip ${on ? 'on' : ''}" data-action="wish-year" data-year="${e.key}" aria-pressed="${on}">${e.label}</button>`; }).join('')
    + `<button class="w-chip ${w.years.length ? '' : 'on'}" data-action="wish-year" data-year="all" aria-pressed="${!w.years.length}">All years</button>`
    + `<button class="w-chip w-betty ${w.betty ? 'on' : ''}" data-action="wish-betty" aria-pressed="${!!w.betty}">Betty board only</button>`;
  if (w.arrange && w.arrange !== 'added' && w.items.length >= 2) lineUp(w.arrange); // older sets: their arrangement, as My order
  const a = wishArranged();
  // the set's songs with a night (first 8): their openings fetched ahead, so Play (or a song's ▶) starts from memory
  // (owner, Dec 21: seamless start; the first song used to wait for the Archive)
  setTimeout(() => warmOpenings(w.items.filter((x) => x.date).slice(0, 8).map((x) => firstOpening(x.date, x.srcPos)).filter(Boolean)), 0);
  const setNo = (label) => (label === 'Encore' ? 3 : label === 'Set 2' ? 2 : 1);
  let rows;
  const showBars = !w.noSets;
  if (a.sets && !showBars) rows = a.sets.map((st) => `<p class="arr-set">${st.label}</p>${st.rows.map((r, j) => wishItemRow(w.items[r.k], r.k, j + 1, r.usual, setNo(st.label))).join('')}`).join('');
  else if (!showBars && w.items.length < 2) rows = w.items.map((x, i) => wishItemRow(x, i, i + 1)).join('');
  else { // My order: Set 2 and the encore are bars dragged like songs (owner, Dec 21); on by default since Dec 28
    const o = myOrder();
    // each set's name is tappable text: songs often played there (owner, Dec 28, mockup approved)
    const lab = (n) => `<button class="set-lab" data-action="wish-sug" data-set="${n}" aria-expanded="${state.wishSug === n}">${SET_NAME[n]}<span class="set-car">${state.wishSug === n ? '▴' : '▾'}</span></button>`;
    const sug = (n) => (state.wishSug === n ? wishSetSug(n) : '');
    const bar = (kind, n) => `<div class="w-item w-bar ${o.length >= 2 ? 'drag' : ''}" data-bar="${kind}">${o.length >= 2 ? `<span class="w-grip" aria-label="Drag ${SET_NAME[n]}" role="button">${GRIP}</span>` : ''}${lab(n)}</div>${sug(n)}`;
    rows = showBars ? `${o.length ? `<p class="w-hint w-set-tip">Tap a set for songs they often played there.${o.length >= 2 ? ' Drag ⠿ to move songs or the red lines.' : ''}</p>` : ''}<p class="arr-set">${lab(1)}</p>${sug(1)}`
      : '<p class="w-hint w-set-tip">Your order, your night. Drag ⠿ to move a song.</p>';
    const brk = () => bar('break', 2);
    const enc = () => bar('enc', 3);
    o.forEach((r, j) => {
      if (r.set >= 2 && (j === 0 || o[j - 1].set < 2)) rows += brk();
      if (r.set === 3 && (j === 0 || o[j - 1].set < 3)) rows += enc();
      rows += wishItemRow(r.x, r.k, j + 1);
    });
    if (showBars && !o.some((r) => r.set >= 2)) rows += brk();
    if (showBars && !o.some((r) => r.set === 3)) rows += enc();
  }
  return `${head}
  <button class="tk-line" data-action="stub-open">${TICKET}<span><b>You were there. Go again</b><small>Your night, rebuilt song by song.</small></span></button>
  <section class="card label paper wish">
    <div class="w-head"><span class="wcoin">${coin('wish', { gold: true })}</span><div><p class="eyebrow">Miracle set</p><h2 class="show-title w-title">${esc(wishName(wishEntry()))}${w.items.length ? `<button class="w-pencil" data-action="wish-name" aria-label="Name this Miracle Set">${PENCIL}</button>` : ''}</h2></div>${w.items.length ? `<button class="np-heart w-rose ${wishSaved() ? 'saved' : ''}" data-action="wish-save" aria-label="${wishSaved() ? 'Take this Miracle Set out of Saved' : 'Save this Miracle Set'}" aria-pressed="${wishSaved()}">${icon(wishSaved() ? 'roseFill' : 'rose')}</button>` : ''}</div>
    <p class="w-lab">Songs come from</p>
    <div class="w-chips">${chips}</div>
    ${w.betty ? `<p class="w-betty-note">Only nights on a Betty board · ${bettyNights()} nights, mostly 1977–78</p>` : ''}
    <p class="w-hint">Tap as many years as you like</p>
    <div class="sheet-head card-head w-set-head"><div class="set-label">${w.items.length ? `${w.items.length} song${w.items.length === 1 ? '' : 's'}` : 'No songs yet'}</div>${w.items.length ? '<button class="more" data-action="wish-clear">Clear</button>' : ''}</div>
    ${w.items.length ? '' : `<p class="w-note">${w.noSets ? 'Add a song below, like Morning Dew, to start your set.' : 'Tap a set for songs they often played there, or add one below.'}</p>`}${rows}
    <div class="w-add-row"><p class="w-lab w-add-lab">Add a song</p><button class="more w-nevermind" data-action="wish-nevermind"${state.wishQuery.trim() ? '' : ' hidden'}>Never mind</button></div>
    <input class="search w-search" type="search" placeholder="Song, then a date or venue" value="${esc(state.wishQuery)}" data-action="wish-search" aria-label="Find a song, then a date or venue" autocomplete="off">
    <div class="w-found">${state.wishQuery.trim() ? wishResults() : '<p class="w-note">Type Morning Dew for all its nights in your years, or Morning Dew 5/8/77 for that one.</p>'}</div>
    ${w.items.length ? `<div class="card-actions w-play"><button class="btn-play" data-action="wish-play">${icon('play')}<span>Play my Miracle Set</span></button></div>` : ''}
    ${setsLink()}
  </section>`;
}

// a song not played in the years picked says where it was (owner, Dec 23: Help on the Way and Bird Song "not a choice"
// in 1978; neither was played then), in the year buttons' own words (1975 and 1976 share one)
/** Nights on a Betty board across the years on the site (for the chip's note) */
function bettyNights() {
  return readyYears().reduce((n, y) => n + (eras[y]?.shows || []).filter((sh) => sh.rec?.betty).length, 0);
}
function elsewhereNote(f, exact) {
  const label = (y) => (y === '1975' || y === '1976' ? '1975–76' : y);
  const bb = state.wish.betty;
  const hits = [...songIndex.entries()].map(([n, v]) => [n, bb ? v.filter(isBettyV) : v]).filter(([n, v]) => v.length && (exact ? n === exact : fold(n).includes(f)))
    .sort(([a], [b]) => (fold(b).startsWith(f) - fold(a).startsWith(f)) || a.localeCompare(b)).slice(0, 3);
  if (!hits.length) return `<p class="w-note">${bb ? 'No Betty board of that song yet.' : `No song by that name on tape in ${yearsLabel()}.`}</p>`;
  return hits.map(([n, v]) => {
    const ys = [...new Set(v.map((x) => label(x.date.slice(0, 4))))].sort();
    const or = ys.length === 1 ? ys[0] : `${ys.slice(0, -1).join(', ')} or ${ys.at(-1)}`;
    if (bb) return `<p class="w-note">No Betty board of ${esc(n)} in ${yearsLabel()}. Catch one in ${or}.</p>`;
    return `<p class="w-note">No ${esc(n)} in ${yearsLabel()}. Catch it in ${or}.</p>`;
  }).join('');
}

/** What the search finds: songs by that name, or one song's nights (narrowed by a date, venue or city after it). */
function wishResults(only, closeK = null) {
  const q = (only || state.wishQuery).trim();
  if (!q) return '';
  let found = only ? { name: only, rest: [] } : wishParse(q);
  if (!found) {
    const f = fold(q);
    const hits = [...songIndex.entries()].map(([n, v]) => [n, v.filter(inYears)])
      .filter(([n, v]) => v.length && fold(n).includes(f))
      .sort(([a], [b]) => (fold(b).startsWith(f) - fold(a).startsWith(f)) || a.localeCompare(b));
    if (hits.length === 1) found = { name: hits[0][0], rest: [] };
    else {
      return `<div class="w-results">${hits.slice(0, 12).map(([n, v]) => `<button class="w-hit" data-action="wish-song" data-name="${esc(n)}"><b>${esc(n)}</b><small>${v.length} night${v.length === 1 ? '' : 's'}</small></button>`).join('')
        || elsewhereNote(f)}</div>`;
    }
  }
  const { name, rest } = found;
  const all = songIndex.get(name).filter(inYears);
  if (!all.length) return `<div class="w-results">${elsewhereNote(fold(name), name)}</div>`;
  const words = rest.map((r) => r.toLowerCase());
  const nights = words.length ? all.filter((v) => words.every((t) => nightText(v).includes(t))) : all;
  const fav = favourite(all);
  const inSet = state.wish.items.find((x) => x.name === name);
  const mark = (v) => inSet && inSet.date === v.date && inSet.srcPos === v.srcPos;
  // one line a night: date, venue, a red + (or "in set"); the first 7, then "Show all" (owner, Dec 21: "very cluttered")
  const row = (v) => {
    const sh = showByDate(v.date);
    const run = wishRun(v.date, v.srcPos).names;
    return `<button class="w-night ${mark(v) ? 'on' : ''}" data-action="wish-add" data-name="${esc(name)}" data-date="${v.date}" data-pos="${v.srcPos}" aria-pressed="${!!mark(v)}">
      <span class="d">${fmtDate(v.date)}</span><span class="v">${esc(shortVenue(sh.venue))}${!state.wish.betty && isBettyV(v) ? BETTY_TAG : ''}${run.length > 1 ? `<span class="w-run">${run.map(esc).join(' &gt; ')}</span>` : ''}</span><span class="a">${mark(v) ? 'in set' : '+'}</span></button>`;
  };
  // Show all means all (owner, Dec 29: it stopped at 60, so 6/15/76 Promised Land never showed among 193 nights)
  const cap = state.wishAllNights ? Infinity : words.length ? 60 : 7;
  const shown = nights.slice(0, cap);
  // both kinds always offered (owner, Dec 28: Estimated Prophet in 1977 showed only nights it stood alone, its first 7 by
  // date; the segues into Eyes came later in the year): the nights it came with its segues, then the nights on its own
  const isRun = (v) => wishRun(v.date, v.srcPos).names.length > 1;
  // each different pairing first (Estimated > Eyes, Estimated > He's Gone…), then the rest by date
  const seen = new Set();
  const runs0 = nights.filter(isRun);
  const firsts = runs0.filter((v) => { const k = wishRun(v.date, v.srcPos).names.join('>'); return !seen.has(k) && seen.add(k); });
  const runs = [...firsts, ...runs0.filter((v) => !firsts.includes(v))], singles = nights.filter((v) => !isRun(v));
  const both = !words.length && runs.length && singles.length;
  const each = state.wishAllNights ? Infinity : 4;
  const list = both
    ? `<p class="w-lab w-or">With its segues <small>${runs.length}</small></p>${runs.slice(0, each).map(row).join('')}
       <p class="w-lab w-or">On its own <small>${singles.length}</small></p>${singles.slice(0, each).map(row).join('')}
       ${!state.wishAllNights && (runs.length > each || singles.length > each) ? `<button class="w-all" data-action="wish-all-nights">Show all ${nights.length} nights</button>` : ''}`
    : null;
  const fsh = showByDate(fav.date);
  const bb = state.wish.betty;
  const anyOn = inSet && !inSet.date && !inSet.betty;
  const bettyN = bb ? 0 : all.filter(isBettyV).length; // the gold B row: a Betty board chosen each play (chip off)
  const bOn = inSet && !inSet.date && inSet.betty;
  return `<div class="w-results w-song">
    <div class="nm">${closeK == null ? esc(name) : `<button class="nm-close" data-action="wish-change" data-i="${closeK}" aria-label="Close the nights of ${esc(name)}">${esc(name)}&nbsp;<span class="nm-up">⌃</span></button>`} <small>${all.length} ${bb ? 'Betty ' : ''}night${all.length === 1 ? '' : 's'} · ${yearsLabel()}</small></div>
    ${words.length ? '' : `<div class="w-quick">
      <button class="w-q" data-action="wish-add" data-name="${esc(name)}" data-date="${fav.date}" data-pos="${fav.srcPos}"><i>★</i><span><b>The most played ${bb ? 'Betty ' : ''}night</b><small>${fmtDate(fav.date)} · ${esc(shortVenue(fsh.venue))}</small></span></button>
      <button class="w-q alt ${anyOn ? 'on' : ''}" data-action="wish-add" data-name="${esc(name)}" data-date=""><i>?</i><span><b>Choose one for me</b><small>${anyOn ? 'in your set · ' : ''}a different ${bb ? 'Betty board' : 'night'} each play</small></span></button>${bettyN ? `
      <button class="w-q betty ${bOn ? 'on' : ''}" data-action="wish-add" data-name="${esc(name)}" data-date="" data-betty="1"><i>B</i><span><b>A Betty board</b><small>${bOn ? 'in your set · ' : ''}${bettyN === 1 ? '1 night' : `${bettyN} nights · a different one each play`}</small></span></button>` : ''}</div>`}
    ${words.length ? '' : '<p class="w-lab w-or">Or pick the night</p>'}
    ${list ?? (shown.map(row).join('') || `<p class="w-note">No ${esc(name)} matches "${esc(rest.join(' '))}" in ${yearsLabel()}.</p>`)}
    ${list != null ? '' : nights.length > shown.length ? (cap === 7 ? `<button class="w-all" data-action="wish-all-nights">Show all ${nights.length} nights</button>` : `<p class="w-note">${nights.length - shown.length} more: type a date, venue or city after the song to find one.</p>`) : ''}
  </div>`;
}

const wishSnap = () => JSON.stringify(state.wish);
function wishAdd(name, date, srcPos, betty = false) {
  const w = state.wish;
  const snap = wishSnap();
  const item = { name, date: date || null, srcPos: date ? srcPos : null };
  if (!date && (betty || w.betty)) item.betty = true; // chosen each play among her boards
  if (date) { // the songs this one segued with that night come along; their own entries go
    const run = wishRun(date, srcPos).names.filter((n) => n !== name);
    w.items = w.items.filter((x) => !run.includes(x.name));
  }
  const i = w.items.findIndex((x) => x.name === name);
  if (i >= 0) w.items[i] = { ...item, part: w.items[i].part }; // marking another night swaps it (in the same set)
  else if (w.items.length >= MAX_WISH) return toast(`A Miracle Set holds up to ${MAX_WISH} songs.`);
  else {
    const part = state.wishSug;
    if (part) { // added from a set's suggestions: it goes at the end of that set
      if (!w.split && part !== 1) { w.items.forEach((x) => { x.part = 1; }); w.split = true; }
      if (w.split) item.part = part;
    }
    w.items.push(item);
  }
  state.wishSug = null; state.wishSugSong = null;
  state.wishChange = null; // a night picked under the song: the list closes, the set shows again
  saveWish();
  state.wishQuery = '';
  const setOf = !w.split ? 1 : item.part === 1 ? 1 : item.part === 3 ? 3 : 2;
  toast(i >= 0 ? `${name}: night changed` : setProgress(date ? runTitle(item) : name, setOf), 6000, snap);
  if (i < 0) offerAfterAdd(setOf, item);
  if (date) warm([[date, srcPos]]);
  render();
}

/** Hearted songs into the Miracle Set (owner, Dec 21), each from the night it was hearted; a song from a mystery night
 * not yet revealed stays out (its date would give the night away). */
/** Is this hearted song (this night) already in the Miracle Set? */
const inWish = (s) => state.wish.items.some((x) => x.date === s.date && x.srcPos === s.pos);
/** "+ Add to Miracle Set" on a hearted song (owner, Dec 21: hearts and the Miracle Set linked both ways). */
async function heartToWish(i, swap = false) {
  const s = state.savedSongs[i];
  if (!s || s.mystery) return;
  await Promise.all([loadSongIndex(), loadLoved()]);
  const name = s.name.split(' > ')[0];
  // already in the set (owner, Dec 23: no word of a duplicate): ask to swap in this night or keep the one there
  const k = wishDupOf(s);
  if (k >= 0 && !swap) { state.dup = { i, k }; overlay = 'dup'; return renderOverlay(); }
  if (k < 0 && state.wish.items.length >= MAX_WISH) return toast('Your Miracle Set is full.');
  wishAdd(name, s.date, s.pos);
}
/** The Miracle Set row that already has this saved song (any night) or a song of its segue run, else -1. */
function wishDupOf(s) {
  const name = s.name.split(' > ')[0];
  const run = wishRun(s.date, s.pos).names;
  return state.wish.items.findIndex((x) => x.name === name || run.includes(x.name) || (x.date && wishRun(x.date, x.srcPos).names.includes(name)));
}
/** "Loser is already in your Miracle Set": swap in the saved song's night, or keep the one there (owner, Dec 23). */
/**
 * Set-length offers on the Miracle Set (owner, Dec 28; Claude's picks 1A, 2A, 3A approved). With a year picked and sets on:
 * adding to Set 2 or the encore while the set before is 2+ songs short asks "Set 1 is a little light (5 of about 10). Want me
 * to round it out?"; adding to a full Set 1 asks "Set 1 looks good at 10. Move <song> to Set 2?"; after "Set it up like a real
 * show", a Set 1 2+ long asks to move the last few to Set 2, else a short Set 1 or Set 2 is offered a round out. Only on a yes
 * does anything change (rounding out adds that set's suggestions as Choose one for me songs); one Undo. "I'm good" / "Keep"
 * holds for that set until it loses songs (`state.setDeclined`); Clear forgets it.
 */
function setOfferCtx() {
  const w = state.wish;
  if (!w.years.length || w.noSets) return null;
  const t = typicalSets();
  return t ? { t, c: wishSetCounts() } : null;
}
const declined = (kind, set, count) => { const d = state.setDeclined?.[kind + set]; return d != null && count >= d; };
const rowSongs = (x) => (x.date ? wishRun(x.date, x.srcPos).names : [x.name]).filter((nm) => !NOT_SUGGESTED.test(nm)).length;
function fillAsk(set, lineup = false) {
  const g = setOfferCtx();
  if (!g || set > 2 || g.c[set] > g.t[set] - 2 || declined('fill', set, g.c[set])) return null;
  const names = setSuggestions(set).slice(0, g.t[set] - g.c[set]);
  return names.length ? { kind: 'fill', set, have: g.c[set], typ: g.t[set], names, lineup } : null;
}
/** A long Set 1: move its last few songs to open Set 2. */
function spillAsk(lineup) {
  const g = setOfferCtx();
  if (!g || g.c[1] < g.t[1] + 2 || declined('move', 1, g.c[1])) return null;
  const rows = myOrder().filter((o) => o.set === 1);
  const ks = [];
  let left = g.c[1];
  for (let r = rows.length - 1; r > 0 && left > g.t[1]; r--) { ks.unshift(rows[r].k); left -= rowSongs(rows[r].x); }
  return ks.length ? { kind: 'move', set: 1, have: g.c[1], typ: g.t[1], ks, songs: g.c[1] - left, lineup, spill: true } : null;
}
/** Tapping Set 2 or the encore (owner, Dec 28: the offer comes right then, not after the next song): a long Set 1 (for Set 2),
 * else the nearest set before it that's short. */
function offerOnSetTap(n) {
  if (overlay || n < 2) return;
  let ask = n === 2 ? spillAsk(false) : null;
  for (let k = n - 1; !ask && k >= 1; k--) ask = fillAsk(k);
  if (ask) showSetAsk(ask);
}
/** After a song is added to Set 1 that was already full: move it to Set 2? (Set 2 and the encore ask when their name is tapped.) */
function offerAfterAdd(setOf, item) {
  if (overlay) return;
  let ask = null;
  if (setOf === 1) {
    const g = setOfferCtx();
    const k = state.wish.items.indexOf(item);
    const before = g && k >= 0 ? g.c[1] - rowSongs(item) : 0;
    if (g && k >= 0 && before >= g.t[1] && !declined('move', 1, g.c[1])) ask = { kind: 'move', set: 1, have: before, typ: g.t[1], ks: [k], name: runTitle(item) };
  }
  if (ask) showSetAsk(ask);
}
/** After "Set it up like a real show". */
function offerAfterLineUp() {
  if (overlay) return;
  const g = setOfferCtx();
  if (!g || !state.wish.split) return;
  const ask = spillAsk(true) || fillAsk(1, true) || fillAsk(2, true);
  if (ask) showSetAsk(ask);
}
function showSetAsk(ask) {
  state.setAsk = ask;
  overlay = 'fill';
  renderOverlay();
}
function fillView() {
  const a = state.setAsk;
  if (!a) return '';
  const nm = `Set ${a.set}`;
  const opt = (action, title, sub) => `<button class="hearts-opt" data-action="${action}"><b>${title}</b><small>${sub}</small></button>`;
  let head, yes, no;
  if (a.kind === 'fill') {
    head = a.lineup ? `Lined up like a real show. ${nm}'s a little light, though (${a.have} of about ${a.typ}). Want me to round it out?`
      : `${nm} is a little light (${a.have} of about ${a.typ}). Want me to round it out?`;
    yes = opt('set-ask-yes', 'Round it out', `${a.names.length} song${a.names.length === 1 ? '' : 's'} they often played in ${nm} in ${esc(yearsLabel())}, nights picked for you`);
    no = opt('set-ask-no', "I'm good", 'Leave it as it is');
  } else if (a.spill) {
    head = `${a.lineup ? 'Lined up like a real show. ' : ''}${nm}'s a long one (${a.have} of about ${a.typ}). Move the last few to Set 2?`;
    yes = opt('set-ask-yes', `Move ${a.songs} to Set 2`, 'They open Set 2');
    no = opt('set-ask-no', 'Keep it long', 'Leave it as it is');
  } else {
    head = `${nm} looks good at ${a.have}. Move ${esc(a.name)} to Set 2?`;
    yes = opt('set-ask-yes', 'Move it to Set 2', 'It opens Set 2');
    no = opt('set-ask-no', 'Keep it in Set 1', 'Leave it as it is');
  }
  return `<div class="lift-sheet hearts-sheet" role="dialog" aria-label="${esc(nm)}">
    <h2>${head}</h2>
    <span class="after-rule"></span>
    ${yes}
    ${no}
  </div>`;
}
function setAskNo() {
  const a = state.setAsk;
  state.setAsk = null;
  overlay = null;
  renderOverlay();
  if (!a) return;
  const g = setOfferCtx();
  (state.setDeclined ||= {})[a.kind + a.set] = g ? g.c[a.set] : 0;
}
function setAskYes() {
  const a = state.setAsk;
  state.setAsk = null;
  overlay = null;
  renderOverlay();
  if (!a) return;
  const w = state.wish;
  const snap = wishSnap();
  if (a.kind === 'fill') {
    const add = a.names.slice(0, Math.max(0, MAX_WISH - w.items.length));
    if (!w.split) { w.items.forEach((x) => { x.part = 1; }); w.split = true; }
    for (const name of add) w.items.push({ name, date: null, srcPos: null, part: a.set });
    saveWish();
    render();
    return toast(`Added ${add.length} song${add.length === 1 ? '' : 's'} to Set ${a.set}`, 6000, snap);
  }
  // move: those rows open Set 2, in their order
  if (!w.split) { w.items.forEach((x) => { x.part = 1; }); w.split = true; }
  const moving = a.ks.map((k) => w.items[k]).filter(Boolean);
  for (const x of moving) x.part = 2;
  const order = myOrder().map((o) => o.x).filter((x) => !moving.includes(x));
  const at = order.findIndex((x) => x.part !== 1);
  order.splice(at < 0 ? order.length : at, 0, ...moving);
  w.items = order;
  saveWish();
  render();
  toast(moving.length === 1 && a.name ? `${a.name} opens Set 2` : `Moved ${a.songs || moving.length} songs to Set 2`, 6000, snap);
}
function dupView() {
  const { i, k } = state.dup || {};
  const s = state.savedSongs[i], x = state.wish.items[k];
  if (!s || !x) return '';
  const name = s.name.split(' > ')[0];
  const where = x.name === name ? (x.date ? `The one in your set is from ${fmtDate(x.date)}.` : 'In your set the app picks its night.') : `It comes with ${esc(x.name)} from ${fmtDate(x.date)} in your set.`;
  const opt = (action, title, sub) => `<button class="hearts-opt" data-action="${action}"><b>${title}</b><small>${sub}</small></button>`;
  return `<div class="lift-sheet hearts-sheet" role="dialog" aria-label="Already in your Miracle Set">
    <h2>${esc(name)} is already in your Miracle Set</h2>
    <span class="after-rule"></span>
    <p>${where}</p>
    ${opt('dup-swap', `Swap in ${fmtDate(s.date)}`, 'It takes the place of the one you have')}
    ${opt('dup-keep', 'Keep the one you have', 'Nothing changes')}
  </div>`;
}

/**
 * Where saved songs go (owner, Dec 23: "Make a Miracle Set from my N songs" added them to a set they had saved the way they
 * liked it): a half sheet with two matching buttons, add to the set (the one playing, or the one on the Miracle Set page)
 * or make a new Miracle Set. No Not now button (owner): a tap outside closes it. An empty set needs no question.
 */
function heartsView() {
  const w = state.wish;
  const playing = isWish() && !state.ghost.detached;
  const one = state.savedSongs[state.heartsOne];
  const n = state.savedSongs.length;
  const ys = w.years.length ? w.years.join(', ') : 'all years';
  const opt = (action, title, sub) => `<button class="hearts-opt" data-action="${action}"><b>${title}</b><small>${sub}</small></button>`;
  const head = one ? esc(one.name.split(' > ')[0]) : `Your ${n} saved songs`;
  return `<div class="lift-sheet hearts-sheet" role="dialog" aria-label="${head}">
    <h2>${head}</h2>
    <span class="after-rule"></span>
    <p>Where should ${one ? 'it' : 'they'} go?</p>
    ${opt('hearts-add', playing ? "Add to the set that's playing" : 'Add to my Miracle Set', `Miracle Set · ${ys} · ${w.items.length} song${w.items.length === 1 ? '' : 's'} · added at the end`)}
    ${opt('hearts-new', 'Make a new Miracle Set', 'Your other sets stay in Saved, just as they are')}
  </div>`;
}
/** A new Miracle Set from the saved songs: the set on the page goes into Saved first if it isn't there; one playing plays on. */
function heartsNew(only = null) {
  const w = state.wish;
  const snap = wishSnap();
  let kept = false;
  if (w.items.length && !wishSaved()) { toggleWishSave(); kept = true; }
  if (state.ghost?.wish) state.ghost.detached = true;
  w.items = [];
  w.split = false;
  delete w.savedId;
  w.fresh = true; // its first Play gets the coin, like any new set
  state.wishUndo = null;
  return wishFromHearts(kept ? ' · your other set is in Saved too' : '', true, only, snap);
}
async function wishFromHearts(more = '', fresh = false, only = null, snap = wishSnap()) {
  await Promise.all([loadSongIndex(), loadLoved()]);
  const w = state.wish;
  let added = 0, hiddenN = 0, dupN = 0;
  for (const s of only != null ? [state.savedSongs[only]].filter(Boolean) : state.savedSongs) {
    if (s.mystery) { hiddenN++; continue; }
    const name = s.name.split(' > ')[0];
    const run = wishRun(s.date, s.pos).names;
    if (w.items.some((x) => x.name === name || (x.date && wishRun(x.date, x.srcPos).names.some((n) => run.includes(n))))) { dupN++; continue; }
    if (w.items.length >= MAX_WISH) break;
    w.items.push({ name, date: s.date, srcPos: s.pos });
    added++;
  }
  saveWish();
  go('wish');
  window.scrollTo(0, 0);
  toast(`${fresh ? `A new Miracle Set with ${added} saved song${added === 1 ? '' : 's'}` : `${added} saved song${added === 1 ? '' : 's'} added`}${dupN ? ` · ${dupN} already in your set` : ''}${more}${hiddenN ? ` · ${hiddenN} from a mystery night stay${hiddenN === 1 ? 's' : ''} out until it's revealed` : ''}`, 5000, snap);
}

/** Play the Miracle Set: "Choose one for me" songs get a night now (best sound in the years picked, at random). */
/** The night a Miracle Set song plays from: the one picked, or while the set plays, the one "Choose one for me" gave it. */
function wishNight(x, k) {
  if (!x) return null;
  if (x.date) return { date: x.date, srcPos: x.srcPos };
  const it = isWish() ? state.ghost.items.find((g) => g.wishK === k && g.date) : state.wishBack?.given.get(x.name);
  return it ? { date: it.date, srcPos: it.srcPos } : null;
}
const curItem = () => state.ghost?.items[curEntry()?.items[0]];
/** Leaving the Miracle Set for a song's whole night: remember the way back (the song to return to, the nights given). */
function keepWishBack(k) {
  const given = new Map(state.wishBack?.given || []);
  if (isWish()) for (const it of state.ghost.items) if (!given.has(it.name)) given.set(it.name, { date: it.date, srcPos: it.srcPos });
  state.wishBack = { k: k ?? null, given };
}

async function playWish(startK = null, keep = null) {
  if (!state.wish.items.length) return;
  await loadSongIndex();
  // while it plays, "Choose one for me" songs keep the nights they were given (also after a song's whole night)
  const given = new Map(keep || []);
  if (isWish()) for (const it of state.ghost.items) if (!given.has(it.name)) given.set(it.name, { date: it.date, srcPos: it.srcPos });
  const list = wishList(given);
  if (!list.length) return;
  // ▶ on a song of the Miracle Set page (owner, Dec 21): play from that song, and stay on the page
  const start = startK == null ? 0 : Math.max(0, list.findIndex((x) => x.wishK === startK));
  return startVersions([], list, 0, { title: 'Miracle Set', sub: `${list.length} songs, each from the night you chose` }, {}, wishMaker(list),
    { startItem: start, stay: startK != null });
}

/** The Miracle Set as songs to play, in its order, each with its segue run; `given`: nights already chosen for "Choose one for me" songs. */
function wishList(given = new Map()) {
  const w = state.wish;
  const rng = makeRng();
  const a = wishArranged();
  const order = a.sets ? a.sets.flatMap((st) => st.rows.map((r) => ({ x: w.items[r.k], k: r.k, label: st.label })))
    : w.items.length < 2 ? w.items.map((x, k) => ({ x, k, label: 'Your Miracle Set' }))
    : myOrder().map(({ x, k, set }) => ({ x, k, label: w.split ? SET_NAME[set] : 'Your Miracle Set' }));
  // a "Choose one for me" song takes a night whose segue run doesn't bring in another song of the set, or one already
  // heard (owner, Dec 22: Not Fade Away and Black Peter each came with 10/6/77's NFA > Black Peter > NFA, twice)
  const others = new Set(order.map(({ x }) => fold(x.name)));
  const main = order.filter((o) => o.label !== 'Encore');
  const closerK = (main.length > 1 ? main[main.length - 1] : null)?.k;
  // the last song of Set 1 when Set 2 follows (owner, Dec 29): from a night it closed Set 1, so the set-break talk on its
  // tape ("we're going to take a short break") is true to the setlist and plays out
  const s1 = order.filter((o) => o.label === 'Set 1');
  const breakK = s1.length && order.some((o) => o.label === 'Set 2') ? s1[s1.length - 1].k : null;
  const heard = new Set();
  const list = order.map(({ x, k: wishK, label }) => {
    let out;
    if (x.date) out = { ...x, wishK, label };
    else if (given.has(x.name)) out = { name: x.name, ...given.get(x.name), wishK, label };
    else {
      const all = (songIndex.get(x.name) || []).filter(inYears);
      const bvs = x.betty ? all.filter(isBettyV) : all;
      const vs = bvs.length ? bvs : all; // a Betty board each play (none left in the years picked: any night)
      if (!vs.length) return null;
      const me = fold(x.name);
      if (heard.has(me)) return null; // already played in another song's segue run
      const clean = vs.filter((u) => wishRun(u.date, u.srcPos).names.every((n) => fold(n) === me || !(others.has(fold(n)) || heard.has(fold(n)))));
      // else at least no song heard already
      const fresh = vs.filter((u) => wishRun(u.date, u.srcPos).names.every((n) => fold(n) === me || !heard.has(fold(n))));
      const pool = clean.length ? clean : fresh.length ? fresh : vs;
      const best = Math.min(...pool.map((v) => v.grade));
      const top = pool.filter((u) => u.grade === best);
      // the night's role, after best sound (owner, Dec 29: a Playing In The Band that closed Set 1 brought "we're going to
      // take a short break" into the middle of a set): the show's opener from a night it opened, the last song before the
      // encore from a night it closed Set 2, anything else from a night where it didn't end a set
      const want = order[0].k === wishK ? 'open' : wishK === closerK ? 'close' : wishK === breakK ? 'break' : 'mid';
      const fit = top.filter((u) => nightRole(u.date, u.srcPos, want));
      // a set closer often ends a long segue run (Estimated > Eyes > St. Stephen > Sugar Magnolia): short runs first, so
      // one song picked doesn't bring in five
      const short = fit.filter((u) => wishRun(u.date, u.srcPos).names.length <= 2);
      const v = weighNights(bestAud(short.length ? short : fit.length ? fit : top), rng);
      out = { name: x.name, date: v.date, srcPos: v.srcPos, wishK, label };
    }
    for (const n of wishRun(out.date, out.srcPos).names) heard.add(fold(n));
    return out;
  }).filter(Boolean);
  // a song already heard in an earlier song's run isn't played again at the start of another's (China Cat > Rider, when
  // both are in the set and no night has Rider without China Cat); a night's own reprise (NFA > ... > NFA) stays
  const played = new Map(); // song -> the Miracle Set row that played it
  return list.flatMap((x) => {
    const r = wishRun(x.date, x.srcPos);
    const out = r.names.map((name, k) => ({ name, date: x.date, srcPos: r.first + k, wishK: x.wishK, label: x.label }))
      .filter((y) => !played.has(fold(y.name)) || played.get(fold(y.name)) === x.wishK);
    out.forEach((y) => played.set(fold(y.name), x.wishK));
    return out;
  });
}
function wishMaker(list) {
  return (era) => ({
    era: era.era, template: list[0].date, seed: 0, original: true, versions: true, wish: true, song: wishName(wishEntry()),
    items: list.map((x, k) => {
      const nx = list[k + 1];
      // two songs in a row from one night that segued there play as the tape does
      const segue = !!(nx && nx.date === x.date && nx.srcPos === x.srcPos + 1 && showByDate(x.date)?.flat[x.srcPos]?.segue);
      return { name: x.name, setLabel: x.label, segue: segue && nx.label === x.label, kind: 'own', date: x.date, srcPos: x.srcPos, wishK: x.wishK };
    }),
  });
}

// ------------------------------------------------------------- Ticket Stub ---
// (owner's design, Dec 22): "You were there. Go again" on the Miracle Set page. Type a show you went to, any year
// 1965-95 (every setlist, text only: public/data/setlists.json by scripts/build_setlists.py); its stub and setlist show,
// each song from another night in our years: the best-sounding recording, then the night listeners play most, each
// night once (a segue keeps its partner from the same night). Never the night itself (keeps our lane; Relisten has it).
// A song not in our years yet reads so in blue, and the night doesn't play ("Sound check's running long") until all are.
const LS_STUBS = 'estimated-setlist:stubs';
state.stubs = load(LS_STUBS, []); // [{ date, venue, city, state, songs, savedAt }]
state.stub = null; // the date of the stub open on the Miracle Set page
state.stubFinding = false; // typing which show, on the Miracle Set page
state.stubQuery = '';
let setlists = null;
const loadSetlists = () => setlists || (setlists = fetch(`data/setlists.json${typeof __BUILD__ === 'undefined' ? '' : `?v=${__BUILD__}`}`)
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error('setlists'))))
  .then((j) => {
    // two shows on one day (early and late) have keys like 1968-03-08-0; `day` is the date itself
    const list = j.shows.map(([date, venue, city, st, sets]) => ({ date, day: date.slice(0, 10), venue, city, state: st,
      sets: sets.map(([label, cs]) => ({ label, songs: cs.map((c) => ({ name: j.songs[c >> 1], segue: !!(c & 1) })) })) }));
    return (setlists = { list, byDate: new Map(list.map((s) => [s.date, s])) });
  })
  .catch((e) => { setlists = null; throw e; }));
const setlistsReady = () => setlists && !(setlists instanceof Promise);
const TICKET = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z"/><path d="M15 7v10" stroke-dasharray="1.6 1.8"/></svg>';

const stubPickCache = new Map();
/** The stub's songs in order, each { name, segue, label, pick: { date, srcPos } or null when not in our years yet }. */
/** One of these nights (all the same sound), weighed like the engine's picks: crowd before the song, how loved (pickWeight). */
/** The best audience tape when the song must come from one (engine.js bestAudience; owner, Dec 28). */
const bestAud = (vs) => {
  const ok = vs.filter((v) => showByDate(v.date));
  if (ok.length < 2) return vs;
  const rated = Object.values(eras).find((e) => e?.rated)?.rated;
  return bestAudience(ok, (v) => showByDate(v.date), (v) => v.srcPos, rated);
};
function weighNights(vs, rng = makeRng(Math.floor(Math.random() * 1e9))) {
  const lv = loved instanceof Promise ? null : loved;
  return rng.weighted(vs, (v) => { const sh = showByDate(v.date); const e = eras[v.date.slice(0, 4)];
    return sh ? pickWeight(sh, v.srcPos, e?.trims, { loved: lv, rated: e?.rated, recent: heardNights, tourW: e?.tourW }) : 1; });
}
function stubPicks(sh) {
  if (stubPickCache.has(sh.date)) return stubPickCache.get(sh.date);
  const used = new Set();
  let prev = null;
  const rows = sh.sets.flatMap((st) => st.songs.map((sg) => ({ ...sg, label: st.label }))).map((sg) => {
    // never the show itself, except a song played on no other night we have (a one-off like 3/25/72's How Sweet It Is)
    const all = songIndex.get(sg.name) || [];
    const others = all.filter((v) => v.date !== sh.day);
    const vs = others.length ? others : all;
    // after a segue, the partner from the same night when it was played there too (Scarlet > Fire)
    let pick = prev?.segue && prev.pick ? vs.find((v) => v.date === prev.pick.date && v.srcPos === prev.pick.srcPos + 1) || null : null;
    if (!pick && vs.length) {
      const fresh = vs.filter((v) => !used.has(v.date));
      const pool = fresh.length ? fresh : vs;
      // best sound, then any night of it at random (owner, Dec 26: no choosing; a new deal each time the stub opens)
      const best = Math.min(...pool.map((v) => v.grade));
      pick = weighNights(bestAud(pool.filter((v) => v.grade === best)));
    }
    if (pick) used.add(pick.date);
    return (prev = { ...sg, pick: pick && { date: pick.date, srcPos: pick.srcPos } });
  });
  stubPickCache.set(sh.date, rows);
  return rows;
}

let ourSongs = null;
const playedInOurYears = (name) => (ourSongs ||= new Set(readyYears().flatMap((y) => eras[y]?.shows.flatMap((sh) => sh.flat.map((f) => f.name)) || []))).has(name);
const nightDots = (iso) => { const [y, m, d] = iso.split('-'); return `${+m}·${+d}·${y.slice(2)}`; };
function stubTicket(sh, n) {
  const labels = sh.sets.map((st) => st.label).join(' · ');
  return `<div class="stub stub-real" role="button" tabindex="0" data-action="stub-real" aria-label="Ticket stub: ${esc(fmtDate(sh.day))}, ${esc(sh.venue)}. Tap to hear the real show">
    <div class="stub-main"><p class="stub-k">You were there</p><p class="stub-d">${nightDots(sh.day)}</p>
    <p class="stub-v">${esc(sh.venue)}</p><p class="stub-c">${esc(place(sh))}</p>
    <div class="stub-row"><span>${labels}</span><span>${n} songs</span></div></div>
    <div class="stub-side"><span>Admit one</span></div>
    <div class="stub-ga"><p class="stub-srs"><span>Sec</span><span>Row</span><span>Seat</span></p><p class="stub-adm">General admission</p></div></div>`;
}

/** The ticket's own night, when we have its recording (1972-78, the years on the site): it plays here, else on Relisten. */
const stubOurs = (sh) => readyYears().includes(sh.day.slice(0, 4)) && !!showByDate(sh.day)?.rec;
function stubView() {
  const sh = setlists.byDate.get(state.stub);
  if (!sh) { state.stub = null; return null; }
  const rows = stubPicks(sh);
  const ready = rows.length && rows.every((r) => r.pick);
  const kept = state.stubs.some((s) => s.date === sh.date);
  const keep = `<button class="save-show reshuffle-btn stub-keep ${kept ? 'on' : ''}" data-action="stub-save" aria-pressed="${kept}">${kept ? 'Kept in Saved ✓' : 'Keep my stub in Saved'}</button>`;
  if (ready) setTimeout(() => warmOpenings([firstOpening(rows[0].pick.date, rows[0].pick.srcPos)].filter(Boolean)), 0);
  const sets = sh.sets.map((st, i) => {
    const before = sh.sets.slice(0, i).reduce((t, x) => t + x.songs.length, 0);
    return `<p class="stub-set">${esc(st.label)}</p>${rows.slice(before, before + st.songs.length).map((r, j) => {
      const v = r.pick && showByDate(r.pick.date);
      // played in our years but with no clean recording (a cut-off tape): said so, not "not in our years"
      const why = playedInOurYears(r.name) ? 'no clean recording yet' : 'not in our years yet';
      return `<div class="stub-song">${r.pick && ready ? `<button class="stub-tap" data-action="stub-play" data-k="${before + j}"><b>${esc(r.name)}${r.segue ? ' &gt;' : ''}</b></button>` : `<b>${esc(r.name)}${r.segue ? ' &gt;' : ''}</b>`}<small class="${r.pick ? '' : 'late'}">${r.pick ? `from ${fmtDate(r.pick.date)} · ${esc(v ? shortVenue(v.venue) : '')}` : why}</small>${r.pick ? `<span class="w-links"><button class="w-night-link" data-action="stub-whole" data-k="${before + j}">Full show ›</button></span>` : ''}</div>`;
    }).join('')}`;
  }).join('');
  return `<button class="stub-back" data-action="stub-close">‹ My Miracle Set</button>
  <section class="card label paper wish stub-card">
    ${stubTicket(sh, rows.length)}
    <p class="stub-hint">${stubOurs(sh) ? 'Tap the ticket to hear the real show' : 'Tap the ticket to hear the real show on Relisten ↗'}</p>
    ${ready ? `<button class="btn-play stub-play" data-action="stub-play">${icon('play')}<span>Play my night, rebuilt</span></button><div class="stub-keep-row">${keep}</div>`
    : `<div class="soon"><p class="soon-h">Sound check's running long</p><p>A few songs from your night aren't ready yet. We'll play it start to finish once they are.</p>${keep}</div>`}
    ${sets}
  </section>`;
}

/**
 * Finding your show: on the Miracle Set page itself, not a sheet (owner, Dec 22: a sheet at the bottom sat under the
 * iPhone keyboard). The box lifts to the top while typing (liftSearch, its label with it), matches below it.
 */
function stubFinder() {
  return `<button class="stub-back" data-action="stub-close">‹ My Miracle Set</button>
  <section class="card label paper wish stub-card">
    <p class="eyebrow">Ticket Stub</p>
    <h2 class="show-title stub-find-title">Which show were you at?</h2>
    <p class="w-hint">Type its date or the venue, any year from 1965 to 1995.</p>
    <p class="w-lab">Your show</p>
    <input class="search w-search stub-search" type="search" placeholder="Like 7/7/89 or Winterland" value="${esc(state.stubQuery)}" data-action="stub-search" aria-label="A date or venue" autocomplete="off">
    <div class="stub-found">${stubResults()}</div>
  </section>`;
}
const fullYear = (y) => (y.length === 2 ? `19${y}` : y);
const pad2 = (n) => String(n).padStart(2, '0');
const dayNo = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
/** Shows for what was typed, and whether the first is the exact date. */
function stubFind(q) {
  const L = setlists.list;
  let m = q.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/); // m/d/yy: below, with a few days' grace
  if (m) {
    const iso = m[1].length === 4 ? `${m[1]}-${pad2(m[2])}-${pad2(m[3])}` : `${fullYear(m[3])}-${pad2(m[1])}-${pad2(m[2])}`;
    const exact = L.filter((s) => s.day === iso);
    const near = L.filter((s) => s.day !== iso).map((s) => [Math.abs(dayNo(s.day) - dayNo(iso)), s]).sort((a, b) => a[0] - b[0])
      .slice(0, exact.length ? 2 : 3).map((x) => x[1]).sort((a, b) => (a.date < b.date ? -1 : 1));
    return { hits: [...exact, ...near], exact: exact.length };
  }
  m = q.match(/^(\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m && +m[2] > 31) { const pre = `${fullYear(m[2])}-${pad2(m[1])}`; return { hits: L.filter((s) => s.date.startsWith(pre)) }; }
  // a date still being typed (owner, Dec 27: "7" listed January): the month first, then a few days either side of the day,
  // then only the years that fit what's typed of the year
  m = q.match(/^(\d{1,2})(?:[/.-](\d{1,2})?(?:[/.-](\d{1,4})?)?)?$/);
  if (m && +m[1] >= 1 && +m[1] <= 12 && !(m[2] == null && /^\d{2}$/.test(m[1]) && q.length === 2 && +m[1] > 12)) {
    const mo = +m[1], day = m[2] ? +m[2] : null, yr = m[3] || '';
    const yearOk = (y) => !yr || (yr.length === 1 ? yr === '1' || y[2] === yr : yr.length === 2 && yr !== '19' ? y === `19${yr}` : y.startsWith(yr.length === 2 ? '19' : yr));
    const inYears = L.filter((s) => yearOk(s.day.slice(0, 4)));
    if (day == null || day < 1) return { hits: inYears.filter((s) => +s.day.slice(5, 7) === mo).slice(0, 80) };
    const off = (s) => Math.abs(dayNo(s.day) - dayNo(`${s.day.slice(0, 4)}-${pad2(mo)}-${pad2(day)}`));
    const GRACE = 3;
    const near = inYears.filter((s) => off(s) <= GRACE);
    const full = yr.length === 4 || (yr.length === 2 && yr !== '19');
    const exact = full ? near.filter((s) => off(s) === 0) : [];
    let rest = near.filter((s) => !exact.includes(s));
    if (full && !near.length) rest = inYears.map((s) => [off(s), s]).sort((x, y) => x[0] - y[0]).slice(0, 3).map((x) => x[1]);
    rest.sort((x, y) => (x.date < y.date ? -1 : 1));
    return { hits: [...exact, ...rest].slice(0, 80), exact: exact.length };
  }
  m = q.match(/^(19)?(\d{2})$/);
  if (m) return { hits: L.filter((s) => s.date.startsWith(`19${m[2]}`)).slice(0, 120) };
  const words = fold(q).split(/\s+/).filter(Boolean);
  return { hits: L.filter((s) => { const t = fold(`${s.venue} ${s.city} ${s.state} ${s.date.slice(0, 4)} ${s.date.slice(2, 4)}`); return words.every((w) => t.includes(w)); }).slice(0, 60) };
}
function stubResults() {
  if (!setlistsReady()) return '<p class="w-note">Loading the setlists…</p>';
  const q = state.stubQuery.trim();
  if (!q) return '';
  const { hits, exact } = stubFind(q);
  if (!hits.length) return `<p class="w-note">No show found for “${esc(q)}”. Try a date like 7/7/89, or a venue or city.</p>`;
  return hits.map((s, i) => `<button class="stub-hit" data-action="stub-pick" data-date="${s.date}"><span class="dd">${fmtDate(s.day)}</span><span class="vv">${esc(s.venue)}, ${esc(place(s))}</span>${i < exact ? '<span class="pl">This one</span>' : ''}</button>`).join('');
}

async function playStub(startItem = 0) {
  const sh = setlists.byDate.get(state.stub);
  const rows = sh && stubPicks(sh);
  if (!rows || !rows.every((r) => r.pick)) return;
  const list = rows.map((r) => ({ name: r.name, date: r.pick.date, srcPos: r.pick.srcPos, label: r.label }));
  const make = wishMaker(list);
  return startVersions([], list, 0, { title: 'Ticket Stub', sub: `${fmtDate(sh.day)} ${shortVenue(sh.venue)}, rebuilt song by song` },
    { stub: sh.date }, (era) => ({ ...make(era), wish: false, song: 'Ticket Stub' }), { startItem });
}
function toggleStub() {
  const sh = setlists.byDate.get(state.stub);
  const i = state.stubs.findIndex((s) => s.date === sh.date);
  if (i >= 0) state.stubs.splice(i, 1);
  else state.stubs.unshift({ date: sh.date, venue: sh.venue, city: sh.city, state: sh.state, songs: sh.sets.reduce((t, x) => t + x.songs.length, 0), savedAt: Date.now() });
  localStorage.setItem(LS_STUBS, JSON.stringify(state.stubs));
}

// ------------------------------------------------------------------ Shuffle ---
// (owner, Dec 21; replaced the Songs tab): one tap and it plays, without end. A real night's running order, every song
// from another night near it in time (shuffleOrder in engine.js). "Through the years" starts at one end and moves a few
// nights per song toward the other (about 8 hours a pass, then back); or it stays in one year. No setlist: a card with
// the song, its date and venue. Plays like a Miracle Set (Same song machinery: `versions`, blends between nights).
const LS_SHUFFLE = 'estimated-setlist:shuffle';
state.shuffleMode = load(LS_SHUFFLE, 'up'); // 'up' (oldest first), 'down', or a year chip's key
state.shuffleSetup = false; // the start screen while Shuffle plays ("Change")
// Complete shows and Betty boards only (owner, Dec 30): whole real nights back to back at random; only nights on her boards
const LS_SHUF_WHOLE = 'estimated-setlist:shuffle-whole';
const LS_SHUF_BETTY = 'estimated-setlist:shuffle-betty';
// On Tour opens on Shuffle each time the app starts (owner, Dec 31); Complete shows is one tap away
state.shufWhole = false;
state.shufBetty = load(LS_SHUF_BETTY, false);
/** Betty boards only is offered where she has enough nights: 1977, 1978, or through the years. */
// Betty boards only works where she has enough nights: 1977 (13) and 1978 (12). Elsewhere (Through the years, 1972-76)
// the pick plays every night, the choice stays remembered for 1977 and 1978, and a message says so (owner's pick 1, Dec 31)
const bettyOk = (mode) => mode === '1977' || mode === '1978';
const bettyNote = (mode) => (mode === 'up' || mode === 'down'
  ? "Betty's boards are mostly from 1977 and 1978, so Betty boards only is off for Through the years. It's back on in 1977 and 1978."
  : `No Betty boards from ${shuffleLabel(mode)}, so Betty boards only is off for now. It's back on in 1977 and 1978.`);
/** The tour's two switches as the tour will use them (Betty only where offered). */
// a tour is picked only for complete shows (owner, Dec 30: "if a user chooses to play complete show... then they can pick the tour")
// Pick a tour for both Shuffle and Complete shows (owner, Dec 31)
const shufOpts = (mode, whole = state.shufWhole, betty = state.shufBetty, tour = state.shufTour) => ({ shufWhole: !!whole, shufBetty: !!betty && bettyOk(mode), shufTour: pickedTour(mode, tour) });
const optsOf = (g) => ({ whole: !!g.shufWhole, betty: !!g.shufBetty, byTour: !!g.shufTour });
// Pick a tour (owner, Dec 30): with one year chosen, a real tour of it played in date order, one night to the next, then the
// year's next tour. Its name as tourOf gives it ("Spring 1977", "Europe '72"); null for the whole year.
const LS_SHUF_TOUR = 'estimated-setlist:shuffle-tour';
state.shufTour = load(LS_SHUF_TOUR, null);
const tourYearOk = (mode) => mode !== 'up' && mode !== 'down';
/** The tour picked for a mode, if it still belongs to it. */
const pickedTour = (mode, t = state.shufTour) => (t && tourYearOk(mode) && tourList(mode).some((x) => x.name === t) ? t : null);
let shuffleBusy = false;
// the first running order is picked when the Shuffle page opens and its first song's opening fetched, so Start plays
// from memory at once (no wait on the Archive)
let shufflePlan = null;
async function prepShuffle() {
  const mode = state.shuffleMode;
  const o = shufOpts(mode);
  const key = `${mode}|${o.shufWhole}|${o.shufBetty}|${o.shufTour}`;
  if (shufflePlan?.key === key) return shufflePlan;
  await loadAll();
  if (state.shuffleMode !== mode) return null;
  const tours = tourList(mode, optsOf(o));
  if (!tours.length) return null;
  const at = o.shufTour ? Math.max(0, tours.findIndex((t) => t.name === o.shufTour)) : 0;
  const meta = { shufMode: mode, ...o, shufNight: 0, shufDir: mode === 'down' ? -1 : 1, shufClock: mode === 'down' ? tours.length - 1 : at, seed: (Math.random() * 2 ** 32) >>> 0 };
  const r = nextShuffleOrder({ items: [], ...meta, shufFrom: o.shufWhole && o.shufTour ? tours[at].nights[0].date : null });
  if (!r.items.length) return null;
  Object.assign(meta, { shufClock: r.clock, shufDir: r.dir, shufNight: r.night ?? 0 });
  shufflePlan = { mode, key, meta, items: r.items };
  // the first song starts FIRST_PRE (10 s) before its first note, where the analysis found it (player.js inFor)
  const first = r.items[0];
  const url = trackUrl(first.date, first.srcPos);
  const sh = showByDate(first.date);
  const tin = url && eras[first.date.slice(0, 4)]?.trims?.[`${tapeOf(sh, sh.trackAt[first.srcPos])}/${sh.rec.tracks[sh.trackAt[first.srcPos]].f[0]}`]?.in;
  if (url) setTimeout(() => warmOpenings([{ url, at: tin && tin <= MAX_TRIM_IN ? Math.max(0, tin - firstPreFor(first.date, first.srcPos)) : null }]), 0);
  return shufflePlan;
}

/** The nights Shuffle draws from for a mode, in date order. */
function shuffleNights(mode) {
  const keys = mode === 'up' || mode === 'down' ? readyYears() : yearsOf(mode);
  return keys.flatMap((y) => eras[y]?.shows || []).filter((s) => s.rec).sort((a, b) => (a.date < b.date ? -1 : 1));
}
const shuffleKey = (x) => `${x.date}:${x.srcPos}`;

/**
 * Real tours (owner, Dec 21: "base it on actual spring, fall, summer tours"): the nights grouped the way Deadheads name
 * them: Winter (Jan-Feb), Spring (Mar to mid-June), Summer (to Aug), Fall (Sep to Dec 25), the New Year's run (Dec 26-31),
 * Europe '72 / '74 and Egypt '78 (Canada rides with the season's tour). A tour needs 3 recorded nights.
 */
const CANADA = /^(Vancouver|Toronto|Montreal|Ottawa|Edmonton|Calgary|Winnipeg)$/;
/** A fairer share per tour of a year (owner, Dec 28): sqrt(average tour size / this tour's size) per night, at most x1.3 (engine pickWeight). */
const TOUR_W_MAX = 1.3;
function tourWeights(shows) {
  const size = new Map();
  const tourOfShow = (sh) => tourOfIn(sh, sh.date);
  for (const sh of shows) if (sh.rec) size.set(tourOfShow(sh), (size.get(tourOfShow(sh)) || 0) + 1);
  const mean = [...size.values()].reduce((a, b) => a + b, 0) / Math.max(1, size.size);
  // capped: tiny tours (a New Year's run, one winter show) lifted 2-3x just made new favourites (measured Dec 28)
  return new Map(shows.filter((sh) => sh.rec).map((sh) => [sh.date, Math.min(TOUR_W_MAX, Math.sqrt(mean / size.get(tourOfShow(sh))))]));
}
function tourOf(date) { return tourOfIn(showByDate(date), date); }
function tourOfIn(sh, date) {
  const y = date.slice(0, 4);
  const m = +date.slice(5, 7);
  const d = +date.slice(8, 10);
  if (sh && !sh.state && !CANADA.test(sh.city || '')) return sh.city === 'Cairo' ? `Egypt '${y.slice(2)}` : `Europe '${y.slice(2)}`;
  if (m === 12 && d >= 26) return `New Year's run ${y}`;
  if (m <= 2) return `Winter ${y}`;
  if (m < 6 || (m === 6 && d <= 15)) return `Spring ${y}`;
  if (m < 9) return `Summer ${y}`;
  return `Fall ${y}`;
}
/** "Spring tour 1977", "Europe '72 tour", "the New Year's run 1977". */
// "Spring tour 1977", the way heads say it (owner, Dec 31); "Europe '72 tour", "the New Year's run 1977"
const tourName = (t) => (/^Betty/.test(t) ? t : /^New Year/.test(t) ? t.replace(/^New/, "the New") : /^(Winter|Spring|Summer|Fall) \d{4}$/.test(t) ? t.replace(' ', ' tour ') : `${t} tour`);
/** The tours a mode visits, in date order: [{ name, nights }]. */
function tourList(mode, { whole = false, betty = false, byTour = false } = {}) {
  const out = [];
  // Betty boards only: too few of her nights in a tour, so a year of them is one stretch ("Betty boards 1977"), except when
  // a tour is picked: then her nights of each real tour
  const onBetty = betty && bettyOk(mode);
  // a tour picked keeps the tours as the whole year has them (3+ recorded nights), whatever the switches leave in each
  const real = byTour ? new Set(tourList(mode).map((t) => t.name)) : null;
  for (const n of shuffleNights(mode)) {
    if (onBetty && !n.rec?.betty) continue;
    if (real && !real.has(tourOf(n.date))) continue;
    const name = onBetty && !byTour ? `Betty boards ${n.date.slice(0, 4)}` : tourOf(n.date);
    if (out.at(-1)?.name !== name) out.push({ name, nights: [] });
    out.at(-1).nights.push(n);
  }
  return out.filter((t) => t.nights.length >= (whole || byTour ? 1 : onBetty ? 2 : 3));
}

/**
 * Complete shows (owner, Dec 30): one whole real night of the stretch the clock is on, every song from its own tape, in
 * order (Drums and Space too: it's the real show). Best sound first, then the usual variety weights (pickWeight), never a
 * night already heard on this tour while another is left.
 */
const GRADE_RANK = { sbd: 0, aud: 1, rough: 2 };
const playableAt = (sh) => sh.flat.map((x, p) => p).filter((p) => sh.trackAt?.[p] != null);
const wholeNight = (sh) => ({ tpl: sh.date, items: playableAt(sh).map((p) => ({ name: sh.flat[p].name, date: sh.date, srcPos: p, label: sh.flat[p].setLabel })) });
function wholeShowOrder(nights, g, weigh) {
  for (const sh of nights) if (!sh.flat) prepareEra({ shows: [sh] });
  const playable = playableAt;
  const heard = new Set(g.items.map((x) => x.order || x.date));
  let pool = nights.filter((sh) => sh.rec && playable(sh).length >= 4);
  const fresh = pool.filter((sh) => !heard.has(sh.date));
  if (fresh.length) pool = fresh;
  if (!pool.length) return { tpl: null, items: [] };
  if (state.bestSound) {
    const best = Math.min(...pool.map((sh) => GRADE_RANK[sh.rec.grade] ?? 2));
    pool = pool.filter((sh) => (GRADE_RANK[sh.rec.grade] ?? 2) === best);
  }
  return wholeNight(makeRng().weighted(pool, (x) => pickWeight(x, playable(x)[0], null, weigh)));
}

/**
 * One running order: a night of the tour the clock is on (the clock counts tours), every song from another night of that
 * tour; then the clock moves to the next tour (through the years) or the year's next tour (one year), turning at the ends.
 */
function nextShuffleOrder(g) {
  const tours = tourList(g.shufMode, optsOf(g));
  if (!tours.length) return { items: [], clock: 0, dir: 1 };
  const travel = g.shufMode === 'up' || g.shufMode === 'down';
  const i = Math.min(tours.length - 1, Math.max(0, Math.round(g.shufClock) || 0));
  const recent = new Set(g.items.slice(-400).map(shuffleKey));
  const weigh = { ...state.era, loved: state.era?.loved || (loved instanceof Promise ? null : loved) };
  if (g.shufWhole) {
    // Complete shows (owner, Dec 31): every night in date order, each played whole from its own (best) tape: from the tour
    // picked (g.shufFrom), else on from the last night heard; 1978 → 1972 goes back night by night. Round again at the end.
    const all = tours.flatMap((t) => t.nights);
    for (const sh of all) if (!sh.flat) prepareEra({ shows: [sh] });
    const nights = all.filter((sh) => playableAt(sh).length).sort((a, b) => (a.date < b.date ? -1 : 1));
    if (g.shufMode === 'down') nights.reverse();
    if (!nights.length) return { items: [], clock: 0, dir: 1 };
    const down = g.shufMode === 'down';
    const last = [...g.items].reverse().find((x) => x.order)?.order;
    let k = g.shufFrom ? nights.findIndex((n) => (down ? n.date <= g.shufFrom : n.date >= g.shufFrom))
      : last ? nights.findIndex((n) => (down ? n.date < last : n.date > last)) : 0;
    if (k < 0) k = 0;
    const night = nights[k];
    const r = wholeNight(night);
    const clock = Math.max(0, tours.findIndex((t) => t.nights.includes(night)));
    return { ...r, clock, night: 0, dir: down ? -1 : 1, items: r.items.map((x) => ({ ...x, order: r.tpl })) };
  }
  if (g.shufTour) {
    // a tour in date order: this night (its setlist, or the whole night), then the next; past its last, the year's next tour
    const nights = tours[i].nights;
    const k = Math.min(nights.length - 1, Math.max(0, g.shufNight || 0));
    const night = nights[k];
    if (!night.flat) prepareEra({ shows: [night] });
    const r = g.shufWhole ? wholeNight(night)
      : shuffleOrder(nights, 0, 0, 0, makeRng(), { recent, bestSound: state.bestSound, trims: state.era?.trims, weigh, tpl: night });
    const last = k + 1 >= nights.length;
    return { ...r, clock: last ? (i + 1) % tours.length : i, night: last ? 0 : k + 1, dir: 1, items: r.items.map((x) => ({ ...x, order: r.tpl })) };
  }
  const r = g.shufWhole ? wholeShowOrder(tours[i].nights, g, weigh)
    : shuffleOrder(tours[i].nights, 0, 0, 0, makeRng(), { recent, bestSound: state.bestSound, trims: state.era?.trims, weigh, tpl: freshSetlist(tours[i].nights, g) });
  let dir = travel ? (g.shufDir || 1) : 1;
  // gentle drift (owner, Dec 31): usually the next tour on, sometimes the same tour again or two on, now and then one back
  const x = Math.random();
  const step = !travel ? 1 : x < 0.2 ? 0 : x < 0.75 ? 1 : x < 0.93 ? 2 : -1;
  let clock = i + dir * step;
  if (travel && (clock < 0 || clock > tours.length - 1)) { dir = -dir; clock = Math.min(tours.length - 1, Math.max(0, i + dir)); }
  if (!travel) clock = (i + 1) % tours.length;
  clock = Math.min(tours.length - 1, Math.max(0, clock));
  return { ...r, clock, dir, items: r.items.map((x) => ({ ...x, order: r.tpl })) };
}

/** A setlist of the tour not followed lately (never the same one twice in a row), if there is one; else the engine picks. */
function freshSetlist(nights, g) {
  const last = new Map();
  g.items.forEach((x, k) => x.order && last.set(x.order, k));
  const ok = nights.filter((n) => n.flat?.length !== 0);
  const pool = ok.filter((n) => !last.has(n.date));
  // every setlist of the tour followed already: the one followed longest ago (a small tour no longer repeats one)
  const sh = pool.length ? pool[Math.floor(Math.random() * pool.length)]
    : ok.slice().sort((a, b) => last.get(a.date) - last.get(b.date))[0];
  if (!sh) return null;
  if (!sh.flat) prepareEra({ shows: [sh] });
  return sh;
}

function shuffleMaker(list, meta) {
  return (era) => ({
    era: era.era, template: list[0].date, seed: meta.seed, original: true, versions: true, shuffle: true,
    title: 'On Tour', song: 'On Tour', sub: shuffleLabel(meta.shufMode), ...meta,
    items: list.map((x, k) => {
      const nx = list[k + 1];
      const segue = !!(nx && nx.date === x.date && nx.srcPos === x.srcPos + 1 && showByDate(x.date)?.flat[x.srcPos]?.segue);
      return { name: x.name, setLabel: x.label, segue, kind: 'own', date: x.date, srcPos: x.srcPos, order: x.order };
    }),
  });
}
const shuffleLabel = (m) => (m === 'up' ? `${readyYears()[0]} → ${readyYears().at(-1)}` : m === 'down' ? `${readyYears().at(-1)} → ${readyYears()[0]}` : groupOf(m)?.label || m);

async function startShuffle() {
  if (shuffleBusy) return;
  shuffleBusy = true;
  try {
    const plan = await prepShuffle();
    shufflePlan = null; // the next start gets a fresh one
    if (!plan) return toast("Couldn't put the tour together. Try again.");
    state.shuffleSetup = false;
    await startVersions([], plan.items, 0, { title: 'On Tour', sub: shuffleLabel(plan.mode) }, {}, shuffleMaker(plan.items, plan.meta), { startItem: 0, stay: true });
  } finally {
    shuffleBusy = false;
  }
}

/** Near the end of what's lined up: add the next running order under the playing song (like a live Miracle Set edit). */
let shuffleTimer = null;
function extendShuffle(tries = 0, ended = false) {
  clearTimeout(shuffleTimer);
  const g = state.ghost;
  if (!g?.shuffle || !state.era) return;
  if (!ended && (state.cur < 0 || state.cur < state.queue.length - 3)) return;
  const r = nextShuffleOrder(g);
  if (!r.items.length) return;
  const list = [...g.items.map((it) => ({ name: it.name, date: it.date, srcPos: it.srcPos, label: it.setLabel, order: it.order })), ...r.items];
  const ng = shuffleMaker(list, { shufMode: g.shufMode, shufWhole: g.shufWhole, shufBetty: g.shufBetty, shufTour: g.shufTour, shufNight: r.night ?? 0, shufDir: r.dir, shufClock: r.clock, seed: g.seed })(state.era);
  swapShuffle(ng, ended, () => extendShuffle(tries + 1), tries, 'On Tour: the next running order is lined up');
}

/** Puts a new tour setlist under the song playing (or, ended, plays its next song); retry() runs each second while it can't. */
/**
 * An On Tour change starts right away (owner, Dec 31; was after the song playing; "minimize the gap"): the song on now
 * keeps playing until the first song of the new choice has its opening in memory (usually about a second), then that song
 * blends in over 2 s. Never a plain load from the Archive (that would be silence): if the opening is slow, the song on now
 * simply plays on and the change comes as a normal song change.
 */
let nowTimer = 0;
/** A new tour's first song is on screen while the old song still plays (until the fade): the On Tour row says Up next. */
const CHANGE_OUT = 8, CHANGE_IN = 3;
const changing = () => (state.coming != null && state.coming === state.cur && (player.current?.entry ?? -1) < state.coming && performance.now() < state.comingUntil)
  || (state.blendUntil && performance.now() < state.blendUntil);
function changeNow(i) {
  clearTimeout(nowTimer);
  const t0 = performance.now();
  // the screens show song i from now on (owner, Dec 31: they went back to the old song and its cut-short setlist)
  state.coming = i;
  state.comingUntil = t0 + 180000;
  const go = () => {
    if (state.coming !== i || !state.ghost?.shuffle || !state.playing || !state.queue[i] || (player.current?.entry ?? -1) >= i) return;
    // the old song plays on until the new one's opening is in memory, then fades into it (owner, Dec 31: after 8 s it used
    // to load from the Archive, which stopped the old song dead, then a gap). Never a plain load here: if the opening never
    // comes, the old song ends and the new one follows as any song does.
    if (!player.openingReady?.(i)) { nowTimer = setTimeout(go, 250); return; }
    // the old song fades out slowly (8 s) under the new tape's crowd, which comes up in 3 s (owner, Dec 31: 2 s sounded
    // like the song stopping); the title reads Up next until the fade is done
    player.play(i, 0, null, { blend: CHANGE_OUT, din: CHANGE_IN });
    state.blendUntil = performance.now() + CHANGE_OUT * 1000;
    setTimeout(render, CHANGE_OUT * 1000 + 100);
    render();
  };
  go();
}

function swapShuffle(ng, ended, retry, tries, msg, now = false) {
  const g = state.ghost;
  const curItem = ended ? g.items.length - 1 : curItemIndex();
  const old = { ghost: g, queue: state.queue };
  const fileIdx = state.fileIdx || 0;
  setGhost(ng, { keepMystery: true, keepPlayer: true });
  if (ended) { // the last song finished before more was lined up: carry on with the next one
    player.setQueue(state.queue);
    persist();
    return playEntry(Math.max(0, state.queue.findIndex((q) => q.items.includes(curItem + 1))));
  }
  const target = state.queue.findIndex((q) => q.items.includes(curItem));
  if (!state.playing) {
    const t = player.time().t;
    player.setQueue(state.queue);
    // paused: a change that starts now waits at the first song of the new choice
    state.cur = now && state.queue[target + 1] ? target + 1 : target;
    // the row on the On Tour page reads "Go on tour" until play is tapped (owner, Dec 31: it said Now playing, so the
    // change seemed not to have taken)
    state.tourPending = state.cur > target;
    state.resume = now && state.cur > target ? { entry: state.cur, file: 0, t: 0 } : { entry: target, file: fileIn(old.queue[state.cur], fileIdx, state.queue[target]), t: Math.max(0, t - 1) };
    persist();
    return render();
  }
  if (target >= 0 && player.adopt(state.queue, target, fileIdx)) {
    player.note?.(msg);
    // the screens show the new first song at once (owner, Dec 31: they kept the old song); the old one stays in the ears
    // until the new one's opening is in memory (a few seconds at most), then blends over: no silence
    if (now && state.queue[target + 1]) state.cur = target + 1;
    persist();
    if (now) changeNow(target + 1);
    return render();
  }
  state.ghost = old.ghost;
  state.queue = old.queue;
  if (tries < 60) shuffleTimer = setTimeout(retry, 1000);
}

/**
 * A direction or year tapped while the tour plays (owner, Dec 21): the song on now finishes, then the tour goes the new
 * way: through the years from the night playing, or into the year picked.
 */
/**
 * Shuffle to Complete shows while a song plays (owner, Dec 31): the tour carries on as the complete show this song comes
 * from, from this song, and without a break: the same file keeps playing (`player.adopt`); then complete shows in date
 * order. If the song's tape isn't that night's (a second tape), it's the usual change (the next night, faded in).
 */
function wholeFromHere(tries = 0) {
  const g = state.ghost;
  // the song in the ears (a change still fading in shows the next one on screen)
  const pe = state.playing ? player.current?.entry : null;
  const entry = state.queue[pe ?? state.cur];
  if (!entry) return false;
  state.coming = null;
  const sh = showByDate(entry.date);
  if (!sh?.rec) return false;
  if (!sh.flat) prepareEra({ shows: [sh] });
  const night = wholeNight(sh);
  const at = night.items.findIndex((x) => x.srcPos === g.items[entry.items[0]].srcPos);
  if (at < 0) return false;
  const first = Math.min(...entry.items);
  const kept = g.items.slice(0, first).map((it) => ({ name: it.name, date: it.date, srcPos: it.srcPos, label: it.setLabel, order: it.order }));
  const meta = { shufMode: g.shufMode, shufWhole: true, shufBetty: g.shufBetty, shufTour: g.shufTour || null, shufNight: 0,
    shufDir: g.shufDir || 1, shufClock: g.shufClock || 0, seed: g.seed };
  // the night from this song on (owner, Dec 31: it must carry on, never start the night over)
  const items = [...kept, ...night.items.slice(at).map((x) => ({ ...x, order: sh.date }))];
  const was = entry;
  const fileIdx = state.fileIdx || 0;
  const t = player.time().t;
  const old = { ghost: g, queue: state.queue };
  setGhost(shuffleMaker(items, meta)(state.era), { keepMystery: true, keepPlayer: true });
  const target = state.queue.findIndex((q) => q.items.includes(kept.length));
  const undo = () => { state.ghost = old.ghost; state.queue = old.queue; return false; };
  if (target < 0) return undo();
  const f = fileIn(was, fileIdx, state.queue[target]);
  const say = () => toast(`Carrying on with the complete show: ${fmtDate(sh.date)}, ${shortVenue(sh.venue)}.`, 4500);
  if (state.playing) {
    // the same file carries on, not a note missed; else (another tape of that night) the usual change: from the next night
    if (was.id !== state.queue[target].id) { player.note?.(`complete show from here: not the same tape (${was.id} / ${state.queue[target].id})`); return undo(); }
    if (!player.adopt(state.queue, target, f)) {
      // the player can't swap this very moment (a blend still running, a piece loading): try again each second, from
      // whatever song is in the ears then; never restart the night (owner, Dec 31)
      undo();
      if (tries < 60) { clearTimeout(shuffleTimer); shuffleTimer = setTimeout(() => { if (state.ghost?.shuffle && !state.ghost.shufWhole && state.playing) wholeFromHere(tries + 1); }, 1000); }
      if (!tries) player.note?.('complete show from here: waiting to carry on');
      return true;
    }
    state.cur = target;
    persist();
    say();
    return render(), true;
  }
  player.setQueue(state.queue);
  state.cur = target;
  state.resume = { entry: target, file: f, t: Math.max(0, t - 1) };
  persist();
  say();
  return render(), true;
}

/** Complete shows (whole) or Betty boards only turned on or off; while touring, after the song on now. */
function setShufSwitch(whole, v) {
  if (whole) state.shufWhole = v; else state.shufBetty = v;
  try { localStorage.setItem(whole ? LS_SHUF_WHOLE : LS_SHUF_BETTY, JSON.stringify(v)); } catch {}
  const g = state.ghost;
  // Shuffle > Complete shows while touring: the complete show the song on now comes from, from this very song
  if (whole && v && g?.shuffle && !g.shufWhole && (state.cur >= 0 || state.resume) && wholeFromHere()) return;
  if (g?.shuffle && (state.cur >= 0 || state.resume)) {
    // while touring: the song on now finishes, then the tour goes the new way
    const o = whole ? shufOpts(g.shufMode, v, g.shufBetty, state.shufTour) : shufOpts(g.shufMode, g.shufWhole, v, g.shufTour);
    retuneShuffle(g.shufMode, 0, o);
    toast(whole ? (v ? 'Now: complete shows, one after another.' : 'Now: rebuilt setlists, every song from another night.')
      : (v ? "Now: only Betty's boards." : 'Now: every night again.'));
  } else prepShuffle().catch(() => {});
  render();
}

function retuneShuffle(mode, tries = 0, o = shufOpts(mode), now = true) {
  clearTimeout(shuffleTimer);
  const g = state.ghost;
  if (!g?.shuffle || !state.era) return;
  const entry = curEntry() || state.queue[0];
  const keepTo = Math.max(...entry.items);
  const kept = g.items.slice(0, keepTo + 1).map((it) => ({ name: it.name, date: it.date, srcPos: it.srcPos, label: it.setLabel, order: it.order }));
  const tours = tourList(mode, optsOf(o));
  if (!tours.length) return;
  const travel = mode === 'up' || mode === 'down';
  const dir = mode === 'down' ? -1 : 1;
  // through the years: the tour after (or before) the one playing; one year: its first tour
  const day = g.items[entry.items[0]].order || entry.date;
  let clock = o.shufTour ? Math.max(0, tours.findIndex((t) => t.name === o.shufTour)) : 0;
  if (travel) {
    const at = tours.findIndex((t) => t.name === tourOf(day));
    if (at >= 0) clock = at + dir;
    else if (dir > 0) clock = tours.findIndex((t) => t.nights[0].date > day);
    else clock = tours.findLastIndex((t) => t.nights[0].date < day);
    clock = Math.min(tours.length - 1, Math.max(0, clock < 0 ? (dir > 0 ? tours.length - 1 : 0) : clock));
    // a direction just tapped starts from its own end (owner, Dec 31: 1972 → 1978 tapped in 1978 stayed in 1978)
    if (o.restart) clock = dir > 0 ? 0 : tours.length - 1;
  }
  // a switch flipped inside the tour that's on carries on from its next night, not its first
  let night = 0;
  if (o.shufTour && tours[clock] && tourOf(day) === o.shufTour) night = Math.max(0, tours[clock].nights.findIndex((n) => n.date > day));
  const meta = { shufMode: mode, ...o, shufNight: night, shufDir: dir, shufClock: clock, seed: g.seed };
  // complete shows: a tour or year just picked starts at its first show; any other change carries on from the next night
  // in date order (owner, Dec 31: 7/7/78 was followed by 4/7/78 after a switch restarted the year)
  const restart = !!o.restart;
  delete meta.restart;
  const from = o.shufWhole && o.restart ? (o.shufTour ? tours[clock]?.nights[0]?.date : !travel ? tours[0]?.nights[0]?.date
    : dir > 0 ? tours[0]?.nights[0]?.date : tours.at(-1)?.nights.at(-1)?.date) : null;
  const r = nextShuffleOrder({ items: kept, ...meta, shufFrom: from || null });
  if (!r.items.length) return toast("Couldn't line up that part of the tour. Try again.");
  const ng = shuffleMaker([...kept, ...r.items], { ...meta, shufClock: r.clock, shufDir: r.dir, shufNight: r.night ?? 0 })(state.era);
  swapShuffle(ng, false, () => retuneShuffle(mode, tries + 1, o, now), tries, `On Tour: now ${shuffleLabel(mode)}${o.shufWhole ? ', complete shows' : ''}${o.shufBetty ? ', Betty boards' : ''}${now ? ', starting now' : ', after this song'}`, now);
}

/** The Shuffle tab: the start screen, or the card for the song playing (also Now playing while Shuffle plays). */
function shuffleView(onPlaying = false) {
  const g = state.ghost;
  const on = g?.shuffle && (state.cur >= 0 || state.resume);
  const gear = `<button class="round ghost-btn" data-action="settings" aria-label="About and settings">${icon('gear')}</button>`;
  const header = onPlaying
    ? `<header class="np-top"><button class="round ghost-btn" data-action="go" data-view="shuffle" aria-label="Back to On Tour">${icon('chevronDown')}</button><div class="np-of"></div><div class="np-actions">${gear}</div></header>`
    : `<header class="top tab-top"><div><div class="title-line"><h1 class="brand small">On Tour</h1>${gear}</div><p class="tagline">Shuffle is back from its first show. Real setlists, songs from the same tour. Just press play.</p></div></header>`;
  // while the tour plays the On Tour page holds its controls, Playing the songs (owner, Dec 21)
  if (!on || !onPlaying) {
    if (!on) prepShuffle().catch(() => {});
    return header + (on ? '' : lastTourCard()) + shuffleStart(on);
  }
  return header + shuffleCard(onPlaying);
}

/**
 * Tonight while On Tour, a Miracle Set, an original night or Same song plays (owner, Dec 21: after a Miracle Set ended,
 * Tonight only led back to the Miracle Set): a strip says what's playing (tap: Playing), and under it your Estimated
 * Setlist, the one you came from (`state.mix`) or, if there's none, a new one dealt for Tonight without stopping the
 * music. "Play this show" stops what's playing and plays it (from where you left it).
 */
function tonightAway() {
  const g = state.ghost;
  const e = curEntry() || state.queue[0];
  const src = showByDate(e.date);
  const label = g.shuffle ? 'On Tour' : g.wish ? 'Your Miracle Set' : g.versions ? vTitle(g) : 'The complete show';
  const what = g.shuffle ? 'the tour' : g.wish ? 'your Miracle Set' : g.versions ? 'the comparing' : 'the complete show';
  const strip = `<div class="np-strip"><button class="np-strip-main" data-action="go" data-view="playing" aria-label="Open Playing">
    ${g.shuffle ? roadIcon(40) : ''}<span><small>${esc(label)}</small><b>${esc(e.items.map((k) => g.items[k].name).join(' > '))}</b><em>${fmtDate(src.date)} · ${esc(shortVenue(src.venue))}</em></span></button>
    <button class="ctl" data-action="toggle" aria-label="${playLabel()}">${playIcon()}</button></div>`;
  const m = tonightShow();
  if (!m) return `<header class="top"><div><h1 class="brand">Estimated Setlist</h1><p class="tagline">One real setlist, rebuilt from shows across the same year.</p></div><button class="round ghost-btn" data-action="settings" aria-label="About and settings">${icon('gear')}</button></header>${strip}`;
  // the whole Tonight page for your Estimated Setlist, as when nothing plays (owner, Dec 21: the year buttons, Mystery
  // mode, New nights and Save show had gone), its buttons acting on it without stopping what plays
  return onMix(() => {
    let at = '';
    if (m.pos) {
      const q = playQueue(state.era, state.ghost)[m.pos.entry];
      const it = q && state.ghost.items[q.items[0]];
      if (it) at = ` from ${esc(it.setLabel)}, song ${q.items[0] + 1}, where you left off`;
    }
    const swap = { 'play-show': 'tonight-play', reshuffle: 'mix-reshuffle', save: 'mix-save', surprise: 'tonight-new', era: 'mix-era', reveal: 'mix-reveal' };
    return tonightView()
      .replace('</header>', `</header>${strip}`)
      .replace(/data-action="(play-show|reshuffle|save|surprise|era|reveal)"/g, (x, a) => `data-action="${swap[a]}"`)
      .replace(/ data-action="jump" data-i="(\d+)"/g, ' data-action="mix-jump" data-i="$1"') // plays your Estimated Setlist from that song
      .replace(/(<p class="fine reshuffle-hint">)/, `<p class="fine play-hint">Play this show stops ${what} and plays your Estimated Setlist${at}.</p>$1`);
  });
}

let liftMix = false; // Lift the curtain asked from Tonight while something else plays: lifts it on your Estimated Setlist
/** Runs fn with your Estimated Setlist (state.mix) standing in for the show playing, then puts the playing one back. */
function onMix(fn) {
  const m = state.mix;
  const keep = { ghost: state.ghost, era: state.era, eraKey: state.eraKey, revealed: state.revealed, guess: state.guess, cur: state.cur, resume: state.resume };
  Object.assign(state, { ghost: m.ghost, era: eras[m.eraKey], eraKey: m.eraKey, revealed: m.revealed, guess: m.guess, cur: -1, resume: null });
  try {
    return fn();
  } finally {
    Object.assign(state, keep);
  }
}

/** A new Estimated Setlist for Tonight while something else plays: a year's random show, or new nights for this setlist. */
async function newMix({ year, same = false } = {}) {
  const m = state.mix;
  let y = year || m?.eraKey || state.eraKey;
  const e = ERAS.find((x) => x.key === y);
  if (e?.years) { await loadGroup(y); y = pickYear(y); }
  const era = eras[y] || await loadEra(y);
  const tplShow = same && m ? era.byDate[m.ghost.template] : makeRng((Math.random() * 2 ** 32) >>> 0).pick(era.shows.filter((x) => x.rec && x.date !== m?.ghost.template));
  const ghost = buildGhostShow(era, tplShow, (Math.random() * 2 ** 32) >>> 0, { bestSound: state.bestSound, keepSegues: state.keepSegues });
  state.mix = same && m ? { ...m, ghost, pos: null } : { eraKey: y, ghost, revealed: false, guess: null, pos: null };
  state.showAll = false;
  persist();
  if (same) toast('Rebuilt from a new set of nights.');
  render();
}

/** The Estimated Setlist Tonight holds while something else plays: the one you came from, else a new one. */
function tonightShow() {
  if (state.mix && eras[state.mix.eraKey]) return state.mix;
  const year = state.mix?.eraKey || (eras[state.eraKey] ? state.eraKey : readyYears().find((y) => eras[y]));
  const era = eras[year];
  if (!era) { if (year) loadEra(year).then(render).catch(() => {}); return null; }
  if (state.mix) return null; // its year is loading
  const choices = era.shows.filter((x) => x.rec);
  const rng = makeRng((Math.random() * 2 ** 32) >>> 0);
  const ghost = buildGhostShow(era, rng.pick(choices), (Math.random() * 2 ** 32) >>> 0, { bestSound: state.bestSound, keepSegues: state.keepSegues });
  state.mix = { eraKey: year, ghost, revealed: false, guess: null, pos: null };
  persist();
  return state.mix;
}

/** The tour's years line and where it's heading (the On Tour page while it plays). */
function tourHead() {
  const g = state.ghost;
  const entry = curEntry() || state.queue[0];
  const it = g.items[entry.items[0]];
  const ord = it.order && showByDate(it.order);
  const travel = g.shufMode === 'up' || g.shufMode === 'down';
  let line = '';
  if (travel) {
    const nights = shuffleNights(g.shufMode);
    // the years evenly spaced (owner, Dec 31: spacing by the number of nights looked funky), each label on its tick; the dot
    // moves from its year toward the next through that year, and sits on the last year's tick through all of it
    const groups = [];
    nights.forEach((x) => { const key = groupOf(x.date.slice(0, 4)).key; if (groups.at(-1)?.key !== key) groups.push({ key, nights: [] }); groups.at(-1).nights.push(x); });
    const G = Math.max(1, groups.length - 1);
    const gi = Math.max(0, groups.findIndex((gr) => gr.nights.some((x) => x.date === entry.date)));
    const inG = groups[gi] ? Math.max(0, groups[gi].nights.findIndex((x) => x.date === entry.date)) / groups[gi].nights.length : 0;
    const at = Math.min(100, (gi < groups.length - 1 ? gi + inG : gi) / G * 100);
    const lab = (key) => (key.length > 4 ? `'${key.slice(2, 4)}–${key.slice(-2)}` : `'${key.slice(-2)}`);
    const ticks = groups.map((gr, k) => `<span style="left:${(k / G) * 100}%">${lab(gr.key)}</span>`).join('');
    // the arrow goes ahead of the dot, or behind it (still pointing the same way) where it would run off the line
    const back = g.shufDir < 0;
    const behind = back ? at < 20 : at > 80;
    line = `<div class="sh-line" aria-hidden="true"><div class="sh-track"><b style="left:${at}%"></b><em class="${back ? 'back' : ''}${behind ? ' behind' : ''}" style="left:${at}%"><svg viewBox="0 0 34 16" aria-hidden="true"><path d="M2 8h27M21 2l8 6-8 6"/></svg></em></div><div class="sh-ticks">${ticks}</div></div>`;
  }
  const heading = travel ? `Heading toward ${g.shufDir < 0 ? readyYears()[0] : readyYears().at(-1)}` : g.shufTour ? `In order, night by night${g.shufBetty ? ', Betty boards' : ''}` : g.shufBetty ? `Betty boards, ${shuffleLabel(g.shufMode)}` : `${shuffleLabel(g.shufMode)} tours`;
  const wait = `<p class="loading-note wait-note" role="status" ${waiting() ? '' : 'hidden'}>${banterHtml()}</p>`;
  // which real tour it's on (owner, Dec 21), and the night whose running order plays
  const tour = ord ? `<p class="sh-tour">${esc(tourName(tourOf(ord.date)))}</p>` : '';
  const order = `<p class="sh-order">${ord ? `${g.shufWhole ? 'The complete show' : 'The setlist from'} ${fmtDate(ord.date)}, ${esc(shortVenue(ord.venue))} · ` : ''}${ord && !/^\d/.test(heading) ? heading[0].toLowerCase() + heading.slice(1) : heading}</p>`;
  // the song on now and its night, small, opening Playing (owner, Dec 21: the page shows it without competing with Playing)
  const src = showByDate(entry.date);
  const now = `<div class="sh-now">
      <button class="sh-now-main" data-action="go" data-view="playing" aria-label="Open Playing">${roadIcon(44)}<span><small>${state.tourPending && !state.playing ? 'Go on tour' : changing() ? 'Up next' : 'Now playing'}</small><b>${esc(entry.items.map((k) => g.items[k].name).join(' > '))}</b><em>${fmtDate(src.date)} · ${esc(shortVenue(src.venue))}, ${esc(place(src))}</em></span></button>
      <button class="ctl" data-action="toggle" aria-label="${playLabel()}">${playIcon()}</button>
    </div>`;
  return `<p class="sh-eye">The tour so far</p>${line}${tour}${order}${now}`;
}

function shuffleStart(playing) {
  const m = playing ? state.ghost.shufMode : state.shuffleMode;
  const whole = playing ? !!state.ghost.shufWhole : state.shufWhole;
  const tourOn = playing ? state.ghost.shufTour || null : pickedTour(m);
  const yTours = tourYearOk(m) ? tourList(m) : [];
  const one = yearsOf(m).length === 1;
  const tLabel = (n) => (one ? n.replace(/ \d{4}$/, '') : n);
  const tBtn = (n, txt) => `<button class="chip ${tourOn === n ? 'on' : ''}" data-action="shuffle-tour" data-tour="${n ? esc(n) : ''}" aria-pressed="${tourOn === n}">${esc(txt)}</button>`;
  const tourPick = yTours.length > 1 ? `<p class="sh-eye sh-eye2">Pick a tour</p>
    <div class="chips sh-chips">${tBtn(null, `All of ${shuffleLabel(m)}`)}${yTours.map((t) => tBtn(t.name, tLabel(t.name))).join('')}</div>
    <p class="sh-note">${whole ? (tourOn ? `The ${tourName(tourOn)} in order, one night to the next, then the year's next tour.` : `Every show of ${shuffleLabel(m)} in order, one night to the next.`)
      : tourOn ? `Setlists from the ${tourName(tourOn)}, every song from another night of it, then the year's next tour.` : `Setlists from each tour of ${shuffleLabel(m)} in turn, every song from another night of that tour.`}</p>` : '';
  const betty = playing ? !!state.ghost.shufBetty : state.shufBetty && bettyOk(m);
  const nB = bettyOk(m) && m !== 'up' && m !== 'down' ? (eras[m]?.shows || []).filter((x) => x.rec?.betty).length : 0;
  // what to play first (owner's pick, Dec 30): rebuilt setlists or complete shows, one after another
  const what = `<p class="sh-eye">What to play</p>
    <div class="sh-seg sh-what"><button class="${whole ? '' : 'on'}" data-action="shuffle-what" data-v="0" aria-pressed="${!whole}">Shuffle</button><button class="${whole ? 'on' : ''}" data-action="shuffle-what" data-v="1" aria-pressed="${whole}">Complete shows</button></div>
    <p class="sh-note">${whole ? 'Real shows, start to finish, one after another, just as they happened.' : 'Real setlists, one show at a time, every song from another night of the tour.'}</p>
    <div class="sh-rule"></div>`;
  const switches = bettyOk(m) ? `<div class="sh-switches">
    ${bettyOk(m) ? `<div class="sh-sw"><div><p class="sh-eye sh-betty">Betty boards only</p><p>Nights Betty Cantor-Jackson taped from the soundboard${nB ? `: ${nB} in ${m}` : ''}.</p></div>
      <label class="switch"><input type="checkbox" data-action="shuffle-betty" ${betty ? 'checked' : ''} aria-label="Betty boards only"><span></span></label></div>` : ''}
  </div>` : '';
  const ys = readyYears();
  const seg = (k, txt) => `<button class="${m === k ? 'on' : ''}" data-action="shuffle-mode" data-mode="${k}" aria-pressed="${m === k}">${txt}</button>`;
  const chips = ERAS.filter((e) => e.ready && !e.hidden).map((e) => `<button class="chip ${m === e.key ? 'on' : ''}" data-action="shuffle-mode" data-mode="${e.key}" aria-pressed="${m === e.key}">${e.label}</button>`).join('');
  return `
  <section class="card label sh-card">
    ${playing ? `${tourHead()}<div class="sh-rule"></div>` : ''}
    ${what}
    <p class="sh-eye">Through the years</p>
    <div class="sh-seg">${seg('up', `${ys[0]} → ${ys.at(-1)}`)}${seg('down', `${ys.at(-1)} → ${ys[0]}`)}</div>
    <p class="sh-note">${whole ? 'Show by show, in date order, from one end to the other.' : 'Drifts from tour to tour toward the other end, one real setlist at a time.'}</p>
    <p class="sh-eye sh-eye2">Or stay in one year</p>
    <div class="chips sh-chips">${chips}</div>
    ${tourPick}
    ${switches}
    ${playing
    ? `<p class="sh-note sh-after">Tap a choice above to change the tour; it starts right away.</p>
    <p class="loading-note wait-note" role="status" ${waiting() ? '' : 'hidden'}>${banterHtml()}</p>
    ${state.mix ? `<div class="sh-foot center">${backToShowButton()}</div>` : ''}`
    : `<button class="btn-play sh-start" data-action="shuffle-start">${icon('tour')}<span>Go on tour</span></button>`}
  </section>`;
}

/**
 * While On Tour plays (owner's design, Dec 21: the two pages repeated each other). Playing (`onPlaying`): the moving road
 * icon, the song, its night and the controls. The On Tour tab: the trip itself (the years line, where it's heading, the
 * running order, Change direction or year) and a row for the song on now that opens Playing.
 */
function shuffleCard(onPlaying = false) {
  const g = state.ghost;
  const entry = curEntry() || state.queue[0];
  const it = g.items[entry.items[0]];
  const src = showByDate(entry.date);
  const names = entry.items.map((k) => g.items[k].name).join(' > ');
  const kind = src.rec ? tapeKind(src, it.srcPos) : '';
  const wait = `<p class="loading-note wait-note" role="status" ${waiting() ? '' : 'hidden'}>${banterHtml()}</p>`;
  return `
  <section class="card label sh-card">
    ${roadIcon(84).replace('class="road"', 'class="road sh-road"')}
    <p class="sh-eye center">${g.shufWhole && it.order ? esc(tourName(tourOf(it.order))) : it.order ? `${esc(tourName(tourOf(it.order)))} · Shuffle` : 'On Tour'}</p>
    ${g.shufWhole ? nightTop(g, entry, src)
    : it.order && showByDate(it.order) ? `<p class="sh-based">Setlist from ${fmtDate(it.order)} · ${esc(shortVenue(showByDate(it.order).venue))}</p>` : ''}
    ${onPlaying ? `<p class="sh-state">${changing() ? 'Up next' : 'Now playing'}</p>` : ''}
    <div class="sh-title-row"><h2 class="sh-title">${esc(names)}</h2><button class="np-heart ${isSongSaved() ? 'saved' : ''}" data-action="save-song" aria-label="${isSongSaved() ? 'Remove this song from Saved' : 'Save this song'}">${icon(isSongSaved() ? 'roseFill' : 'rose')}</button></div>
    ${g.shufWhole ? '' : `<p class="sh-date">${fmtDate(src.date)}</p>
    <p class="sh-venue">${esc(src.venue)}${gemTag(src.date, it.srcPos)}</p>
    <p class="sh-city">${esc(place(src))}${kind ? ` <span class="sh-kind">· ${kind}</span>` : ''}</p>`}
    ${g.shufWhole ? '' : `<button class="sh-link" data-action="after-night" data-date="${src.date}" data-pos="${it.srcPos}">Complete show ›</button>`}
    ${wait}
    <input type="range" id="progress" class="progress" min="0" max="1" step="0.1" value="0" aria-label="Seek">
    <div class="times"><span id="t-now">0:00</span><span id="t-total">${fmtTime(entry.len)}</span></div>
    <div class="controls">
      <button class="ctl" data-action="prev" aria-label="Previous song">${icon('prev')}</button>
      <button class="ctl big" data-action="toggle" aria-label="${playLabel()}">${playIcon()}</button>
      <button class="ctl" data-action="next" aria-label="Next song">${icon('next')}</button>
    </div>
    <button class="come-down" data-action="come-down">Come down</button>
    ${testerPanel()}
    ${tourSongs()}
  </section>`;
}

/** A complete show on tour: the night leads (owner's pick C, Dec 30): date, venue, city, then where in the show the song is. */
function nightTop(g, entry, src) {
  const k = entry.items[0];
  const nightOf = (x) => x.order || x.date;
  let a = k; while (a > 0 && nightOf(g.items[a - 1]) === nightOf(g.items[k])) a--;
  let b = k; while (b + 1 < g.items.length && nightOf(g.items[b + 1]) === nightOf(g.items[k])) b++;
  const kind = src.rec ? tapeKind(src, g.items[k].srcPos) : '';
  const lab = g.items[k].setLabel;
  // where in its set (owner, Dec 31: "set X song X out of total number of set"); the encore counts on its own
  let sa = k; while (sa > a && g.items[sa - 1].setLabel === lab) sa--;
  let sb = k; while (sb < b && g.items[sb + 1].setLabel === lab) sb++;
  return `<div class="sh-night">
      <p class="sh-night-date">${fmtDate(src.date)}</p>
      <p class="sh-night-venue">${esc(src.venue)}${gemTag(src.date)}</p>
      <p class="sh-night-city">${esc(place(src))}</p>
      <p class="sh-night-what">Complete show${kind ? ` · ${kind}` : ''}</p>
      <p class="sh-night-pos">${lab ? `${esc(lab)} · Song ${k - sa + 1} of ${sb - sa + 1}` : `Song ${k - a + 1} of ${b - a + 1}`}</p>
    </div>`;
}

/**
 * Song by song (owner's design, Dec 21): the tour's songs so far, the song on now, and the one up next, each with its night
 * (Whole night ›). The last TOUR_SHOWN songs, "Show earlier songs" for the rest.
 */
const TOUR_SHOWN = 10;
state.tourAll = false;
function tourSongs() {
  const g = state.ghost;
  const q = state.queue;
  const now = state.cur >= 0 ? state.cur : state.resume?.entry ?? 0;
  if (q[now]) return nightSetlist(g, q, now);
  const row = (e, k, cls) => {
    const sh = showByDate(e.date);
    const link = cls !== 'past' || g.shufWhole ? '' : ` · <button class="tl-night" data-action="after-night" data-date="${e.date}" data-pos="${g.items[e.items[0]].srcPos}">Complete show ›</button>`;
    return `<div class="tl-row ${cls}"><span class="n">${k + 1}</span><span class="t">${cls === 'now' ? '<span class="tag">Now playing</span>' : ''}<button class="tl-song" data-action="tour-jump" data-e="${k}"><b>${esc(e.items.map((i) => g.items[i].name).join(' > '))}</b></button><small>${fmtDate(e.date)} · ${esc(shortVenue(sh.venue))}${link}</small></span></div>`;
  };
  const from = state.tourAll ? 0 : Math.max(0, now - TOUR_SHOWN);
  let h = '<p class="tl-h">Song by song</p><div class="tl-rule"></div>';
  if (from > 0) h += `<button class="tl-more" data-action="tour-all">Show ${from} earlier song${from === 1 ? '' : 's'}</button>`;
  // each tour's name where its songs start, like a set label (owner, Dec 21)
  let last = null;
  const label = (k) => {
    const t = g.items[q[k].items[0]].order && tourOf(g.items[q[k].items[0]].order);
    if (!t || t === last) return '';
    last = t;
    return `<p class="tl-set">${esc(tourName(t))}</p>`;
  };
  for (let k = from; k < now; k++) h += label(k) + row(q[k], k, 'past');
  if (q[now]) h += label(now) + row(q[now], now, 'now');
  if (q[now + 1]) h += `<p class="tl-h tl-next">Up next</p><div class="tl-rule"></div>${label(now + 1)}${row(q[now + 1], now + 1, 'next')}`;
  const kept = tourSaved();
  const save = `<button class="reshuffle-btn save-show save-tour ${kept ? 'on' : ''}" data-action="save-tour" aria-label="${kept ? 'Remove this tour from Saved' : 'Save this tour'}">${icon(kept ? 'roseFill' : 'rose')}<span>${kept ? 'Tour saved' : 'Save this tour'}</span></button>`;
  return `<div class="tl">${g.shufWhole ? '' : save}${h}</div>`; // no saving complete original nights (owner, Dec 21)
}

/**
 * A complete show on tour (owner, Dec 31): that night's setlist, set by set, the song on now in pink, tap to play; no dates
 * or tape on the rows (one tape, one night). The next show once it's lined up.
 */
function nightSetlist(g, q, now) {
  const nightOf = (k) => g.items[q[k].items[0]].order || q[k].date;
  const here = nightOf(now);
  let a = now; while (a > 0 && nightOf(a - 1) === here) a--;
  let b = now; while (b + 1 < q.length && nightOf(b + 1) === here) b++;
  // Shuffle: "Up next", the next three songs (owner, Dec 31; the song on now is at the top of the card)
  let h = `<p class="tl-h">${g.shufWhole ? 'The setlist' : 'Up next'}</p><div class="tl-rule"></div>`;
  let lab = null;
  let n = 0;
  // Shuffle shows only the next three songs (owner, Dec 31: it's shuffle, not the whole setlist); numbers count from the
  // setlist's start, and a set label shows where a new set begins. Complete shows keep the whole setlist.
  const from = g.shufWhole ? a : now + 1;
  const to = g.shufWhole ? b : Math.min(b, now + 3);
  for (let k = a; k < from; k++) { const l = g.items[q[k].items[0]].setLabel; if (l && l !== lab) { lab = l; n = 0; } n++; }
  for (let k = from; k <= to; k++) {
    const l = g.items[q[k].items[0]].setLabel;
    if (l && l !== lab) { lab = l; n = 0; h += `<p class="tl-set">${esc(l)}</p>`; }
    n++; // numbered within each set, like the count at the top
    const cls = k < now ? 'past' : k === now ? 'now' : 'next';
    h += `<div class="tl-row ${cls}"><span class="n">${n}</span><span class="t"><button class="tl-song" data-action="tour-jump" data-e="${k}"><b>${esc(q[k].items.map((i) => g.items[i].name).join(' > '))}</b></button>${g.shufWhole || cls === 'now' ? '' : (() => {
      // the song's own night, venue and date, plain text (owner, Dec 31; Complete show › is at the top). The song on now
      // stays pink with only its name (its night is at the top; owner, Dec 31: no "Up next" tag either)
      const sh = showByDate(q[k].date);
      return `<small>${sh?.venue ? `${esc(shortVenue(sh.venue))} · ` : ''}${fmtDate(q[k].date)}</small>`;
    })()}</span></div>`;
  }
  if (!g.shufWhole && from > to) h = ''; // the setlist's last song is on: only the next setlist below
  const nx = (g.shufWhole || to >= b) && q[b + 1] && showByDate(nightOf(b + 1));
  // tap the next show to start it from its first song (owner, Dec 31)
  if (nx) h += `<p class="tl-h tl-next">${g.shufWhole ? 'Next show' : 'Next setlist'}</p><div class="tl-rule"></div><button class="tl-nextshow" data-action="tour-jump" data-e="${b + 1}">${fmtDate(nx.date)} · ${esc(nx.venue)}, ${esc(place(nx))}</button>`;
  // Save this tour stays for Shuffle (no saving complete original nights, owner, Dec 21)
  const kept = !g.shufWhole && tourSaved();
  const save = g.shufWhole ? '' : `<button class="reshuffle-btn save-show save-tour ${kept ? 'on' : ''}" data-action="save-tour" aria-label="${kept ? 'Remove this tour from Saved' : 'Save this tour'}">${icon(kept ? 'roseFill' : 'rose')}<span>${kept ? 'Tour saved' : 'Save this tour'}</span></button>`;
  return `<div class="tl">${save}${h}</div>`;
}

/** The songs of the tour heard so far, up to the one on now (a saved tour keeps these). */
function tourSoFar() {
  const g = state.ghost;
  const e = curEntry() || state.queue[0];
  return g.items.slice(0, Math.max(...e.items) + 1).map((it) => ({ name: it.name, date: it.date, srcPos: it.srcPos, label: it.setLabel, order: it.order }));
}
/** This tour is in Saved, up to the song on now. */
function tourSaved() {
  const g = state.ghost;
  const t = state.savedTours.find((x) => x.seed === g.seed);
  return !!t && t.items.length >= tourSoFar().length;
}
/** Save this tour (owner, Dec 21): keeps its songs so far, each from its night; saving again later adds the songs since. */
function toggleTour() {
  const g = state.ghost;
  const i = state.savedTours.findIndex((x) => x.seed === g.seed);
  if (tourSaved()) {
    state.savedTours.splice(i, 1);
    toast('Removed from Saved.');
  } else {
    const items = tourSoFar();
    const t = { seed: g.seed, meta: tourMeta(g, items), items, savedAt: Date.now() };
    if (i >= 0) state.savedTours.splice(i, 1);
    state.savedTours.unshift(t);
    toast('Tour saved. Find it in the Saved tab.');
  }
  localStorage.setItem(LS_TOURS, JSON.stringify(state.savedTours));
  render();
}
/** Played back, a kept tour rolls on with the tour after the last one in it. */
function tourMeta(g, items) {
  const tours = tourList(g.shufMode, { ...optsOf(g), byTour: false });
  const travel = g.shufMode === 'up' || g.shufMode === 'down';
  let dir = travel ? (g.shufMode === 'down' ? -1 : 1) : 1;
  const lastDay = items.at(-1).order || items.at(-1).date;
  const at = tours.findIndex((x) => x.nights.some((n) => n.date === lastDay) || x.name === tourOf(lastDay));
  let clock = at + dir;
  if (travel && (clock < 0 || clock > tours.length - 1)) { dir = -dir; clock = at + dir; }
  if (!travel) clock = (at + 1) % Math.max(1, tours.length);
  clock = Math.min(Math.max(0, tours.length - 1), Math.max(0, clock));
  return { shufMode: g.shufMode, shufWhole: !!g.shufWhole, shufBetty: !!g.shufBetty, shufTour: null, shufDir: dir, shufClock: clock, seed: g.seed };
}
/** The running orders a tour's songs follow, in order: { order (the real night's date), n songs, done (played through) }. */
function tourShows(items, upTo = items.length) {
  const out = [];
  items.forEach((x, k) => {
    if (!x.order) return;
    if (out.at(-1)?.order !== x.order) out.push({ order: x.order, n: 0, last: k });
    out.at(-1).n++;
    out.at(-1).last = k;
  });
  return out.map((o) => ({ ...o, done: o.last < upTo - 1 }));
}
/**
 * The last tour (owner, Dec 21): kept a day on the On Tour page once a whole show (one running order) was played, with the
 * real nights whose running orders it followed. Updated at every song change while touring.
 */
function rememberTour() {
  const g = state.ghost;
  if (!g?.shuffle || state.cur < 0) return;
  const items = tourSoFar();
  const all = g.items.map((x) => x.order);
  const done = tourShows(items).filter((o) => all.lastIndexOf(o.order) < items.length - 1);
  if (!done.length) return;
  state.lastTour = { seed: g.seed, meta: tourMeta(g, items), items, at: Date.now() };
  try { localStorage.setItem(LS_LAST_TOUR, JSON.stringify(state.lastTour)); } catch {}
}
function lastTourCard() {
  const t = state.lastTour;
  if (!t || Date.now() - t.at > LAST_TOUR_KEEP || state.ghost?.seed === t.seed && state.ghost?.shuffle) return '';
  const years = [...new Set(t.items.flatMap((x) => [x.date, x.order]).filter(Boolean).map((d) => d.slice(0, 4)))];
  if (years.some((y) => !eras[y])) { Promise.all(years.map(loadEra)).then(render).catch(() => {}); return ''; }
  const shows = tourShows(t.items);
  const rows = shows.map((o, k) => {
    const sh = showByDate(o.order);
    const partway = k === shows.length - 1 && !o.done;
    return `<div class="lt-row"><b>${sh ? `${fmtDate(o.order)} · ${esc(shortVenue(sh.venue))}` : fmtDate(o.order)}</b><small>${esc(tourName(tourOf(o.order)))}${partway ? ' · partway' : ''}</small></div>`;
  }).join('');
  const kept = state.savedTours.some((x) => x.seed === t.seed && x.items.length >= t.items.length);
  const nights = new Set(t.items.map((x) => x.date)).size;
  return `<section class="card label sh-card lt-card">
    <p class="sh-eye">Your last tour</p>
    <p class="sh-tour">${esc(savedTourTitle(t))}</p>
    <p class="sh-order">${t.items.length} songs from ${nights} nights, following the setlists from:</p>
    <div class="lt-list">${rows}</div>
    <button class="btn-play" data-action="last-tour-play">${icon('play')}<span>Pick up where you left off</span></button>
    <p class="sh-note">Kept here for a day${kept ? '; it\'s also in Saved' : '. To keep it for good, pick it up and tap Save this tour on Playing'}.</p>
  </section>`;
}
/** "Spring tour 1977" or "Spring 1977 → Fall 1977": the tours a saved tour went through. */
function savedTourTitle(t) {
  const names = [...new Set(t.items.map((x) => x.order && tourOf(x.order)).filter(Boolean))];
  return names.length > 1 ? `${names[0]} → ${names.at(-1)}` : names[0] ? tourName(names[0]) : 'On Tour';
}
/** A saved tour plays from its first song, then rolls on from where it was saved. */
async function playSavedTour(i) {
  const t = state.savedTours[i];
  if (!t) return;
  await startVersions([], t.items, 0, { title: 'On Tour', sub: shuffleLabel(t.meta.shufMode) }, {}, shuffleMaker(t.items, t.meta), { startItem: 0 });
}

function tabsView() {
  const t = (view, ic, label) =>
    `<button class="tab ${state.view === view ? 'on' : ''}" data-action="go" data-view="${view}" ${state.view === view ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></button>`;
  return t('tonight', 'stage', 'Tonight') + t('playing', 'train', 'Playing') + t('wish', 'coin', 'Miracle Set') + t('shuffle', 'tour', 'On Tour') + t('saved', 'rose', 'Saved');
}

let overlay = null; // 'mystery' | 'settings' | 'after' (what next, after comparing versions) | 'lift' (before lifting the curtain) | 'shape' (set break and encore)
function renderOverlay() {
  const el = $('#overlay');
  el.hidden = !overlay;
  document.body.classList.toggle('locked', !!overlay);
  if (overlay === 'mystery') el.innerHTML = mysteryView();
  else if (overlay === 'settings') el.innerHTML = settingsView();
  else if (overlay === 'after') el.innerHTML = afterView();
  else if (overlay === 'lift') el.innerHTML = liftView();
  else if (overlay === 'shape') el.innerHTML = shapeView();
  else if (overlay === 'road') el.innerHTML = roadView();
  else if (overlay === 'welcome') el.innerHTML = welcomeView();
  else if (overlay === 'hearts') el.innerHTML = heartsView();
  else if (overlay === 'start') el.innerHTML = startView();
  else if (overlay === 'gem') el.innerHTML = gemView();
  else if (overlay === 'dup') el.innerHTML = dupView();
  else if (overlay === 'fill') el.innerHTML = fillView();
  el.className = (overlay === 'welcome' ? 'settings welcome' : (overlay === 'hearts' || overlay === 'dup' || overlay === 'fill' || overlay === 'start' || overlay === 'gem') ? 'lift' : overlay || '') + (el.scrollTop > 12 ? ' stuck' : '');
  // the About sheet's navy cover over the clock shows only once the sheet has scrolled up under it (owner, Dec 21: at
  // rest it hid the top of the sheet and its border)
  if (!el.dataset.watch) {
    el.dataset.watch = '1';
    el.addEventListener('scroll', () => el.classList.toggle('stuck', el.scrollTop > 12), { passive: true });
  }
}

/**
 * Before the curtain lifts early (owner, Dec 21): a half sheet on the show card's paper, red and blue rules on all four
 * sides, saying when the night is revealed on its own, so a tap on Lift the curtain never gives the night away by accident.
 */
let roadFrom = '';
let roadTimer = null;
// at the end of a comparison, the What next card goes back to your show by itself after 10 s of nothing tapped
let afterTimer = null;
function afterAuto() {
  clearTimeout(afterTimer);
  afterTimer = setTimeout(() => {
    if (overlay === 'after' && state.afterMode === 'end') afterOutside();
  }, AFTER_WAIT);
}
const AFTER_WAIT = 10000;
function afterOutside() {
  clearTimeout(afterTimer);
  overlay = null;
  if (state.afterMode === 'end' && state.mix) return backToMix({ play: true });
  render();
}
/** A show has ended and the tour has started: the moving road, the song on now, and the way back to your show. */
function roadView() {
  const g = state.ghost;
  const e = curEntry() || state.queue[0];
  if (!g?.shuffle || !e) return '';
  const src = showByDate(e.date);
  const m = state.mix;
  let where = 'from the top';
  if (m?.pos && eras[m.eraKey]) {
    const q = playQueue(eras[m.eraKey], m.ghost)[m.pos.entry];
    const it = q && m.ghost.items[q.items[0]];
    if (it) where = `${esc(it.setLabel)} · song ${q.items[0] + 1} · where you left off`;
  }
  return `<div class="after-card road-card" role="dialog" aria-label="On the road">
    ${roadIcon(96)}
    <h2>On the road</h2><span class="sub">${roadFrom} The tour rolls on from here.</span>
    <i class="after-rule" aria-hidden="true"></i>
    <span class="after-sec">Now playing</span>
    <p class="road-song">${esc(e.items.map((k) => g.items[k].name).join(' > '))}</p>
    <p class="road-where">${fmtDate(src.date)} · ${esc(src.venue)}<br>${esc(place(src))}</p>
    <button class="after-opt main" data-action="close-overlay">Keep rolling</button>
    ${m ? `<button class="after-opt" data-action="road-back">Back to ${backName()}<small>${where}</small></button>` : ''}
  </div>`;
}

/** Where to start a complete show opened at a song (owner, Dec 29): the "Where should they go?" sheet's look. */
function startView() {
  const a = state.startAsk;
  const opt = (action, title, sub) => `<button class="hearts-opt" data-action="${action}"><b>${title}</b><small>${sub}</small></button>`;
  return `<div class="lift-sheet hearts-sheet" role="dialog" aria-label="The complete show">
    <h2>The complete show</h2>
    <span class="after-rule"></span>
    <p>${fmtDate(a.date)} · ${esc(a.show)}</p>
    ${opt('start-here', `Pick up at ${esc(a.song)}`, 'Right where you are')}
    ${opt('start-top', 'From the top', 'When the house lights go down')}
    <p class="start-note">Playin' it right here. When it ends, the tour rolls on.</p>
  </div>`;
}

function startAt(top) {
  const a = state.startAsk;
  overlay = null;
  state.startAsk = null;
  if (!a) return render();
  return playOriginal(a.date, a.eraKey, top ? 0 : a.startPos, a.tagPos, true);
}

function liftView() {
  const guessed = state.guess ? ' Your guess is checked then too.' : '';
  return `<div class="lift-sheet" role="dialog" aria-label="Lift the curtain now?">
    <h2>Lift the curtain now?</h2>
    <span class="after-rule"></span>
    <p>The curtain rises on its own when the encore starts, and the night is revealed: the date, the venue and the city.${guessed}</p>
    <p>Lift it now and you'll know the night before the music gets there.</p>
    <button class="btn-play" data-action="reveal-now">${icon('eye')}<span>Lift the curtain now</span></button>
    <button class="after-opt" data-action="lift-cancel">Not yet</button>
  </div>`;
}

/**
 * What next, after comparing versions (owner's design, Dec 21, styled like the turn-your-phone cover): at the end of the
 * last one ("That's all three.") or any time from "Done comparing" ("Done comparing?", the music plays on underneath).
 */
function afterView() {
  const g = state.ghost;
  if (!g?.versions || g.wish) return '';
  const end = state.afterMode === 'end';
  const n = vNights(g);
  const dates = [...new Set(g.items.map((x) => x.date))];
  const k = dates.indexOf(curEntry()?.date) + 1;
  const head = end ? (n === 1 ? "That's it." : n === 2 ? "That's both." : `That's all ${numWord(n)}.`) : 'Done comparing?';
  const sub = end ? `${esc(g.song)} · ${vSpan(g)}` : k ? `Night ${k} of ${n} ${state.playing ? 'is playing' : 'is paused'}` : esc(g.song);
  let where = 'where you left off';
  const m = state.mix;
  if (m?.pos && eras[m.eraKey]) {
    const e = playQueue(eras[m.eraKey], m.ghost)[m.pos.entry];
    const it = e && m.ghost.items[e.items[0]];
    if (it) where = `${esc(it.setLabel)} · song ${e.items[0] + 1} · where you left off`;
  }
  const opt = (action, label, small = '', main = false) =>
    `<button class="after-opt ${main ? 'main' : ''}" data-action="${action}">${label}${small ? `<small>${small}</small>` : ''}</button>`;
  // owner's pick B, Dec 21: three choices only (back to your show, one of the compared nights as a complete show,
  // compare another song); each night shows its date and a short venue (first part of the name, city, state)
  const nights = dates.map((d) => {
    const x = g.items.find((y) => y.date === d);
    const sh = state.era.byDate[d];
    const myst = m && !m.revealed && state.mystery && d === m.ghost.template;
    const venue = myst ? 'The mystery night · reveals it' : `${esc(sh.venue.split(',')[0])}, ${esc(place(sh))}`;
    return `<button class="after-opt after-show" data-action="after-night" data-date="${d}" data-pos="${x.srcPos}"
      aria-label="${myst ? 'The complete mystery night (reveals it)' : `The complete show of ${fmtDate(d)}`}">
      <span>${myst ? '?' : fmtDate(d)}<small>${venue}</small></span><span class="go">play ›</span></button>`;
  }).join('');
  return `<div class="after-card" role="dialog" aria-label="${head}">
    <h2>${head}</h2><span class="sub">${sub}</span><i class="after-rule" aria-hidden="true"></i>
    ${m ? opt('after-back', `Back to ${backName()}`, where, true) : ''}
    <span class="after-sec">${n === 1 ? 'The complete show' : 'The complete shows'}</span>
    ${nights}
    <span class="after-sec">Or start something new</span>
    ${opt('after-find', 'Compare another song', 'from your saved songs')}
    ${end ? '' : '<button class="after-link" data-action="close-overlay">Keep listening</button>'}
  </div>`;
}
/** The saved song a "Same song, 3 nights" show came from, as its index in Saved (-1 if gone). */
const eraLabelFor = (year) => groupOf(year)?.label || year;

// ---- guessing helps (owner, Dec 22: "too difficult because of the similarity of the songs played") ----
// One wrong choice crossed off at each set break (two at most, so two are left by the encore); two clues you tap for (the
// rarest song of the setlist that year, and how much the night is played on the Archive); and a first wrong guess says
// hot or cold and gives one more try. Kept on the ghost (`ghost.helps`), so they last through a rebuild of the same night.
function stepHelps(tpl) {
  const g = state.ghost;
  const h = (g.helps ||= { crossed: [], wrong1: null, open: {} });
  const items = g.items;
  const i = curItemIndex();
  const labels = [];
  items.slice(0, i >= 0 ? i + 1 : 0).forEach((it) => { if (it.setLabel && !labels.includes(it.setLabel)) labels.push(it.setLabel); });
  const allLabels = [...new Set(items.map((it) => it.setLabel).filter(Boolean))];
  const need = Math.min(Math.max(0, labels.length - 1), 2, state.guesses.length - 2);
  if (h.crossed.length < need) {
    const rng = makeRng(g.seed ^ 0x51ed);
    // never your current pick; a choice you already missed only last (crossing it tells you nothing new)
    const cands = state.guesses.map((d) => [rng(), d]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
    const pool = cands.filter((d) => d !== tpl.date && d !== state.guess && !h.crossed.includes(d)).sort((a, b) => (a === h.wrong1) - (b === h.wrong1));
    // never cross off the last wrong choice that still fits the clues already open (owner, Dec 26: a clue then a set break
    // left only the right show)
    const fitsOpen = (d) => Object.entries(h.clues || {}).every(([k, t]) => t === GIVEAWAY || !CLUE_KINDS[k] || CLUE_KINDS[k].some((kind) => clueFacts(d)[kind].includes(t)));
    const standing = () => state.guesses.filter((d) => d !== tpl.date && d !== h.wrong1 && !h.crossed.includes(d) && fitsOpen(d));
    while (h.crossed.length < need && pool.length) {
      const d = pool.shift();
      if (fitsOpen(d) && standing().length <= 1) continue;
      h.crossed.push(d);
    }
    persist();
  }
  h.more = allLabels.length >= 3 && h.crossed.length < 2;
  return h;
}
// A right first guess cheers with the app's prophecy (owner's picks and order, Dec 22), the next line at each win; the
// line is kept with the show so the curtain card and the Mystery page say the same.
const CHEERS = ['Prophetic!', 'Called it!', 'Estimated perfectly!', 'Second sight!', 'The prophecy holds!', "You're a savant!"];
const LS_CHEER = 'estimated-setlist:cheer-n';
function firstTryCheer() {
  const h = state.ghost.helps || (state.ghost.helps = { crossed: [], wrong1: null, open: {} });
  if (!h.cheer) {
    const n = Number(localStorage.getItem(LS_CHEER)) || 0;
    h.cheer = CHEERS[n % CHEERS.length];
    localStorage.setItem(LS_CHEER, String(n + 1));
  }
  return h.cheer;
}
// The verdict on the reveal (owner, Dec 22, picks B and 3): a right second try is plain (no "!", so it isn't the
// first-try cheer); a miss says how close it was, on hotCold's measure, then names the guess.
// a guess months off rotates through nods to song titles, never lyrics (owner's picks and order, Dec 22); kept with the
// show so the curtain card and the Mystery page say the same
const FAR_MISSES = ["Wrong door, but the music's still good.", 'Missed that one, but the music never stopped.',
  'Way off. Must have been the roses.', "Not this night. Keep on truckin'.", "Off course, but goin' down the road feeling fine."];
const LS_FAR = 'estimated-setlist:far-n';
function farMiss() {
  const h = state.ghost.helps || (state.ghost.helps = { crossed: [], wrong1: null, open: {} });
  if (!h.far) {
    const n = Number(localStorage.getItem(LS_FAR)) || 0;
    h.far = FAR_MISSES[n % FAR_MISSES.length];
    localStorage.setItem(LS_FAR, String(n + 1));
  }
  return h.far;
}
function verdictText(g, tpl, name) {
  if (!g) return '';
  if (g === tpl.date) return state.ghost.helps?.wrong1 ? 'Found it on the second try.' : firstTryCheer();
  const days = Math.abs(dayNo(g) - dayNo(tpl.date));
  const line = days <= 14 ? 'So close. Same tour, just a few nights off.'
    : tourOf(g) === tourOf(tpl.date) || days <= 60 ? 'Right tour, wrong night.'
    : farMiss();
  return `${line} You guessed ${name}.`;
}
const warmTo = (a, b) => tourOf(a) === tourOf(b) || Math.abs(dayNo(a) - dayNo(b)) <= 60;
function hotCold(d, tpl, guessName) {
  // never how many days or weeks (owner, Dec 26: "within two weeks" gave the night away): warm or cold only
  const [t, msg] = warmTo(d, tpl.date) ? ['Warm', "you're in the right stretch of the year"]
    : ['Cold', 'your night is months away from that one'];
  const stuck = state.guess === d;
  return `<div class="hc"><p class="hc-t">${t}</p><p>Not ${guessName(d)}: ${msg}.${stuck ? ' One more try.' : ''}</p></div>`;
}
function clueCard(key, mark, ask, text, n) {
  const open = state.ghost.helps?.open[key];
  const locked = false; // the clue only shows once a guess is made (owner, Dec 30), so it's never locked
  return `<button class="clue ${open ? 'open' : ''}${locked ? ' locked' : ''}" data-action="clue" data-key="${key}" aria-expanded="${!!open}"${locked ? ' aria-disabled="true"' : ''}><span class="clue-ic" aria-hidden="true">${mark}</span>
    <span>${open ? esc(text) : ask}<small>${open ? 'Your clue' : locked ? 'Make a guess first' : 'Tap for a clue'}</small></span></button>`;
}
// ---- clues anyone can use (owner, Dec 22: the rare-song and Archive-plays clues needed a savant). Each points at
// something on the guess cards (date, city): clue 1, gentle: the run of nights at that hall (the day of the week was
// tried and dropped the same day, owner: it doesn't help either);
// clue 2, stronger: the tour or the part of the country. Of each pair, the first that rules out at least one wrong choice
// still in play but not all of them; the text is fixed when the clue is opened (h.clues), so it never changes under you.
const REGIONS = [
  ['out West', /^(CA|OR|WA|NV|AZ|UT|CO|NM|ID|MT|WY|AK|HI)$/],
  ['in the Midwest', /^(IL|IN|MI|OH|WI|MN|IA|MO|KS|NE|ND|SD)$/],
  ['down South', /^(TX|OK|LA|AR|MS|AL|GA|FL|TN|KY|NC|SC|VA|WV)$/],
  ['back East', /^(NY|NJ|PA|CT|MA|RI|VT|NH|ME|MD|DE|DC)$/],
];
// Each kind of fact has wordings from exact to vague; a clue takes the first wording that rules out at least one wrong choice
// still in play while leaving at least one standing, counting choices crossed off, a missed guess and the other clue if it
// is open (owner, Dec 22: the exact run clue plus the tour named the night outright). Failing that, a wording that rules out
// none (true, just no help), never one that leaves only the answer.
function clueFacts(d) {
  const sh = showByDate(d);
  const shows = eras[d.slice(0, 4)]?.shows || [];
  // what kind of room (owner, Dec 26: the run of nights didn't help): a college campus, under the sky, or indoors
  const room = [];
  if (onCampus(sh.venue)) room.push('They played a college campus that night.');
  room.push(outdoors(sh.venue) ? 'An outdoor show, under the open sky.' : 'An indoor show.');
  const m = +d.slice(5, 7);
  const season = [`A ${m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'fall' : 'winter'} show.`];
  const t = tourOf(d);
  const tour = [`This one's from ${/^New Year/.test(t) ? tourName(t) : `the ${tourName(t)}`}.`];
  const reg = !sh.state ? (CANADA.test(sh.city || '') ? 'up in Canada' : 'overseas') : (REGIONS.find(([, re]) => re.test(sh.state))?.[0] || 'out West');
  return { room, season, tour, region: [`A show ${reg}.`] };
}
// from the venue's name; checked by hand against every 1972-79 venue (indoor stadiums, field houses, the Chicago
// International Amphitheatre and the Oklahoma City Fairgrounds Arena are indoors)
const onCampus = (v) => /universit|college|polytechnic|\bUC\b|UCLA|UC Santa|UIUC|Virginia Tech/i.test(v);
const outdoors = (v) => !/indoor|arena|field ?house|International Amphitheatre/i.test(v)
  && /stadium|\bbowl\b|\bpark\b|fairgrounds?|faire|speedway|raceway|racecourse|amphitheat|\bfield\b|meadow|lawn|festival|downs/i.test(v);
// one clue, always about where (owner, Dec 30: Warm/Cold already says when; two clues and a season or tour said it three ways)
const CLUE_KINDS = { night: ['room', 'region'] };
// when every wording would leave only the answer, the clue says so instead of giving it away
const GIVEAWAY = "You're down to the last few, and this clue would give it away. Trust your gut!";
// a fact's wording at a given level fits a night when that night's own wordings include it
const fits = (d, kind, text) => clueFacts(d)[kind].includes(text);
function pickClue(tpl, key) {
  const h = state.ghost.helps || {};
  const other = Object.entries(h.clues || {}).filter(([k2, t]) => k2 !== key && t !== GIVEAWAY && CLUE_KINDS[k2]);
  // a choice Warm/Cold already rules out doesn't count as standing (owner, Dec 30: a region clue then left only the answer)
  const hcFits = (d) => !h.wrong1 || warmTo(h.wrong1, d) === warmTo(h.wrong1, tpl.date);
  const left = state.guesses.filter((d) => d !== tpl.date && !h.crossed?.includes(d) && d !== h.wrong1 && hcFits(d)
    && other.every(([k2, text]) => CLUE_KINDS[k2].some((kind) => fits(d, kind, text))));
  const mine = clueFacts(tpl.date);
  const options = CLUE_KINDS[key].flatMap((kind) => mine[kind].map((text) => ({ text, out: left.filter((d) => !fits(d, kind, text)).length })));
  // the gentlest help first: the wording that rules out the fewest (at least one), so the other clue still has work to do
  // and at least one wrong choice still standing (a set break never crosses that one off later: stepHelps)
  const helps = options.filter((o) => o.out >= 1 && o.out < left.length);
  // on a tie the vaguer wording wins (owner, Dec 22: vague to exact); an exact one only when nothing vaguer helps
  const pick = helps.reduce((a, o) => (!a || o.out <= a.out ? o : a), null) || options.filter((o) => o.out === 0).at(-1);
  return pick ? pick.text : GIVEAWAY;
}
function clueText(tpl, key) {
  const h = state.ghost.helps;
  const t = h?.clues?.[key];
  // a clue opened before Dec 26's change (the run of nights) is worded afresh
  if (t && t !== GIVEAWAY && !CLUE_KINDS[key].some((kind) => clueFacts(tpl.date)[kind].includes(t))) delete h.clues[key];
  return h?.clues?.[key] || pickClue(tpl, key);
}

function mysteryView() {
  const tpl = template();
  const g = state.ghost;
  const guessName = (d) => {
    const s = showByDate(d);
    const v = shortVenue(s.venue);
    const school = /universit|college/i.test(v)
      ? v.replace(/\(.*?\)|\b(university|college|of|the)\b|,/gi, ' ').replace(/\s+/g, ' ').trim()
      : '';
    return `${fmtDate(d)} ${esc(school || s.city)}`;
  };
  const h = !state.revealed && tpl ? stepHelps(tpl) : null;
  const result = state.revealed
    ? `<section class="answer">
        <p class="eyebrow">The show was</p>
        <h3>${fmtDate(tpl.date)} ${esc(shortVenue(tpl.venue))}</h3>
        <p>${esc(tpl.venue)}, ${esc(place(tpl))}</p>
        <p class="tidbit"><span>Tidbit</span>${esc(nightTidbit(tpl))}</p>
        ${state.guess ? `<p class="verdict">${esc(verdictText(state.guess, tpl, guessName(state.guess)))}</p>` : ''}
      </section>`
    : '';
  // guessing first, the setlist under it (owner's pick A, Dec 30: the guesses at the bottom were hard to find)
  const guessPanel = state.revealed ? '' : `
    <p class="section-label">Your guess</p>
    <div class="guesses">${state.guesses.map((d) => {
      const out = h.crossed.includes(d);
      const missed = h.wrong1 === d;
      return `<button class="guess ${state.guess === d && !missed ? 'on' : ''}${out ? ' out' : ''}${missed ? ' missed' : ''}" data-action="guess" data-date="${d}"${out || missed ? ' disabled' : ''}>${guessName(d)}</button>`;
    }).join('')}</div>
    ${h.crossed.map((d, i) => `<p class="cross-note"><b>${i ? 'Set 2 is over' : 'Set break'}:</b> it wasn't ${guessName(d)}.${!i && h.more ? ' One more goes at the end of Set 2.' : ''}</p>`).join('')}
    ${h.wrong1 ? hotCold(h.wrong1, tpl, guessName) : ''}
    ${state.guess ? `<p class="section-label clue-head">Clue</p>
    <div class="clues">
      ${clueCard('night', icon('star'), 'What kind of night was it?', clueText(tpl, 'night'), 1)}
    </div>` : ''}
    <button class="btn-play wide" data-action="${state.guess ? 'reveal-now' : 'reveal'}">${icon('eye')}<span>Lift the curtain</span></button>
`;
  return `<div class="myst">
    <header class="myst-top">
      <button class="round ghost-btn" data-action="close-overlay" aria-label="Back">${icon('chevronLeft')}</button>
      <span class="pill-red static">Mystery mode on</span>
      <span class="spacer"></span>
    </header>
    <h2 class="myst-title">Estimated Setlist</h2>
    <p class="myst-sub">${eraLabel()}${state.showSources ? ` · rebuilt from ${nightsUsed(g)} nights` : ''}. Which show's setlist is this?${state.revealed ? '' : '<span class="myst-rule">The curtain lifts by itself when the encore starts.</span>'}</p>
    ${result}
    ${state.revealed ? '' : guessPanel}
    ${state.revealed ? '' : '<p class="section-label">The setlist</p>'}
    <section class="card myst-card label log"><div class="sheet-head card-head"><div class="set-label">${esc(state.ghost.items[0]?.setLabel || '')}</div></div>${setlistGroups((it, k) => songRow(it, k), { skipFirstLabel: true })}</section>
    ${state.revealed ? '<button class="btn-outline" data-action="close-overlay">Back to the music</button>' : ''}
  </div>`;
}

const VISION = `<div class="vision">
      <p>We all have our favorite shows: the ones we were at, and the ones we wish we'd been at. Those nights were one of a kind, gone the moment the house lights came up. But somebody was rolling tape and caught the magic.</p>
      <p>So what if, like a dream, a whole year of those tapes folded into one show? What if a door opened onto another night: a different stage, a different vibe, and the band carried you through just like they always did?</p>
      <p class="door">Step through the door.</p>
    </div>`;

// The very first open (owner, Dec 22): the vision statement on the About sheet's paper, then Go to the show, a fade to
// white and the Tonight page. Shown once per phone (LS_WELCOMED, set on Go to the show).
// a new key shows the card once more to everyone, even those who saw it (owner, Dec 22: friends' feedback)
const LS_WELCOMED = 'estimated-setlist:welcomed-10'; // -10: owner, Dec 30, to see the new wording
// the Welcome card's own words (owner, Dec 23): the vision and what the app does in one, shorter; no "Step through the door."
// here, so the About sheet's (VISION) keeps that line's weight
const WELCOME = `<div class="vision">
      <p>We all have our favorite shows: the ones we were at, and the ones we wish we'd been at. Those nights were one of a kind, gone the moment the house lights came up. But somebody was rolling tape and caught the magic.</p>
      <p>Estimated Setlist plays real shows in order, each one rebuilt from shows across that year. Close your eyes and it's one night: the crowd, the tuning, a few words from the stage, and the boys finding their way into the next song.</p>
      <p>Think of it as a listening companion to the Archive. Follow any song home to its night, or build your dream setlist in the Miracle Set. There's always another tape to find, another door to open: the way they actually played it, or the way you imagined they did.</p>
    </div>`;
function welcomeView() {
  return `<div class="sheet-modal label welcome-card" role="dialog" aria-label="Welcome">
    <div class="sheet-head"><div class="strip" aria-hidden="true"></div><h3>Welcome</h3></div>
    ${WELCOME}
    <div class="intro-rule" aria-hidden="true"><i></i></div>
    <button class="btn-play wide welcome-go" data-action="welcome-go">Go to the show</button>
    <p class="welcome-more">More about the app any time under the gear ${icon('gear')}</p>
  </div>`;
}
function welcomeGo() {
  localStorage.setItem(LS_WELCOMED, '1');
  // the Miracle Set's light to white (owner, Dec 23: the same everywhere), then Tonight shows and the white lifts
  riseToWhite(() => { overlay = null; render(); window.scrollTo(0, 0); });
}

function settingsView() {
  return `<div class="sheet-modal label" role="dialog" aria-label="About Estimated Setlist">
    <div class="sheet-head"><div class="strip" aria-hidden="true"></div><h3>About Estimated Setlist</h3><button class="round small-x" data-action="close-overlay" aria-label="Close">${icon('x')}</button></div>
    ${VISION}
    <div class="intro-rule" aria-hidden="true"><i></i></div>
    <p class="intro">Estimated Setlist takes actual Grateful Dead shows and plays them in order, with every song from a different night of the same year. Songs joined by segues stay together and come from one night.</p>
    <p class="intro">Close your eyes and it's one night: the crowd, the tuning, a few words from the stage, and the boys finding their way into the next song. Stitching tapes from different nights isn't always seamless, so we're smoothing out the rough spots as we go.</p>
    <p class="intro">Lunacy, right? We know it's not how the tapes were meant to be heard. But as a rabbit hole, it's pretty fun. Think of it as a listening companion to the Archive. Hear how a song changed from one night to the next, fall for a version you've never heard, and follow any song home to the night it was played: the whole concert, start to finish. Or build your dream setlist in the Miracle Set tab. There's always another tape to find, another door to open: whether it's the way they actually played it, or the way you imagined they did.</p>
    <div class="intro-rule" aria-hidden="true"><i></i></div>
    <p class="about-more"><b>Why Estimated Setlist?</b>The name tips its hat to <i>Estimated Prophet</i>. The band first played it on February 26, 1977, the very show that opened their 1977 tour. The app's artwork comes from the same visionary mood: fire on the water, a door glowing open at the horizon, and beams of light carrying the titles of the songs.</p>
    <p class="about-more">Shuffle on streaming apps works great for most bands. With the Dead, not so much: one random song and the spell is broken. As someone who's been on the bus for years, Matthew got to wondering. What if, when shuffling, the songs felt like a set, not just a string of songs, so they flowed together the way we all know they should? ...That's where it all began.</p>
    <p class="about-more"><b>Foretell the night</b>The app opens on Tonight, with an Estimated Setlist already waiting: a real show's running order, each song taken from a different night. Which show it is stays a mystery: you know the year, but not the date. Consult the setlist, trust your visions, and pick your night from the guesses on the Mystery page. Call it right and the night is revealed in gold. Can't wait? Lift the curtain yourself. Otherwise the curtain rises at the encore. (Or turn off Mystery mode.)</p>
    <p class="about-more"><b>In good company</b>The Internet Archive keeps the tapes, and Relisten is the place to hear any night start to finish, with every tape of it to choose from. We're big fans of both (every song here streams from the Archive). Follow a song back to its original show, and that night is a tap away on Relisten and the Archive. Estimated Setlist just takes you on a different trip: a real setlist, with each song from a separate night.</p>
    <div class="intro-rule" aria-hidden="true"><i></i></div>
    <div class="setting">
      <div><b>Show where each song came from</b><small>The date and venue of each song's night. Off keeps the illusion of one show.</small></div>
      <label class="switch"><input type="checkbox" data-action="sources" ${state.showSources ? 'checked' : ''} aria-label="Show where each song came from"><span></span></label>
    </div>
    <div class="setting">
      <div><b>Best sound</b><small>Picks songs from soundboard recordings. Audience tapes are used only when no soundboard has the song. Applies from the next reshuffle.</small></div>
      <label class="switch"><input type="checkbox" data-action="best-sound" ${state.bestSound ? 'checked' : ''} aria-label="Best sound"><span></span></label>
    </div>
    <div class="setting">
      <div><b>Keep segues together</b><small>When no other night played that segue, play it from the original night so the songs still flow. About a quarter of songs then come from the original night. Applies from the next reshuffle.</small></div>
      <label class="switch"><input type="checkbox" data-action="keep-segues" ${state.keepSegues ? 'checked' : ''} aria-label="Keep segues together"><span></span></label>
    </div>
    <div class="setting">
      <div><b>Enhanced playback</b><small>Crossfades between nights, even volume between tapes and faster skips. Still being tested on iPhone: if songs don't start, turn it off. Turning it on or off reloads the page.</small></div>
      <label class="switch"><input type="checkbox" data-action="enhanced" ${player.enhanced ? 'checked' : ''} aria-label="Enhanced playback"><span></span></label>
    </div>
    <div class="setting">
      <div><b>Tester mode</b><small>Buttons under the controls on Playing to mark what you hear in a transition, and Share log to send it.</small></div>
      <label class="switch"><input type="checkbox" data-action="tester" ${state.tester ? 'checked' : ''} aria-label="Tester mode"><span></span></label>
    </div>
    <p class="fine playback-mode">Version of ${typeof __BUILD__ === 'undefined' ? 'today (test copy)' : new Date(parseInt(__BUILD__, 36)).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.</p>
    <p class="fine playback-mode">Playback on this device: ${player.seamless ? 'seamless segues' : 'standard (segues may have a tiny gap)'}${player.canCrossfade ? ', with crossfades between nights' : ''}${player.levelMatching ? ', and tapes evened out in volume' : ''}.</p>
    <p><b>Recordings</b> stream from the Internet Archive's Live Music Archive. Soundboards come first (Charlie Miller's transfers when there is one, then the most played), then matrix mixes, then the best-rated audience tape. Nothing is saved to your device.</p>
    <p><b>Setlists</b> come from the open gdshowsdb project (MIT license).</p>
    <details class="play-log"><summary>Playback log (for troubleshooting)</summary>
      <p>Newest first.</p>
      <pre>${esc((player.log.slice(-50).reverse().join('\n') || 'Nothing yet. Press play first.') + '\n' + navigator.userAgent)}</pre>
      <button class="btn-outline" data-action="copy-log">Copy the log</button>
    </details>
    <p class="fine">Estimated Setlist is an independent fan project. It is not affiliated with or endorsed by the band or its representatives.</p>
    <p class="fine credits"><span>Concept and Graphic Design: Matthew</span><span><i>Miracle Set: Greg</i><b> · </b><i>Engineering: Claude</i></span></p>
    <button class="btn-play sheet-done" data-action="close-overlay">Back to the show</button>
  </div>`;
}

// ------------------------------------------------------------------ events ---
// psychedelic mode: the secret is three quick taps on the song title on Now playing (trip.js)
setupTrip({ analyser: () => player.analyser, playing: () => player.playing });
// While it's on, one tap on the title comes down, like Come down (owner, Dec 23), after a second's grace so the end of the
// triple tap doesn't switch it straight back off.
let titleTaps = [], tripAt = 0;
const comeDown = (el) => {
  const r = el.getBoundingClientRect();
  riseToWhite(() => stopTrip(true), { cx: r.left + r.width / 2, cy: r.top + r.height / 2 });
};
document.addEventListener('click', (ev) => {
  const title = ev.target.closest('.np-title, .sh-title'); // the On Tour card's title too (owner, Dec 23)
  if (!title) return;
  const now = performance.now();
  if (tripOn()) {
    if (now - tripAt > 1000) { titleTaps = []; comeDown(title); }
    return;
  }
  titleTaps = titleTaps.filter((t) => now - t < 700).concat(now);
  if (titleTaps.length >= 3) { titleTaps = []; tripAt = now; startTrip(); }
});
// An open "Other versions" list closes with a tap anywhere off it (owner, Dec 27: no easy way out once scrolled, and a tap
// on another song played it): that tap only closes the list. The tabs and the mini player still work (and close it too).
document.addEventListener('click', (ev) => {
  // Same song, 3 nights on Saved closes the same way (owner, Dec 27)
  if (state.view === 'saved' && state.versionsOpen != null && !overlay) {
    const t = ev.target;
    if (t.closest('.versions') || t.closest(`.versions-link[data-i="${state.versionsOpen}"]`)) return;
    state.versionsOpen = null;
    if (t.closest('#tabs, #mini, #toast')) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    return render();
  }
  if (state.view === 'wish' && state.wishSug && !overlay) { // a set's suggestions close on a tap off them, like Other versions
    const t = ev.target;
    if (t.closest('.w-sug, .set-lab')) return;
    state.wishSug = null; state.wishSugSong = null;
    if (t.closest('#tabs, #mini, #toast')) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    return render();
  }
  if (state.view !== 'wish' || state.wishChange == null || overlay) return;
  const t = ev.target;
  if (t.closest('.w-change') || t.closest(`.w-item[data-k="${state.wishChange}"] .w-links`)) return;
  state.wishChange = null;
  if (t.closest('#tabs, #mini, #toast')) return;
  ev.preventDefault();
  ev.stopImmediatePropagation();
  render();
}, true);
document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el) {
    if (ev.target.id === 'overlay' && (overlay === 'settings' || overlay === 'lift' || overlay === 'shape' || overlay === 'road' || overlay === 'hearts' || overlay === 'dup' || overlay === 'fill' || overlay === 'start' || overlay === 'gem')) {
      if (overlay === 'fill') return setAskNo(); // a tap outside: "I'm good"
      if (overlay === 'start') return startAt(false); // a tap outside picks up at the song
      overlay = null;
      render();
    }
    // What next card (owner, Dec 27): a tap outside at the end goes back to your show; mid-comparison it just closes
    if (ev.target.id === 'overlay' && overlay === 'after') afterOutside();
    return;
  }
  const a = el.dataset.action;
  clearTimeout(afterTimer);
  switch (a) {
    case 'go':
      if (el.dataset.view === 'wish' && (el.classList.contains('wcoin') || el.classList.contains('tab')) && state.view !== 'wish' && coinWaveDue() && coinOk()) {
        // the coin's way in (owner, Dec 21): centre, grow, spin, ripples, white, then My Night
        try { localStorage.setItem(LS_COIN_DAY, new Date().toDateString()); } catch {}
        return playCoinWave(coin('wave'), el.querySelector('svg').getBoundingClientRect().width, () => go('wish'));
      }
      return go(el.dataset.view);
    case 'shuffle-mode': {
      const touring = state.ghost?.shuffle && (state.cur >= 0 || state.resume);
      if (touring && state.ghost.shufMode === el.dataset.mode) return;
      state.shuffleMode = el.dataset.mode;
      try { localStorage.setItem(LS_SHUFFLE, JSON.stringify(state.shuffleMode)); } catch {}
      if (state.shufTour && !pickedTour(el.dataset.mode)) { state.shufTour = null; try { localStorage.setItem(LS_SHUF_TOUR, 'null'); } catch {} }
      if (touring) {
        retuneShuffle(el.dataset.mode, 0, { ...shufOpts(el.dataset.mode), restart: true });
        const md = el.dataset.mode;
        if (!(state.shufBetty && !bettyOk(md))) toast(`Now the tour ${md === 'up' ? `heads toward ${readyYears().at(-1)}` : md === 'down' ? `heads toward ${readyYears()[0]}` : `stays in ${shuffleLabel(md)}`}.`);
      }
      if (state.shufBetty && !bettyOk(el.dataset.mode)) toast(bettyNote(el.dataset.mode), 5000);
      return render();
    }
    case 'shuffle-start': return startShuffle();
    case 'shuffle-what': {
      const v = el.dataset.v === '1';
      const g = state.ghost;
      const touring = g?.shuffle && (state.cur >= 0 || state.resume);
      if (touring ? !!g.shufWhole === v : state.shufWhole === v) return;
      return setShufSwitch(true, v);
    }
    case 'shuffle-tour': {
      const t = el.dataset.tour || null;
      const g = state.ghost;
      const touring = g?.shuffle && (state.cur >= 0 || state.resume);
      if (touring && (g.shufTour || null) === t) return;
      state.shufTour = t;
      try { localStorage.setItem(LS_SHUF_TOUR, JSON.stringify(t)); } catch {}
      if (touring) {
        retuneShuffle(g.shufMode, 0, { ...shufOpts(g.shufMode, g.shufWhole, g.shufBetty, t), restart: true });
        toast(t ? `Now: the ${tourName(t)}, night by night.` : `Now: all of ${shuffleLabel(g.shufMode)}.`);
      } else prepShuffle().catch(() => {});
      return render();
    }
    case 'heart-to-wish':
      if (!state.wish.items.length) return heartToWish(+el.dataset.i);
      state.heartsOne = +el.dataset.i;
      overlay = 'hearts';
      return renderOverlay();
    case 'dup-swap': { const { i } = state.dup; overlay = null; renderOverlay(); return heartToWish(i, true); }
    case 'dup-keep': overlay = null; return renderOverlay();
    case 'set-ask-yes': return setAskYes();
    case 'set-ask-no': return setAskNo();
    case 'toast-undo': {
      if (!toastUndo) return;
      const u = toastUndo;
      toastUndo = null;
      if (typeof u === 'function') u(); // a Saved item put back
      else { state.wish = JSON.parse(u); saveWish(); render(); } // the Miracle Set as it was
      return toast('Undone');
    }
    case 'shuffle-change': state.shuffleSetup = true; if (state.view !== 'shuffle') return go('shuffle'); return render();
    case 'shuffle-keep': state.shuffleSetup = false; return render();
    case 'tour-all': state.tourAll = true; return render();
    case 'wish-all-nights': state.wishAllNights = true; return state.wishChange != null ? render() : refreshPart('.w-found');
    case 'wish-nevermind': // close Add a song (owner's pick A, Dec 26)
      state.wishQuery = ''; state.wishAllNights = false;
      $('.w-search')?.blur();
      return render();
    case 'wish-change': {
      const k = +el.dataset.i;
      state.wishChange = state.wishChange === k ? null : k;
      state.wishAllNights = false;
      render();
      if (state.wishChange == null) return;
      return requestAnimationFrame(() => document.querySelector(`.w-item[data-k="${k}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    }
    case 'play-show':
      if (state.cur < 0) playEntry(0);
      return go('playing');
    case 'reshuffle':
      // same setlist, new nights: a revealed show stays revealed, a mystery stays a mystery (and keeps your guess)
      setGhost(buildGhostShow(state.era, template(), (Math.random() * 2 ** 32) >>> 0, { bestSound: state.bestSound, keepSegues: state.keepSegues }), { keepMystery: true });
      toast('Rebuilt from a new set of nights.');
      return render();
    case 'surprise': surprise(); return render();
    case 'era': return switchEra(el.dataset.era);
    case 'whole-night': {
      const pos = el.dataset.pos === '' || el.dataset.pos == null ? null : +el.dataset.pos;
      return playOriginal(el.dataset.date, state.eraKey, pos, el.dataset.tag === '1' ? pos : null);
    }
    case 'back-mix': return backToMix();
    case 'rebuild-this': return rebuildThis();
    case 'toggle': return togglePlay(true);
    case 'next': return next();
    case 'prev': return prev();
    case 'jump': {
      const i = +el.dataset.i;
      const qi = state.queue.findIndex((e) => e.items.includes(i));
      if (qi >= 0) {
        // the song you're on (paused, or saved from last time): carry on from where you left off, don't restart
        // it (owner, Dec 19); playing already: leave it playing
        const onIt = qi === (state.resume ? state.resume.entry : state.cur);
        if (onIt && !state.playing) togglePlay(true);
        else if (!onIt) playEntry(qi);
        if (state.view === 'playing') window.scrollTo({ top: 0, behavior: 'smooth' });
        else go('playing'); // tapped on the Tonight card: show what's playing
      } else toast('No recording of this song was found.');
      return;
    }
    case 'save': return toggleSave();
    case 'toggle-sources': return setSources(!state.showSources);
    case 'open-saved': return openSaved(+el.dataset.i);
    case 'save-song': return toggleSongSave();
    case 'open-saved-song': return openSavedSong(+el.dataset.i);
    case 'versions': {
      const i = +el.dataset.i;
      state.versionsOpen = state.versionsOpen === i ? null : i;
      const s = state.savedSongs[i];
      if (state.versionsOpen === i && !eras[s.date.slice(0, 4)]) loadEra(s.date.slice(0, 4)).then(render, () => toast("Couldn't load that year."));
      return render();
    }
    case 'versions-span': {
      state.versionsSpan = el.dataset.span;
      if (state.versionsSpan === 'years' && !readyYears().every((y) => eras[y])) loadAll().then(render, () => toast("Couldn't load the other years."));
      return render();
    }
    case 'wish-year': {
      const y = el.dataset.year;
      const ys = state.wish.years;
      const add = y === 'all' ? [] : yearsOf(y);
      state.wish.years = y === 'all' ? [] : add.every((x) => ys.includes(x)) ? ys.filter((x) => !add.includes(x)) : [...new Set([...ys, ...add])].sort();
      if (state.wish.years.length === readyYears().length) state.wish.years = [];
      saveWish();
      return render();
    }
    case 'wish-whole': {
      const k = +el.dataset.i;
      const n = wishNight(state.wish.items[k], k);
      if (!n) return;
      keepWishBack(isWish() && state.cur >= 0 ? curItem()?.wishK ?? k : k);
      return playOriginal(n.date, n.date.slice(0, 4), n.srcPos, n.srcPos);
    }
    case 'wish-back': {
      const b = state.wishBack;
      state.wishBack = null;
      await playWish(b?.k ?? null, b?.given);
      return go('playing');
    }
    case 'wish-song':
      state.wishQuery = `${el.dataset.name} `;
      render();
      return $('.w-search')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    case 'wish-add': return wishAdd(el.dataset.name, el.dataset.date, +el.dataset.pos, el.dataset.betty === '1');
    case 'wish-betty': {
      state.wish.betty = !state.wish.betty;
      saveWish();
      toast(state.wish.betty ? 'Betty boards only. Songs already in your set stay as they are.' : 'Every night is back.', 3500);
      return render();
    }
    case 'wish-play-at': {
      const k = +el.dataset.i;
      const x = state.wish.items[k];
      if (wishNow(x)) return; // already playing
      // the set is playing and has this song: jump to it the way a tap on Now playing does (a blend from memory, no
      // restart), then line the songs after it up with the page's order
      if (isWish() && state.cur >= 0) {
        const g = state.ghost;
        const item = g.items.findIndex((it) => (x.date ? it.date === x.date && it.srcPos === x.srcPos : it.wishK === k || it.name === x.name));
        const entry = item < 0 ? -1 : state.queue.findIndex((e) => e.items.includes(item));
        if (entry >= 0) {
          playEntry(entry);
          clearTimeout(liveTimer);
          liveTimer = setTimeout(liveWish, 1500);
          return render();
        }
      }
      return playWish(k);
    }
    case 'wish-remove': {
      const snap = wishSnap();
      const [gone] = state.wish.items.splice(+el.dataset.i, 1);
      saveWish();
      render();
      return toast(`${gone?.name || 'Song'} taken out`, 3500, snap);
    }
    case 'wish-save': toggleWishSave(); return render();
    case 'open-saved-wish': return openSavedWish(+el.dataset.i);
    case 'saved-wish-name': return nameWish(state.savedWishes[+el.dataset.i]);
    case 'wish-name': return nameWish(wishEntry());
    case 'del-saved-wish': return delSaved(state.savedWishes, +el.dataset.i, LS_WISHES, 'Miracle Set');
    case 'saved-all': state.savedAll.add(el.dataset.key); return render();
    case 'come-down': {
      // psychedelic mode off (trip.js; the words show only while it's on) under the app's one light to white, rising
      // from the words (owner, Dec 23: "the peach to white at the end when come down is tapped")
      comeDown(el);
      return;
    }
    case 'wish-clear':
      if (state.ghost?.wish) state.ghost.detached = true; // the set playing plays on; the new one is separate
      state.wish.items = [];
      state.wish.split = false;
      state.setDeclined = null; // a new set can be offered again
      delete state.wish.savedId; // a new set gets its own copy in Saved
      saveWish();
      return render();
    case 'wish-play':
      if (state.wish.fresh && coinOk()) {
        // a new set's first Play: the coin grants the wish while the first song starts under it (started inside the tap)
        state.wish.fresh = false;
        saveWish();
        const c = document.querySelector('.w-head .wcoin svg');
        playCoinWave(coin('wave'), c ? c.getBoundingClientRect().width : 80, () => {}, { cover: true });
        return playWish();
      }
      if (state.wish.fresh) { state.wish.fresh = false; saveWish(); }
      return playWish();
    case 'wish-sets':
      state.setsOpen = !state.setsOpen;
      render();
      if (state.setsOpen) document.querySelector('.w-bar')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    case 'wish-sets-off': { // back to one set, the songs in the order shown
      const w = state.wish;
      w.items = myOrder().map(({ x }) => { const { part, ...rest } = x; return rest; });
      w.split = false;
      state.setsOpen = false;
      saveWish();
      return render();
    }
    case 'shape-open': overlay = 'shape'; return renderOverlay();
    case 'stub-open': {
      state.stubFinding = true;
      state.stubQuery = '';
      render();
      window.scrollTo(0, 0);
      $('.stub-search')?.focus(); // in the tap itself, so the phone's keyboard opens
      if (!setlistsReady()) loadSetlists().then(() => { const f = $('.stub-found'); if (state.stubFinding && f) f.innerHTML = stubResults(); }, () => toast("Couldn't load the setlists. Check your connection."));
      return;
    }
    case 'stub-pick':
      $('.stub-search')?.blur();
      state.stubFinding = false;
      state.stub = el.dataset.date;
      stubPickCache.delete(state.stub); // a new deal each time the stub opens
      render();
      return window.scrollTo(0, 0);
    case 'stub-close': state.stub = null; state.stubFinding = false; render(); return window.scrollTo(0, 0);
    case 'stub-save': toggleStub(); return render();
    case 'stub-play': return playStub(+(el.dataset.k || 0));
    case 'mix-jump': return backToMix({ at: +el.dataset.i });
    case 'tour-jump': { const k = +el.dataset.e; if (k === state.cur) return go('playing'); playEntry(k); return render(); }
    case 'stub-whole': { // a stub song's own night, complete, from that song
      const sh = setlists.byDate.get(state.stub);
      const r = sh && stubPicks(sh)[+el.dataset.k];
      if (!r?.pick) return;
      await playOriginal(r.pick.date, r.pick.date.slice(0, 4), r.pick.srcPos, r.pick.srcPos);
      state.stubBack = sh.date;
      return render();
    }
    case 'stub-real': { // the ticket: the real show (owner, Dec 27), here when we have it, else on Relisten
      const sh = setlists.byDate.get(state.stub);
      if (!sh) return;
      if (!stubOurs(sh)) return window.open(relistenUrl(sh.day), '_blank', 'noopener');
      await playOriginal(sh.day, sh.day.slice(0, 4), 0);
      state.stubBack = sh.date;
      return render();
    }
    case 'stub-back-to': {
      state.stubFinding = false;
      state.stub = state.stubBack;
      state.stubBack = null;
      go('wish');
      return window.scrollTo(0, 0);
    }
    case 'open-stub': state.stubFinding = false; state.stub = state.stubs[+el.dataset.i].date; stubPickCache.delete(state.stub); go('wish'); return window.scrollTo(0, 0);
    case 'del-stub': { const t = state.stubs[+el.dataset.i]; return delSaved(state.stubs, +el.dataset.i, LS_STUBS, t ? `Stub for ${fmtDate(t.date.slice(0, 10))}` : 'Stub'); }
    case 'shape-off': case 'shape-hide':
      overlay = null;
      renderOverlay();
      if (a === 'shape-hide') { state.setsOpen = false; return render(); }
      { const w = state.wish; w.items = myOrder().map(({ x }) => { const { part, ...rest } = x; return rest; }); w.split = false; w.noSets = true; state.setsOpen = false; state.wishSug = null; saveWish(); }
      return render();
    case 'sets-on': state.wish.noSets = false; saveWish(); return render();
    case 'wish-sug': { // a set's name: songs often played in that set in the years picked (owner, Dec 28)
      const n = +el.dataset.set;
      state.wishSug = state.wishSug === n ? null : n;
      state.wishSugSong = null;
      state.wishAllNights = false;
      render();
      if (state.wishSug === n) offerOnSetTap(n);
      return;
    }
    case 'wish-sug-song': state.wishSugSong = state.wishSugSong === el.dataset.name ? null : el.dataset.name; state.wishAllNights = false; return render();
    case 'shape-close': overlay = null; return renderOverlay();
    case 'shape-boys': overlay = null; renderOverlay(); return boysLineUp();
    case 'shape-self':
      overlay = null;
      renderOverlay();
      state.setsOpen = true;
      render();
      return document.querySelector('.w-bar')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    case 'wish-undo':
      if (state.wishUndo) Object.assign(state.wish, JSON.parse(state.wishUndo));
      state.wishUndo = null;
      saveWish();
      return render();
    case 'wish-hearts':
      state.heartsOne = null;
      if (!state.wish.items.length) return wishFromHearts();
      overlay = 'hearts';
      return renderOverlay();
    case 'hearts-add': overlay = null; renderOverlay(); return state.heartsOne != null ? heartToWish(state.heartsOne) : wishFromHearts();
    case 'hearts-new': overlay = null; renderOverlay(); return heartsNew(state.heartsOne);
    case 'new-versions': versionsFor(state.savedSongs[+el.dataset.i], +el.dataset.i, true); return render();
    case 'play-versions': return playVersions(+el.dataset.i, +el.dataset.k);
    case 'del-saved-song':
      state.versionsOpen = null;
      return delSaved(state.savedSongs, +el.dataset.i, LS_SONGS, state.savedSongs[+el.dataset.i]?.name.split(' > ')[0] || 'Song');
    case 'save-tour': return toggleTour();
    case 'last-tour-play': {
      const t = state.lastTour;
      if (!t) return;
      return startVersions([], t.items, 0, { title: 'On Tour', sub: shuffleLabel(t.meta.shufMode) }, {}, shuffleMaker(t.items, t.meta), { startItem: t.items.length - 1, stay: true });
    }
    case 'open-saved-tour': return playSavedTour(+el.dataset.i);
    case 'del-saved-tour': return delSaved(state.savedTours, +el.dataset.i, LS_TOURS, 'Tour');
    case 'del-saved': return delSaved(state.saved, +el.dataset.i, LS_SAVED, 'Setlist');
    case 'mystery-open': overlay = 'mystery'; return render();
    case 'settings': overlay = 'settings'; return render();
    case 'show-all': state.showAll = !state.showAll; return render();
    case 'tester-mark': return testerMark(el.dataset.k);
    case 'tester-share': return testerShare();
    case 'tester-undo': return testerUndo();
    case 'copy-log': {
      const text = player.log.join('\n') + '\n' + navigator.userAgent;
      try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into a message to Claude.'); }
      catch { toast('Copy didn\'t work: press and hold the log text to copy it.'); }
      return;
    }
    case 'close-overlay': overlay = null; return render();
    case 'gem': state.gemAsk = { date: el.dataset.date, pos: el.dataset.pos != null ? +el.dataset.pos : null }; overlay = 'gem'; return render();
    case 'welcome-go': return welcomeGo();
    case 'road-back': overlay = null; return backToMix({ play: true });
    case 'tonight-play': return backToMix({ play: true });
    case 'tonight-new': return newMix();
    case 'mix-era': {
      const e = ERAS.find((x) => x.key === el.dataset.era);
      if (!e?.ready) return toast(`${e.label} is coming soon, once its recordings have been checked.`);
      return newMix({ year: e.key });
    }
    case 'mix-reshuffle': return newMix({ same: true });
    case 'mix-save': onMix(() => toggleSave(false)); return render();
    case 'mix-reveal': liftMix = true; overlay = 'lift'; return renderOverlay(); // asks first, as on the normal page
    case 'done-comparing': overlay = 'after'; state.afterMode = 'mid'; return render();
    case 'after-night': {
      overlay = null;
      const pos = +el.dataset.pos;
      if (isWish()) keepWishBack(curItem()?.wishK); // back to the song that was playing
      // the complete show from its start (a Miracle Set song's night: from that song); the song stays marked in its setlist
      return playOriginal(el.dataset.date, el.dataset.date.slice(0, 4), el.dataset.start != null ? +el.dataset.start : 0, pos);
    }
    case 'after-back': overlay = null; return backToMix({ play: true });
    case 'start-here': return startAt(false);
    case 'start-top': return startAt(true);
    case 'after-find':
      overlay = null;
      return go('saved');
    case 'guess': {
      const d = el.dataset.date;
      const h = (state.ghost.helps ||= { crossed: [], wrong1: null, open: {} });
      if (h.crossed.includes(d) || h.wrong1 === d) return;
      // a first wrong pick says hot or cold and gives one more try (owner, Dec 22)
      if (!h.wrong1 && d !== template()?.date) h.wrong1 = d;
      state.guess = d;
      persist();
      return render();
    }
    case 'clue': {
      if (!state.guess) return; // not shown before a guess (owner, Dec 30)
      const h = (state.ghost.helps ||= { crossed: [], wrong1: null, open: {} });
      h.open[el.dataset.key] = true;
      const tpl = template();
      if (tpl && CLUE_KINDS[el.dataset.key]) (h.clues ||= {})[el.dataset.key] ||= pickClue(tpl, el.dataset.key);
      persist();
      return render();
    }
    case 'reveal': liftMix = false; overlay = 'lift'; return renderOverlay();
    case 'reveal-now':
      overlay = null; renderOverlay();
      if (liftMix && state.mix) {
        // your Estimated Setlist on Tonight while something else plays: the same curtain (owner, Dec 29), the music plays on
        liftMix = false;
        state.mix.revealed = true;
        persist();
        const c = onMix(() => { revealSaved(state.ghost); return curtainFor(false); });
        render();
        $('#overlay').scrollTop = 0;
        return playCurtain(c);
      }
      return reveal();
    case 'lift-cancel': overlay = null; return renderOverlay();
  }
});

document.addEventListener('change', (ev) => {
  if (ev.target.dataset.action === 'sources') return setSources(ev.target.checked);
  if (ev.target.dataset.action === 'shuffle-betty') return setShufSwitch(false, ev.target.checked);
  if (ev.target.dataset.action === 'enhanced') {
    try { localStorage.setItem(LS_ENHANCED, JSON.stringify(ev.target.checked)); } catch {}
    persist();
    try { sessionStorage.setItem(SKIP_OPENING, '1'); } catch {}
    return location.reload();
  }
  if (ev.target.dataset.action === 'keep-segues') {
    state.keepSegues = ev.target.checked;
    try { localStorage.setItem(LS_KEEP, JSON.stringify(state.keepSegues)); } catch {}
    return;
  }
  if (ev.target.dataset.action === 'tester') {
    state.tester = ev.target.checked;
    try { localStorage.setItem(LS_TESTER, JSON.stringify(state.tester)); } catch {}
    return;
  }
  if (ev.target.dataset.action === 'best-sound') {
    state.bestSound = ev.target.checked;
    try { localStorage.setItem(LS_BEST, JSON.stringify(state.bestSound)); } catch {}
    return;
  }
  if (ev.target.dataset.action === 'mystery') {
    state.mystery = ev.target.checked;
    state.revealed = false;
    state.guess = null;
    if (state.mix) { state.mix.revealed = false; state.mix.guess = null; }
    persist();
    render();
  }
});

// Typing in a search box redraws only the results under it, never the box itself: redrawing the box made the iPhone
// keyboard drop back to letters after every digit (owner, Dec 21: "only allows one number to be typed").
function refreshPart(sel) {
  const tmp = document.createElement('div');
  tmp.innerHTML = wishView();
  const fresh = tmp.querySelector(sel);
  const here = $(sel);
  if (fresh && here) here.innerHTML = fresh.innerHTML;
  else render();
}
document.addEventListener('input', (ev) => {
  const a = ev.target.dataset.action;
  if (ev.target.id === 'progress') {
    // the phone's own slider moving under a touch that isn't a sideways drag (a tap, a scroll): put the spot back
    if (touchedBar()) { updateProgress(); return; }
    scrubbing = true;
    const bar = ev.target;
    const d = +bar.max;
    bar.style.setProperty('--pct', `${d ? (+bar.value / d) * 100 : 0}%`);
    $('#t-now').textContent = fmtTime(+bar.value);
  } else if (a === 'stub-search') {
    state.stubQuery = ev.target.value;
    const f = $('.stub-found');
    if (f) f.innerHTML = stubResults();
  } else if (a === 'wish-search') {
    state.wishQuery = ev.target.value;
    state.wishAllNights = false;
    refreshPart('.w-found');
    const nm = $('.w-nevermind');
    if (nm) nm.hidden = !state.wishQuery.trim();
  }
});

document.addEventListener('change', (ev) => {
  if (ev.target.id !== 'progress' || barDrag || touchedBar()) return; // a finger on the bar seeks on lifting (below)
  scrubbing = false;
  player.seek(+ev.target.value);
  updateProgress();
});
// The bar under a finger (owner, Dec 28: moving it "doesn't work reliably"): an iPhone slider moves only when its 14 px dot
// is grabbed exactly, and a touch on the line beside it did nothing. Now a touch anywhere on the bar's 32 px tall strip
// puts the spot there, a drag follows the finger, and the song moves once, when the finger lifts.
let barDrag = null;
const barValue = (bar, x) => {
  const r = bar.getBoundingClientRect();
  return Math.max(0, Math.min(1, (x - r.left) / Math.max(1, r.width))) * +bar.max;
};
const barShow = (bar, v) => {
  bar.value = v;
  const d = +bar.max;
  bar.style.setProperty('--pct', `${d ? (v / d) * 100 : 0}%`);
  const tn = $('#t-now');
  if (tn) tn.textContent = fmtTime(v);
};
// Only a sideways drag moves the song (owner, Dec 31: a tap or a scroll swipe that happened to start on the bar moved it):
// a finger on the bar waits; once it has moved 10 px more sideways than up or down the spot follows it, and the song moves
// when it lifts. A tap, or a swipe up or down, does nothing to the song (the page scrolls: `touch-action: pan-y`).
const BAR_SLOP = 10;
let barTouchAt = -1e9;
const touchedBar = () => performance.now() - barTouchAt < 1500; // a finger was on the bar just now (not the keyboard)
document.addEventListener('pointerdown', (ev) => {
  const bar = ev.target;
  if (bar.id !== 'progress' || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  barDrag = { id: ev.pointerId, bar, x: ev.clientX, y: ev.clientY, on: false };
  barTouchAt = performance.now();
}, true);
document.addEventListener('pointermove', (ev) => {
  if (!barDrag || ev.pointerId !== barDrag.id) return;
  if (!barDrag.on) {
    const dx = Math.abs(ev.clientX - barDrag.x);
    const dy = Math.abs(ev.clientY - barDrag.y);
    if (dy > BAR_SLOP && dy >= dx) { barDrag = null; return; } // a scroll: leave the song alone
    if (dx < BAR_SLOP || dx < dy) return;
    barDrag.on = true;
    scrubbing = true;
    try { barDrag.bar.setPointerCapture(ev.pointerId); } catch {}
  }
  ev.preventDefault();
  barShow(barDrag.bar, barValue(barDrag.bar, ev.clientX));
}, true);
for (const end of ['pointerup', 'pointercancel']) {
  document.addEventListener(end, (ev) => {
    if (!barDrag || ev.pointerId !== barDrag.id) return;
    const { bar, on } = barDrag;
    barTouchAt = performance.now();
    const v = on && end === 'pointerup' ? barValue(bar, ev.clientX) : null;
    barDrag = null;
    scrubbing = false;
    if (v != null && bar.isConnected) player.seek(v);
    updateProgress();
  }, true);
}

// -------------------------------------------------------------------- boot ---
/**
 * If this page is an old saved copy (an old tab, or a Home Screen icon), load the newest one.
 * Tries once per build, so a failing check can never cause a reload loop.
 */
/** Resolves true when the page is being replaced by the newest version. */
async function checkForUpdate({ opening = null, quiet = false } = {}) {
  if (typeof __BUILD__ === 'undefined' || location.hostname === 'localhost') return false;
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const { build } = await r.json();
    if (!build || build === __BUILD__) return;
    const key = 'estimated-setlist:updated-to';
    // the same update isn't offered again for 2 minutes (a page just reloaded into it may still be the old one for a
    // moment), but after that it is: never stuck on an old version until the app is closed (owner, Dec 21)
    const [was, at] = (sessionStorage.getItem(key) || '').split('|');
    if (was === build && Date.now() - +at < 120000) return;
    sessionStorage.setItem(key, `${build}|${Date.now()}`);
    const u = new URL(location.href);
    u.searchParams.set('v', build);
    // Found while the title is still alone on black (the usual case: the check takes a moment): reload at once, and
    // the new page plays the opening from the same black title, so nothing flashes (owner, Dec 20).
    // Opened from the Home Screen icon: never reload (owner, Dec 20: the reload showed Safari's address bar for a
    // moment). The phone has already kept the new version (sw.js), so the next open is the new one.
    // (and never in the middle of the music: then the button too)
    const fromIcon = quiet || navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    if (fromIcon || (opening && performance.now() - openedAt > TITLE_ONLY_MS)) {
      // found too late to swap pages unseen: no reload now (owner, Dec 20: any white is jarring), but a small
      // "Update ready" button. From the icon the iPhone usually resumes the page it kept in the background, so
      // without it an update could take days to arrive.
      sessionStorage.removeItem(key);
      updateButton(u);
      return false;
    }
    location.replace(u.toString());
    return true;
  } catch {}
  return false;
}
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && checkForUpdate({ quiet: state.playing }));

/** A small button at the top: the new version is ready, tap to switch to it (no surprise reloads). */
function updateButton(u) {
  if (document.getElementById('update-ready')) return;
  const b = document.createElement('button');
  b.id = 'update-ready';
  b.type = 'button';
  b.innerHTML = '<b>Update ready</b><span>tap to refresh</span>';
  b.addEventListener('click', () => {
    player.note(`Update ready tapped: refreshing to the version of ${u.searchParams.get('v')}`);
    try { sessionStorage.setItem(SKIP_OPENING, '1'); } catch {}
    // if the website still hands back the old version for a few minutes after a deploy, don't offer the same update again
    try { sessionStorage.setItem('estimated-setlist:updated-to', `${u.searchParams.get('v')}|${Date.now()}`); } catch {}
    savePosition();
    location.replace(u.toString());
  });
  document.body.appendChild(b);
}

(async function boot() {
  if (!localStorage.getItem(LS_WELCOMED)) { overlay = 'welcome'; renderOverlay(); }
  const saved = load(LS_STATE, {});
  state.mystery = saved.mysteryOn ?? true; // Mystery mode is the default
  state.eraKey = /^\d{4}$/.test(saved.eraKey || '') && groupOf(saved.eraKey)?.ready ? saved.eraKey : '1977';
  try {
    await loadGroup(state.eraKey);
    state.era = await loadEra(state.eraKey);
    await Promise.all(state.saved.map((s) => loadEra(s.eraKey).catch(() => null)));
  } catch (err) {
    $('#view').innerHTML = `<p class="empty">Couldn't load the setlists. Check your connection and reload.</p>`;
    return;
  }
  const g = saved.ghost;
  // a show from several years (Miracle Set, On Tour, Same song) needs every year: on a poor connection one could fail, and
  // the show was dropped for a new Estimated Setlist (owner, Dec 23: "a miracle set was just on and now it's on an estimated
  // setlist", after several Update ready reloads with stalls); ask again before giving up
  if (g?.era === 'mix') {
    for (let t = 0; t < 3 && state.era?.era !== 'mix'; t++) {
      state.era = await loadAll().catch(() => state.era);
      if (state.era?.era !== 'mix') await new Promise((r) => setTimeout(r, 1500));
    }
  }
  const valid = g && (g.era === state.eraKey || g.era === 'mix') && state.era.byDate[g.template] &&
    g.items.every((it) => it.kind === 'none' || state.era.byDate[it.date]?.flat[it.srcPos]?.name === it.name &&
      state.era.byDate[it.date].trackAt?.[it.srcPos] != null);
  let rebuilt = false;
  if (!valid && g?.wish && state.wish.items.length && state.era?.era === 'mix') {
    // a Miracle Set that can't be put back as it was is rebuilt from the Miracle Set page, never swapped for another show
    try {
      await loadSongIndex();
      const given = new Map(g.items.filter((it) => it.date).map((it) => [it.name, { date: it.date, srcPos: it.srcPos }]));
      const list = wishList(given);
      if (list.length) {
        const ng = wishMaker(list)(state.era);
        Object.assign(ng, { title: 'Miracle Set', sub: `${list.length} songs, each from the night you chose` });
        setGhost(ng, { keepMystery: true });
        state.mix = saved.mix || null;
        rebuilt = true;
        player.note('the Miracle Set was rebuilt on opening (it no longer matched the data)');
      }
    } catch {}
  }
  if (rebuilt) { /* the Miracle Set, ready to play */ } else if (valid) {
    setGhost(g, { keepMystery: true });
    state.revealed = !!saved.revealed;
    state.guess = saved.guess ?? null;
    if (g.original) {
      state.mix = saved.mix || null;
      state.fromPos = saved.fromPos ?? null;
    }
    restorePosition();
  } else {
    if (g) player.note(`the show that was on couldn't be put back (${g.wish ? 'a Miracle Set' : g.shuffle ? 'On Tour' : g.versions ? 'Same song' : 'a show'}): a new Estimated Setlist`);
    surprise();
  }
  // reopen on the page you were last on (owner, Dec 31); Playing only with something to play
  const lastView = load(LS_LAST_VIEW, null);
  if (TAB_VIEWS.includes(lastView) && (lastView !== 'playing' || state.cur >= 0 || state.resume)) state.view = lastView;
  render();
})();

// Typing in a search box (owner, Dec 21: on the Miracle Set the matches sat under the keyboard and the bar above it):
// lift the box to the top of the screen, with room below it, so the matches show between the box and the keyboard.
let typingOff = 0;
function liftSearch(el) {
  // below the clock and island, where iOS blurs (the same + 30 px as the pages' titles)
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top)';
  document.body.append(probe);
  const safe = parseFloat(getComputedStyle(probe).paddingTop) || 0;
  probe.remove();
  const top = safe ? safe + 30 : 12;
  // the box's own label comes up with it (owner, Dec 21: "Add a song" sat in the blur)
  const lab = el.previousElementSibling?.matches('.w-lab') ? el.previousElementSibling : el;
  const go = () => { if (document.activeElement === el) window.scrollBy(0, lab.getBoundingClientRect().top - top); };
  go(); setTimeout(go, 350); setTimeout(go, 700); // again once the keyboard is up (the phone scrolls the page itself)
}
document.addEventListener('focusin', (ev) => {
  if (!ev.target.matches?.('input.search')) return;
  clearTimeout(typingOff);
  document.body.classList.add('typing');
  liftSearch(ev.target);
});
document.addEventListener('focusout', (ev) => {
  if (!ev.target.matches?.('input.search')) return;
  // after a tap on a match has landed: taking the room away can move the page
  typingOff = setTimeout(() => document.body.classList.remove('typing'), 800);
});

// Shuffle's first song, ready in memory a few seconds after the app opens (Start then plays at once)
setTimeout(() => prepShuffle().catch(() => {}), 6000);
