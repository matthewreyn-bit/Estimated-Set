// Player: two "decks" (audio elements) take turns, so the next part of the show is loaded
// while the current one plays.
//
// The queue is split into units:
//  - With Media Source support (most browsers), a unit is a run of consecutive files from
//    the same tape (a segue, or songs that follow each other on one recording). Its files
//    are streamed into one deck as one continuous track, with the MP3 padding trimmed, so
//    segues flow exactly as recorded (see mse.js).
//  - Without it, or if streaming fails, each file is its own unit and same-tape files are
//    joined with a straight cut a few hundredths of a second early.
// Between units from different nights the next deck starts ~2 s early and the two are
// crossfaded.
// When streaming works, both decks are routed through Web Audio: a gain per deck does the
// crossfade (iPhones don't let a page change an <audio> element's volume, so this is the only
// way to fade there) and a second gain evens out the level between tapes (prefetch.js). If
// that routing turns out silent on some device, the player drops it for good and falls back
// to element volume (or straight cuts on iOS).
// If timers are slowed in the background, the 'ended' event still moves on.

import { MseStream, mseSupported, parseMp3Head } from './mse.js';
import { leadFor } from './lead.js';
import { createPrefetcher, levels, openings, resolved, midStart, TAIL, hasTapeLevel, gainForTape, fetchTailBytes } from './prefetch.js';
import { locate, bytesFor } from './bridge.js';

const NO_CUT_FADE = 7;
const CROSSFADE = 2.0; // seconds, between different nights when nothing is known about where the music is
// Changing nights like a live tape (owner, Dec 20: "a bit of crowd noise between... like a tape from a live show,
// not a studio album"): the old song keeps more of its applause, the new one starts on the crowd before its first
// note, and the blend happens over the crowd, so the new song's first note is always at full volume.
// PRE: owner, Dec 28 was 12 (was 9); since Dec 29 it varies per file, 10-25 s, `leadFor` in lead.js
// seconds of applause kept on top of the analysis' 2 s after the last note (owner, Dec 28: songs "cut off before they are
// actually finished"; at 1 the 3 s fade-out began right on the last note). Now the song rings out and about 4 s of its own
// applause plays before the fade; when the next song has no crowd of its own, more of this one's (up to RING_DRY)
const RING_MORE = 16; // owner, Jan 2: a bit more (was 12); still never past the analysed gap less 3 s, so never into the tease of what followed
const RING_MORE_WAS = 12; // owner, Dec 29: the old song's crowd "still a bit short" (was 5, then 8; Betty log: still cut short); applause comes first, the teasing tuning later
const RING_DRY = 18; // was 8, then 11
// before a set break or the encore the song's own tape runs on up to this long after the analysis' 2 s (owner, Dec 29:
// the band's talk, "we're going to take a break...", was cut off), still never into what follows the gap
const SET_RING = 30;
const OUT_FADE = 7; // owner, Dec 29: a longer fade of the old song's crowd under the new one (was 3, then 4.5) // seconds the old song's applause takes to fade under the new one
// Owner, Dec 28: soundboard to audience tape (or back) was very noticeable. There the old song keeps 3 s more applause,
// fades out over 6 s, and the new tape's crowd fades in over up to 4 s, so the ear moves into the other room over the crowd.
const ROOM_RING = 3;
const ROOM_OUT = 6;
const ROOM_IN = 4;
const SKIP_BLEND = 0.3; // seconds, when the listener skips to a song already in memory
// a skip starts this many seconds before the first note, not a change's 12 s of crowd (owner, Dec 31: after a skip, the
// crowd and the band's tuning ran so long that the song seemed to start, then start over)
const SKIP_PRE = 3;
const JOIN_LEAD = 0.06; // seconds early to start the next file on the same tape (plain mode)
const TICK = 50; // ms
const BRIDGE_SECS = 30; // seconds of the next song's opening kept in memory (iPhone, see bridge.js)
const FIRST_PRE = 10; // seconds of crowd at most before the first note of the show's first song, when it's known
const CHUNK = 640 * 1024; // bytes of a song fetched at a time while it plays from memory (~25 s)
const OVERLAP = 128 * 1024; // bytes each piece repeats of the one before, to find the exact join
const AHEAD = 45; // seconds of music kept ready ahead of what's playing (was 25: owner's log, Dec 21, one slow download
// emptied it and the song reloaded with 3-12 s of silence)
const PIECE_WAIT = 6000; // ms a piece of a song may take to download before it is asked for again (was 10 s; owner's log, Dec 21)

function canFadeVolume() {
  try {
    const a = document.createElement('audio');
    a.volume = 0.5;
    const iOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return a.volume === 0.5 && !iOS;
  } catch {
    return false;
  }
}

/** Safari, and every browser on iPhone/iPad (they all use Apple's engine). */
export function appleWebKit() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const iOS = /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return iOS || (/Safari\//.test(ua) && !/Chrome|Chromium|Edg|Android/.test(ua));
}

const LS_NO_WEBAUDIO = 'estimated-setlist:no-webaudio';
const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;

/**
 * enhanced: stream every song (fast skips from preloaded openings) and route the sound through
 * Web Audio (crossfades on iPhone, even tape levels). Off by default on Apple's engine, where
 * it stopped songs from playing on the owner's iPhone (Dec 2026); there songs play the way that
 * is known to work (plain playback, with streaming only for segue runs).
 */
export function createPlayer({ onTrack, onTime, onPlayState, onError, onEnd, onLoading, onBlocked, seamless = true, enhanced = true } = {}) {
  // kept across page reloads (turning Enhanced playback on reloads the page)
  const LS_LOG = 'estimated-setlist:log';
  const log = (() => { try { return JSON.parse(localStorage.getItem(LS_LOG)) || []; } catch { return []; } })();
  const note = (m) => {
    log.push(`${new Date().toISOString().slice(11, 19)} ${m}`);
    while (log.length > 1500) log.shift(); // a long listen (owner, Dec 23: several hours, songs named in the log)
    try { localStorage.setItem(LS_LOG, JSON.stringify(log)); } catch {}
  };
  // Did the last page close normally, or did the phone end it (memory, a crash)? pagehide marks a normal close.
  // (look at the last few lines: "app in the background" is often written just after "page closed")
  const last = log.slice(-3).join('\n');
  if (log.length && !/page closed|--- page loaded/.test(last)) note('(the last page was ended by the phone, not closed: no "page closed" after it)');
  note(`--- page loaded, enhanced ${enhanced ? 'on' : 'off'}, streaming ${seamless && mseSupported() && !appleWebKit() ? 'yes' : 'no'}`);
  if (typeof window !== 'undefined') window.addEventListener('pagehide', (e) => note(`page closed${e.persisted ? ' (kept for later)' : ''}`));
  let startReq = null; // watchdog: the play request we're waiting to hear
  let endWatch = null; // watchdog: a song sitting at its very end without moving on
  const decks = [0, 1].map(() => ({ el: null, unit: -1, stream: null, failed: false, g: null }));
  let active = decks[0];
  let standby = decks[1];
  let segs = []; // [{ entry, file, url, rec, unit, j }]
  let units = []; // [{ segs: [k...], rec }]
  let cur = -1; // current seg
  let playing = false;
  let transitioning = false;
  let fading = null;
  let timer = null;
  let hiddenAt = -1e9; // when the page last went to the background
  const retried = new Set(); // units already loaded afresh once after a false end or a stall
  let loading = false;
  let unlocked = false;
  // Media Source streaming accepts the MP3 data on iPhone Safari but buffers no audio from it
  // (owner's playback log, Dec 2026: "buffered 0 s" after 10 s), so Apple's engine plays plainly.
  let useMse = seamless && mseSupported() && !appleWebKit();
  const fade = canFadeVolume();
  // Web Audio routing (crossfades everywhere + level matching); needs streamed (same-origin) audio
  let ctx = null;
  // On iPhone a stored "off" is ignored and cleared: it came from a false alarm in older versions
  // (owner's log, Dec 19), and it silently turned off bridging for good.
  if (appleWebKit()) try { localStorage.removeItem(LS_NO_WEBAUDIO); } catch {}
  let graphOff = !AC || (!appleWebKit() && (() => { try { return localStorage.getItem(LS_NO_WEBAUDIO) === '1'; } catch { return false; } })());
  let heard = false; // has the Web Audio route produced sound yet?
  let silentFrom = null;
  // Streamed audio is same-origin; plain elements load with CORS (crossOrigin) so Web Audio can hear them.
  const graphWanted = () => enhanced && !graphOff;
  // iPhone plain playback: one audio element for the whole show. A second element loaded in advance
  // doesn't work there (owner's logs, Dec 18-19: every song started from a preloaded element reported
  // 'ended' at 0.0 of 0.0 s, so songs got skipped). The next song loads into the same element instead.
  const oneDeck = () => appleWebKit() && !useMse;
  // With Enhanced playback on, song changes there are bridged from memory (bridge.js).
  let prep = null; // the next song's opening: { u, status: 'loading' | 'ready' | 'failed', buf, mono, off }
  let br = null; // the bridge playing now
  const canBridge = () => oneDeck() && !!ctx && ctx.state === 'running' && !!active.g;

  const setLoading = (v) => {
    if (loading !== v) {
      loading = v;
      onLoading?.(v);
    }
  };


  // -- elements and the Web Audio route ---------------------------------------
  function makeEl(d) {
    const el = document.createElement('audio');
    el.preload = 'auto';
    if (graphWanted()) el.crossOrigin = 'anonymous';
    d.el = el;
    d.g = null;
    el.addEventListener('ended', () => d.el === el && onEnded(d));
    el.addEventListener('error', () => {
      if (d.el !== el || !el.getAttribute('src')) return;
      note(`audio error ${el.error?.code || ''} ${el.error?.message || ''}`);
      if (d.stream) return streamFailed(d, 'audio error');
      if (br && d === active) { d.failed = true; return; } // the bridge plays on; handled when it runs out
      d.failed = true;
      if (d === active && playing) {
        setLoading(false);
        onError?.(segs[cur]?.entry);
      }
    });
    el.addEventListener('timeupdate', () => {
      if (d !== active || d.el !== el) return;
      if (playing && cur >= 0 && !br) {
        const k = segAt(d);
        if (k !== cur) setCur(k);
      }
      onTime?.();
    });
    el.addEventListener('loadedmetadata', () => {
      if (d.startAt) { el.currentTime = d.startAt; d.startAt = null; }
      if (d === active) onTime?.();
    });
    el.addEventListener('waiting', () => d === active && playing && !br && setLoading(true));
    el.addEventListener('stalled', () => d === active && note('stalled'));
    el.addEventListener('playing', () => d === active && setLoading(false));
    // lock-screen / headphone controls pause the element directly
    el.addEventListener('pause', () => {
      if (br) {
        // the player pauses it itself to load the rest of the next song; but the system pausing the silent stand-in while a
        // song plays from memory (a car or headphones unplugged, the lock screen) must pause the music too, keeping the
        // place, or the app thinks it's still playing and the next Play pauses it (owner's friend, Dec 30: in the car it
        // didn't pick back up where it was)
        if (d === active && playing && onSilence(d) && performance.now() - selfPauseAt > 800) {
          if (document.visibilityState === 'hidden' && performance.now() - hiddenAt < 2000) {
            note('paused as the app went to the background (playing from memory): carrying on');
            el.play().catch(() => {});
            return;
          }
          // hold the music in memory where it is (the audio engine stops with it), so Play carries on from the same spot
          // at once, with no load from the Archive
          note('paused by the system while playing from memory (car or headphones unplugged?): holding the place');
          routeSuspect = true;
          held = true;
          ctx?.suspend().catch(() => {});
          setPlaying(false);
        }
        return;
      }
      if (d.el === el && d === active && playing && !el.ended && !transitioning && !fading &&
          document.visibilityState === 'hidden' && performance.now() - hiddenAt < 2000) {
        // iPhone can pause the song just as you switch to another app: try to carry on
        note('paused as the app went to the background: carrying on');
        el.play().then(() => note('carried on in the background'), (e) => {
          note(`could not carry on in the background: ${e?.name}`);
          if (d === active && el.paused) setPlaying(false);
        });
      } else if (d.el === el && d === active && playing && !el.ended && !transitioning && !fading) {
        note('paused by the system or lock screen');
        routeSuspect = true;
        setPlaying(false);
      } else if (d.el === el && fading && !el.ended) {
        note(`${d === active ? 'incoming' : 'outgoing'} song paused by the system during a crossfade`);
      }
    });
  }

  // everything that reaches the speakers, for the psychedelic mode to move to (trip.js)
  let tap = null;
  function tapNode() {
    if (!tap) { tap = ctx.createAnalyser(); tap.fftSize = 1024; tap.smoothingTimeConstant = 0.3; }
    return tap;
  }

  // The phone's sound may have moved (car, headphones, speaker) since the audio engine was made: on iPhone an engine made
  // for one output can crackle on another (owner, Jan 2: static in the car, gone after reopening the app). Then the next
  // Play, tapped while paused, makes a fresh engine first (`freshEngine`) and picks up at the same second.
  let routeSuspect = false;
  navigator.mediaDevices?.addEventListener?.('devicechange', () => { routeSuspect = true; note('the sound output changed'); });
  function freshEngine() {
    note('a fresh audio engine for where the sound goes now (car, headphones, speaker)');
    routeSuspect = false;
    held = false;
    cancelBridge();
    prep = null;
    fading = null;
    const old = ctx;
    ctx = null;
    tap = null;
    for (const d of decks) {
      release(d);
      d.el.removeAttribute('src');
      makeEl(d);
      d.unit = -1;
    }
    old?.close?.().catch(() => {});
  }

  /** Route both decks through Web Audio. Must run inside a tap (browsers require it). */
  function ensureGraph() {
    if (!graphWanted()) return;
    try {
      if (!ctx) {
        ctx = new AC({ latencyHint: 'playback' });
        // iOS: keep playing with the silent switch on and with the screen locked
        if (navigator.audioSession) navigator.audioSession.type = 'playback';
        note(`Web Audio on (${ctx.state})`);
        const c = ctx;
        c.addEventListener?.('statechange', () => {
          note(`audio engine ${c.state}`);
          if (c === ctx && c.state === 'interrupted') routeSuspect = true; // a call, the car connecting, a long sleep
        });
      }
      for (const d of decks) {
        if (d.g) continue;
        const src = ctx.createMediaElementSource(d.el);
        const fadeG = ctx.createGain();
        const level = ctx.createGain();
        const an = ctx.createAnalyser();
        an.fftSize = 512;
        src.connect(fadeG).connect(level).connect(ctx.destination);
        level.connect(tapNode());
        src.connect(an); // listens before the fade, so a deck fading in isn't taken for silence
        d.g = { fade: fadeG, level, an, buf: new Float32Array(512) };
        level.gain.value = levelOf(d.unit);
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch (e) {
      note(`Web Audio failed: ${e?.name} ${e?.message || ''}`);
      dropGraph();
    }
  }

  /** The Web Audio route doesn't work here: new plain elements, and never try again on this device. */
  function dropGraph() {
    note('Web Audio route silent: dropped');
    graphOff = true;
    // On iPhone the route is known to work (owner's tests, Dec 19); a false alarm there must not
    // switch it off for good.
    if (!appleWebKit()) try { localStorage.setItem(LS_NO_WEBAUDIO, '1'); } catch {}
    if (!decks.some((d) => d.g)) return;
    const k = cur;
    const t = k >= 0 ? api.time().t : 0;
    const wasPlaying = playing;
    for (const d of decks) {
      release(d);
      d.el.removeAttribute('src');
      makeEl(d);
      d.unit = -1;
    }
    fading = null;
    if (k >= 0 && wasPlaying) playSeg(k, t);
    else if (units.length) load(active, k >= 0 ? segs[k].unit : 0);
  }

  /** Watch for a route that plays but makes no sound (seen on some browsers with streamed audio). */
  function checkSilence() {
    if (heard || !active.g || !playing || loading || document.visibilityState !== 'visible') return;
    if (ctx.state !== 'running') { ctx.resume().catch(() => {}); return; }
    const { an, buf } = active.g;
    an.getFloatTimeDomainData(buf);
    if (buf.some((v) => Math.abs(v) > 1e-5)) { heard = true; return; }
    const t = active.el.currentTime;
    // only count time the song really played (not a stall, not a different song: reset in load())
    if (silentFrom == null || t < silentFrom.t || t - silentFrom.last > 1) silentFrom = { t, last: t };
    else {
      silentFrom.last = t;
      if (t - silentFrom.t > 3) dropGraph();
    }
  }

  const canBlend = () => fade || !!(ctx && decks.every((d) => d.g));
  function setVol(deck, v) {
    if (deck.g) {
      const p = deck.g.fade.gain;
      p.cancelScheduledValues(0);
      p.value = v;
    } else if (fade) deck.el.volume = v;
  }
  /** Gain that evens out this unit's tape with the others (1 until measured). */
  // One level per stretch of the same recording: songs that follow each other on one tape keep the
  // tape's own balance (on iPhone each song is its own unit, and per-song levels made the volume jump).
  function runStart(u) {
    while (u > 0 && units[u - 1].rec === units[u].rec) u--;
    return u;
  }
  const tailKey = (url) => `${url}#tail`; // where the end of a tuning track is kept in openings
  const atKey = (url) => `${url}#at`; // where the part a song starts in is kept, when that's well into its file
  /** The file whose level a stretch of one tape plays at: its first, or the song after the tape's tuning track. */
  function levelUrl(u) {
    const k = units[runStart(u)].segs[0];
    return segs[k].tail && segs[k + 1] ? segs[k + 1].url : segs[k].url;
  }
  /** The tape a stretch plays from (queue entry id). */
  const tapeId = (u) => segs[units[runStart(u)].segs[0]]?.entry?.id;
  function levelOf(u) {
    const unit = units[u];
    if (!unit) return 1;
    const id = tapeId(u);
    return hasTapeLevel(id) ? gainForTape(id) : levels.get(levelUrl(u)) ?? 1;
  }
  function setLevel(deck, v, glide) {
    if (!deck.g) return;
    const p = deck.g.level.gain;
    p.cancelScheduledValues(ctx.currentTime);
    if (glide) p.setTargetAtTime(v, ctx.currentTime, 0.8);
    else p.value = v;
  }

  // background loading of song openings and tape levels
  const prefetcher = createPrefetcher({
    want() {
      if (!enhanced || !segs.length) return [];
      const from = Math.max(0, cur);
      const order = [];
      const firstOfUnit = new Set(units.filter((_, i) => newNight(i)).map((u) => u.segs[0]));
      const add = (k) => {
        const s = segs[k];
        const afterTuning = s.file === 1 && segs[k - 1]?.tail; // the first song, after the tape's tuning track
        if (s.file !== 0 && !afterTuning) return;
        const opening = useMse || oneDeck(); // iPhone: openings in memory so a tapped song starts at once
        // the tuning track: its last seconds, from the end of the file; it is quiet, so the song's level is used
        if (s.tail) {
          if (opening) order.push({ url: tailKey(s.url), src: s.url, opening, tail: true, secs: s.introLen, level: false });
          return;
        }
        const level = graphWanted() && firstOfUnit.has(afterTuning ? k - 1 : k) && !hasTapeLevel(s.entry?.id);
        if (opening || level) order.push({ url: s.url, opening, level });
        // a song that starts well into its file (after the tape's tuning): the part it starts in, too
        const u = s.unit;
        if (opening && u != null && units[u].segs[0] === k && openings.has(s.url)) {
          const at = inFor(u);
          if (at >= 8) order.push({ url: atKey(s.url), src: s.url, at, opening });
        }
      };
      for (let k = from; k < segs.length; k++) add(k);
      for (let k = from - 1; k >= 0; k--) add(k);
      return order;
    },
    busy: () => loading,
    onLevel(url) {
      for (const d of decks) {
        if (d.unit >= 0 && levelUrl(d.unit) === url) setLevel(d, levels.get(url), d === active && playing);
      }
    },
  });

  // -- units -----------------------------------------------------------------
  function buildUnits() {
    units = [];
    segs.forEach((s, k) => {
      const last = units[units.length - 1];
      if (useMse && last && last.rec === s.rec && segs[k - 1].rec === s.rec) last.segs.push(k);
      else units.push({ segs: [k], rec: s.rec });
      s.unit = units.length - 1;
      s.j = units[units.length - 1].segs.length - 1;
    });
  }
  const streamed = (u) => useMse && (enhanced || units[u].segs.length > 1);

  // Track trims (public/data/trims-*.json, found by scripts/analyze_trims.py): skip tuning
  // before a song and drop leftover crowd/tuning/next-song bars after it, but only where the
  // show changes nights. Inside a run from one tape, the tape plays as recorded.
  const newNight = (u) => u === 0 || units[u - 1].rec !== units[u].rec;
  /** Seconds into unit u to start from when it follows a different night. */
  function inFor(u) {
    const s = segs[units[u].segs[0]];
    // the show's start plays as the tape has it: crowd and tuning, from the track's start or at most FIRST_PRE s before
    // the music where the analysis found it (owner, Dec 21: 90 s of opening was too much)
    // the last seconds of the tape's own tuning track, or of the track before the song on its tape, then the song
    if (s.tail && newNight(u)) return s.introAt;
    if (u === 0) return s.trimIn ? Math.max(0, s.trimIn - (s.firstPre || FIRST_PRE)) : 0; // a night's own opener: its talk and tuning too (main.js)
    return newNight(u) && s.file === 0 && s.trimIn ? Math.max(0, s.trimIn - leadFor(s.url)) : 0;
  }
  /** Where a skip to the unit in `p` starts: SKIP_PRE s before its first note, when that's later than inFor (else null). */
  function skipFrom(p) {
    const u = p.u;
    const s = segs[units[u].segs[0]];
    const from = inFor(u);
    let at = null;
    if (s.tail && s.leadIn != null && s.introLen) {
      const lead = Math.max(0, s.leadIn - (s.introLen - s.introAt)); // crowd at the head of the song's own file
      at = s.introLen - Math.max(1, SKIP_PRE - lead);
    } else if (s.file === 0 && s.trimIn) at = s.trimIn - SKIP_PRE;
    if (at == null || !(at > from + 0.5) || !p.buf || at - p.off > p.buf.duration - 1.5) return null;
    return at;
  }
  /** Seconds of crowd before the first note when unit u starts from inFor(u) (0: unknown, assume music at once). */
  function preroll(u) {
    const s = segs[units[u].segs[0]];
    if (s.tail && newNight(u)) return s.leadIn != null ? s.leadIn + 1 : 3.5; // the borrowed crowd (main.js withLeadIn); the first song's tuning fades in over 2.5 s
    if (u === 0) return s.trimIn ? Math.min(s.trimIn, FIRST_PRE) + 1 : 2.5; // a soft fade in over the crowd
    return newNight(u) && s.file === 0 && s.trimIn ? Math.min(s.trimIn, leadFor(s.url)) + 1 : 0;
  }
  /** How long the new song fades in: done before its first note; a click-free start when that isn't known. */
  const inDur = (u) => Math.max(0.05, Math.min(u === 0 ? 2.5 : roomChange(u - 1) ? ROOM_IN : 1.5, preroll(u) - 1));
  /** How long the old song fades out under the new one: longer over known applause, longest into another room. */
  // a song with no measured end (it ran straight into the next song on its own night, so no applause to keep) fades out over
  // its last NO_CUT_FADE s under the new tape's crowd, not 2 s (owner, Dec 31: Bertha 5/9/77, which segues into Good Lovin'
  // there, into Me And My Uncle: "not enough tuning at end")
  // ...but only when the new song opens on crowd: into a song that starts on the music, two songs' music would overlap
  // (owner, Jan 2: He's Gone into The Other One "both songs still being played over top of each other")
  const outDur = (u) => (cutFor(u) ? (roomChange(u) ? ROOM_OUT : OUT_FADE) : units[u + 1] && units[u + 1].rec !== units[u].rec && preroll(u + 1) >= NO_CUT_FADE ? NO_CUT_FADE : CROSSFADE);
  /** Unit u to the next is soundboard to audience tape or back (owner, Dec 28). */
  function roomChange(u) {
    const a = units[u], b = units[u + 1];
    return !!(a && b && a.rec !== b.rec && segs[a.segs[a.segs.length - 1]].aud !== segs[b.segs[0]].aud);
  }
  /** Seconds to drop before the end of unit u when the next unit is another night. */
  function cutFor(u) {
    const unit = units[u];
    const last = segs[unit.segs[unit.segs.length - 1]];
    const next = units[u + 1];
    if (!(next && next.rec !== unit.rec && last.trimCut)) return 0;
    // keep more of the applause, but never into what follows the gap (the analysis keeps 2 s of it)
    const ring = last.setEnd ? SET_RING : (preroll(u + 1) >= 3 ? RING_MORE : RING_DRY) + (roomChange(u) ? ROOM_RING : 0);
    const more = Math.min(ring, Math.max(0, (last.trimGap ?? 6) - 2 - 1));
    return Math.max(0, last.trimCut - more);
  }

  /** Where seg j of the deck's unit sits on the deck's timeline. */
  function bound(deck, j) {
    if (deck.stream) return deck.stream.bounds[j];
    // a length under 1 s isn't real (iPhone reports 0 for a song that's still loading)
    return j === 0 ? { start: 0, len: Number.isFinite(deck.el.duration) && deck.el.duration >= 1 ? deck.el.duration : null } : null;
  }
  function unitEnd(deck) {
    const n = units[deck.unit].segs.length;
    const b = bound(deck, n - 1);
    return b && b.len != null ? b.start + b.len : Infinity;
  }
  /** Which seg of the unit the deck's playhead is in. */
  function segAt(deck) {
    const u = units[deck.unit];
    const t = deck.el.currentTime;
    let j = 0;
    for (let i = 0; i < u.segs.length; i++) {
      const b = bound(deck, i);
      if (b && t >= b.start - 0.02) j = i;
    }
    return u.segs[j];
  }

  // -- decks -----------------------------------------------------------------
  let held = false; // the music from memory is held where the system paused it (unhold carries on)
  let selfPauseAt = 0; // when the player paused an element itself (release), so its pause event isn't taken for the system's
  function release(deck) {
    deck.stream?.close();
    deck.stream = null;
    selfPauseAt = performance.now();
    deck.el.pause();
  }

  function load(deck, u, j = 0, at = 0, again = false) {
    release(deck);
    deck.el.loop = false;
    silentFrom = null;
    if (endWatch && endWatch.el === deck.el) endWatch = null;
    deck.unit = u;
    deck.inAt = j === 0 ? at : 0;
    deck.failed = false;
    setVol(deck, 1);
    setLevel(deck, levelOf(u), false);
    const unit = units[u];
    if (streamed(u)) {
      deck.stream = new MseStream(deck.el, unit.segs.map((k) => segs[k].url), {
        start: j,
        at,
        onFail: (e) => streamFailed(deck, e),
        onLog: (m) => deck === active && note(m),
        onBounds: () => deck === active && onTime?.(),
      });
      deck.startAt = null;
    } else {
      const url = segs[unit.segs[0]].url;
      // fresh: ask the Archive again rather than reuse what the phone kept from a load that went wrong
      deck.el.src = again ? fresh(url) : resolved.get(url) || url;
      deck.el.load();
      deck.startAt = at || null;
    }
  }

  /** Streaming didn't work (e.g. no CORS): switch to plain playback for good. */
  function streamFailed(deck, why) {
    if (!useMse) return;
    note(`streaming off: ${why?.message || why || 'failed'}`);
    useMse = false;
    const k = deck === active && cur >= 0 ? cur : -1;
    const wasPlaying = playing;
    const routed = decks.some((d) => d.g);
    for (const d of decks) {
      release(d);
      d.unit = -1;
      // routed elements can't play the Archive's files directly (cross-origin): start fresh
      if (routed && !d.el.crossOrigin) { d.el.removeAttribute('src'); makeEl(d); }
    }
    fading = null;
    buildUnits();
    if (k >= 0 && wasPlaying) playSeg(k);
    else if (units.length) load(active, k >= 0 ? segs[k].unit : 0);
  }

  function preloadNext() {
    const u = segs[cur]?.unit;
    if (u == null || u + 1 >= units.length || fading) return;
    if (standby.unit === u + 1 && !standby.failed) return;
    if (oneDeck()) return;
    load(standby, u + 1, 0, inFor(u + 1));
  }

  function setPlaying(p) {
    if (!p) setLoading(false);
    if (playing !== p) {
      playing = p;
      onPlayState?.(p);
    }
    clearInterval(timer);
    timer = p ? setInterval(tick, TICK) : null;
  }

  // iOS only lets an element play from script after it has played once from a tap.
  function unlock(deck) {
    if (unlocked) return;
    unlocked = true;
    const el = deck.el;
    el.muted = true;
    el.play().then(() => { el.pause(); el.muted = false; }).catch(() => { el.muted = false; });
  }

  function finishFade() {
    if (!fading) return;
    release(fading.from);
    fading.from.unit = -1;
    setVol(fading.to, 1);
    fading = null;
    preloadNext();
  }

  function setCur(k) {
    if (k === cur) return;
    cur = k;
    onTrack?.(segs[k].entry, segs[k].file);
  }

  function crossKind() {
    const u = segs[cur].unit;
    const next = units[u + 1];
    if (!next) return null;
    return next.rec === units[u].rec ? 'join' : canBlend() ? 'blend' : 'cut';
  }

  /** Start the standby deck (holding the next unit) and hand over to it. */
  function handOver(kind) {
    const next = standby;
    note(`next song: ${kind}, next ready ${next.el.readyState}`);
    transitioning = true;
    if (!next.stream && next.el.readyState >= 1) next.el.currentTime = next.inAt || 0;
    setVol(next, kind === 'blend' ? 0 : 1);
    next.startedAt = performance.now();
    startReq = { el: next.el, t: performance.now(), ct: next.el.currentTime };
    next.el.play().catch((e) => note(`next song refused to play: ${e?.name}`));
    const old = active;
    active = next;
    standby = old;
    transitioning = false;
    setCur(units[next.unit].segs[0]);
    if (kind === 'blend') {
      fading = { from: old, to: next, start: performance.now(), din: inDur(next.unit) * 1000, dout: outDur(old.unit) * 1000 };
    } else {
      release(old);
      old.unit = -1;
      preloadNext();
    }
  }

  function tick() {
    if (fading) {
      const t = performance.now() - fading.start;
      const xi = Math.min(1, t / fading.din), xo = Math.min(1, t / fading.dout);
      // equal-power curves keep the loudness steady through the blend
      setVol(fading.to, Math.sin((xi * Math.PI) / 2));
      setVol(fading.from, Math.cos((xo * Math.PI) / 2));
      if (xi >= 1 && xo >= 1) finishFade();
    }
    if (!playing || (cur < 0 && !br)) return onTime?.(); // a first song from memory becomes current in bridgeTick
    if (br) {
      bridgeTick();
      return onTime?.();
    }
    watchdog();
    frozen();
    checkSilence();
    const k = segAt(active);
    if (k !== cur) setCur(k);
    onTime?.();
    if (transitioning || fading) return;
    const kind = crossKind();
    if (!kind) return;
    const u = segs[cur].unit;
    const cut = cutFor(u);
    const left = unitEnd(active) - cut - active.el.currentTime;
    if (!Number.isFinite(left)) return;
    if (canBridge()) {
      // fetch the next song's opening in time, and at the change play it from memory
      if ((prep?.u !== u + 1 || retryOpening(u + 1)) && (left < 90 || performance.now() - (active.startedAt || 0) > 3000)) prepareBridge(u + 1);
      if (prep?.u === u + 1 && prep.status === 'ready' && left <= (kind === 'join' ? 0.25 : outDur(u))) {
        return startBridge(kind === 'join' ? 'join' : 'blend', left, outDur(u), 'next song', inDur(u + 1));
      }
    }
    // the next song's opening isn't in memory (owner, Dec 29: Jack Straw "cut off abruptly" when it couldn't be fetched):
    // fade this one out over its last OUT_FADE s instead of stopping it dead
    if (cut && !fading && left < OUT_FADE && left > 0 && !(prep?.u === u + 1 && prep.status === 'ready')) setVol(active, Math.max(0, left / OUT_FADE));
    if (cut && left <= 0) {
      // past the end of the music and the next night isn't ready: go there anyway
      note(`song ${segs[cur].entry + 1}: music over, ${cut}s of leftover tape skipped`);
      return playSeg(units[u + 1].segs[0]);
    }
    // A song stuck at its end (seen on iPhone with streamed songs, where 'ended' never came):
    // after 3 s, move on as if it had ended.
    if (left < 1.5 && !cut) {
      const t = active.el.currentTime;
      if (!endWatch || endWatch.el !== active.el || Math.abs(t - endWatch.t) > 0.05) {
        endWatch = { el: active.el, t, since: performance.now() };
      } else if (performance.now() - endWatch.since > 3000) {
        endWatch = null;
        note(`stuck at the end of song ${segs[cur].entry + 1} (next ready ${standby.el.readyState}): moving on`);
        return playSeg(units[u + 1].segs[0]);
      }
    }
    if (standby.unit !== u + 1) preloadNext();
    const ready = standby.unit === u + 1 && !standby.failed && standby.el.readyState >= 3;
    if (ready && left <= (kind === 'blend' ? outDur(u) : JOIN_LEAD)) handOver(kind);
  }

  /**
   * The Archive keeps each file on more than one server, and the first answer sends the phone to one of them (kept in
   * `resolved`). Owner's log, Dec 21: one server stopped answering and every retry went back to it (15-60 s of silence),
   * while a fresh request through archive.org played within a second. So a retry forgets that server and asks afresh.
   */
  const fresh = (url) => {
    resolved.delete(url);
    return `${url}${url.includes('?') ? '&' : '?'}retry=${Date.now()}`;
  };

  /**
   * A song playing straight from the Archive that freezes mid-song (owner's log, Dec 21: "stalled", then silence): after
   * 5 s without moving, load it afresh from the same second (a fresh request, so possibly another server). At most once
   * every 30 s per song, so a slow connection isn't hammered.
   */
  let still = null;
  function frozen() {
    const el = active.el;
    if (startReq || active.stream || active.failed || fading || el.paused) { still = null; return; }
    const t = el.currentTime;
    if (!still || still.el !== el || Math.abs(t - still.t) > 0.05) { still = { el, t, at: performance.now() }; return; }
    const unit = active.unit;
    if (performance.now() - still.at < 5000 || performance.now() - (active.refreshedAt || 0) < 30000) return;
    note(`the song froze at ${t.toFixed(1)} s (nothing arrived in 5 s): asking the Archive again from there`);
    still = null;
    const k = cur;
    load(active, unit, segs[k].j, t, true);
    active.refreshedAt = performance.now();
    cur = -1;
    setCur(k);
    startActive();
  }

  /** A streamed song that hasn't started 10 s after Play: give up on streaming, play it plainly. */
  function watchdog() {
    const w = startReq;
    if (!w) return;
    if (active.el !== w.el) { startReq = null; return; }
    if (w.el.currentTime > w.ct + 0.1) {
      note(`started after ${((performance.now() - w.t) / 1000).toFixed(1)} s`);
      startReq = null;
      return;
    }
    // nothing at all has arrived in 6 s (a server that stopped answering): ask the Archive afresh now, not after 15 s
    if (!active.stream && w.el.readyState === 0 && performance.now() - w.t > 6000 && !retried.has(active.unit)) {
      startReq = null;
      note('nothing arrived in 6 s: asking the Archive again');
      reload(active);
      return;
    }
    if (performance.now() - w.t > (active.stream ? 10000 : 15000)) {
      startReq = null;
      const b = w.el.buffered;
      note(`no sound after ${active.stream ? 10 : 15} s (ready ${w.el.readyState}, network ${w.el.networkState}, buffered ${b.length ? b.end(b.length - 1).toFixed(1) : 0} s, ` +
        `audio engine ${ctx ? ctx.state : 'off'}, stream ${active.stream ? (active.stream.ms.streaming === false ? 'waiting for system' : active.stream.ms.readyState) : '-'})`);
      if (active.stream) streamFailed(active, 'stalled');
      else if (!retried.has(active.unit)) { note('loading this song again'); reload(active); }
      else if (!active.failed) {
        note('this song will not start: moving on');
        active.failed = true;
        setLoading(false);
        onError?.(segs[cur]?.entry);
      }
    }
  }


  /** Load the deck's song afresh (same start point) and play it. Once per song. */
  function reload(deck) {
    retried.add(deck.unit);
    const k = cur;
    load(deck, deck.unit, segs[k].j, deck.inAt || 0, true);
    if (deck === active) {
      cur = -1;
      setCur(k);
      startActive();
      preloadNext();
    }
  }

  function onEnded(deck) {
    if (deck !== active || !playing || br) return;
    const el = deck.el;
    if (onSilence(deck)) { // the silent keep-alive ended, not a song: load the song itself
      note('the silent stand-in ended, not the song: loading the song');
      return playSeg(cur >= 0 ? cur : 0);
    }
    const dur = el.duration;
    const ran = (performance.now() - (deck.startedAt || 0)) / 1000;
    note(`song ${segs[cur]?.entry + 1} ended at ${el.currentTime.toFixed(1)} of ${Number.isFinite(dur) ? dur.toFixed(1) : '?'} s, after playing ${ran.toFixed(1)} s`);
    // Seen on iPhone: right after a song starts, it reports 'ended' (at 0.0 of 0.0 s). That isn't
    // the real end. If the length is known, carry on from where it is; if not, the element is
    // broken: load the song afresh once, and if it happens again, move on (never loop).
    if (ran < 5 && !(Number.isFinite(dur) && dur >= 1 && dur <= 15)) {
      if (Number.isFinite(dur) && dur > 15 && el.currentTime < dur - 2) {
        note('too early to be the real end: carrying on with this song');
        if (el.paused) el.play().catch((e) => note(`could not resume: ${e?.name}`));
        return;
      }
      if (!retried.has(deck.unit)) {
        note('too early to be the real end: loading this song again');
        reload(deck);
        return;
      }
      note('the song ended early again: moving on');
    }
    const u = segs[cur].unit;
    if (u + 1 >= units.length) {
      setPlaying(false);
      return onEnd?.();
    }
    // the song ran out before a tick could start the next one from memory (owner's log, Dec 21: in the background the
    // phone slows the timers, and the next song loaded plainly, 2.4 s of silence): start it from memory now
    if (canBridge() && prep?.u === u + 1 && prep.status === 'ready') {
      finishFade();
      return startBridge(units[u + 1].rec === units[u].rec ? 'join' : 'blend', 0, 0.3, 'next song (at the end)', 0.3);
    }
    finishFade();
    if (standby.unit === u + 1 && !standby.failed) handOver('cut');
    else playSeg(units[u + 1].segs[0]);
  }

  for (const d of decks) makeEl(d);

  function segsOf(queue) {
    return queue.flatMap((e, entry) => e.urls.map((url, file) => ({
      entry, file, url, rec: e.run || e.id, // one stretch of tape (engine playQueue): joins only inside it
      trimIn: file === 0 ? e.trimIn : undefined,
      firstPre: file === 0 ? e.firstPre : undefined,
      // the tape's own tuning track, played from introAt (its last seconds) into the first song (main.js withTuning)
      // or the end of the track before the song on its tape, when the song's own track starts right on the music (withLeadIn)
      ...(file === 0 && e.introAt != null ? { tail: true, introAt: e.introAt, introLen: e.introLen, leadIn: e.leadIn } : {}),
      aud: !!e.aud,
      trimCut: file === e.urls.length - 1 ? e.trimCut : undefined,
      trimGap: file === e.urls.length - 1 ? e.trimGap : undefined,
      setEnd: file === e.urls.length - 1 && !!e.setEnd,
    })));
  }

  // -- bridging song changes from memory (iPhone with Enhanced playback; see bridge.js) ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function readUpTo(res, limit) {
    const reader = res.body.getReader();
    const out = new Uint8Array(limit);
    let len = 0;
    while (len < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      const n = Math.min(value.length, limit - len);
      out.set(value.subarray(0, n), len);
      len += n;
    }
    reader.cancel().catch(() => {});
    return out.slice(0, len);
  }

  /** Decode a song's opening (the first bytes of its file) from `at` s on: { buf, mono, off, next, eof }. */
  async function decodeOpening(bytes, at, min = 8, max = BRIDGE_SECS + 2, complete = false, place = null) {
    // place: bytes from inside a file, from byte place.start: the end of a tape's tuning track (eof; its time there is
    // the file's length less what decodes; start 0 = the whole file), or the part a song starts in (base: its time)
    const mid = place && place.start > 0;
    const audio = await decodeBytes(mid ? fromFrame(bytes) : bytes);
    const sr = audio.sampleRate;
    if (place) {
      const base = place.base ?? (mid ? Math.max(0, place.fileLen - audio.length / sr) : 0);
      const from = Math.max(0, Math.floor((at - base - 0.5) * sr));
      const n = Math.min(audio.length - from, place.eof ? Infinity : Math.floor(sr * max));
      if (n < sr * min) throw new Error('opening too short');
      const { buf, mono } = copyAudio(audio, from, n);
      const end = from + n >= audio.length;
      return {
        buf, mono, off: base + from / sr,
        next: place.start + Math.round(bytes.length * ((from + n) / audio.length)),
        len: place.eof ? base + audio.length / sr : place.fileLen ?? null,
        eof: place.eof || (complete && end),
      };
    }
    const from = Math.max(0, Math.floor((at - 0.5) * sr));
    // keep only what's needed (the owner's log, Dec 19: 51 s were kept for a 30 s opening; memory counts on iPhone)
    const n = Math.min(audio.length - from, Math.floor(sr * max));
    if (n < sr * min) throw new Error('opening too short');
    const { buf, mono } = copyAudio(audio, from, n);
    const head = parseMp3Head(bytes);
    const start = head?.audioStart || 0;
    // where in the file the kept part ends (by bytes): the rest of the song is fetched from about there
    const next = Math.round(start + (bytes.length - start) * ((from + n) / audio.length));
    const len = head?.frames ? (head.frames * head.spf) / head.sampleRate : null;
    return { buf, mono, off: from / sr, next, len, eof: complete && from + n >= audio.length };
  }

  /**
   * Bytes from the first whole MP3 frame on (owner's log, Dec 21: a piece fetched mid-file "didn't decode (null)" on
   * iPhone; Safari's decoder can refuse data that starts inside a frame). A frame is trusted only when the next one
   * starts right where its length says.
   */
  function fromFrame(b) {
    const BR = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
    const SRS = [44100, 48000, 32000];
    const len = (o) => {
      if (o + 4 > b.length || b[o] !== 0xff || (b[o + 1] & 0xfe) !== 0xfa) return 0; // MPEG-1 layer III
      const br = BR[b[o + 2] >> 4], sr = SRS[(b[o + 2] >> 2) & 3];
      return br && sr ? Math.floor((144000 * br) / sr) + ((b[o + 2] >> 1) & 1) : 0;
    };
    for (let o = 0; o + 4 < b.length && o < 65536; o++) {
      const n = len(o);
      if (n && len(o + n) && len(o + n + len(o + n))) return o ? b.subarray(o) : b;
    }
    return b;
  }

  function decodeBytes(bytes) {
    return new Promise((ok, no) => {
      const r = ctx.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ok, no);
      if (r?.then) r.then(ok, no);
    });
  }

  /** Samples from..from+n of decoded audio as a buffer (up to 2 channels) and a mono copy (for matching). */
  function copyAudio(audio, from, n) {
    const chans = Math.min(2, audio.numberOfChannels);
    const buf = ctx.createBuffer(chans, n, audio.sampleRate);
    const mono = new Float32Array(n);
    for (let c = 0; c < chans; c++) {
      const d = audio.getChannelData(c).subarray(from, from + n);
      buf.getChannelData(c).set(d);
      for (let i = 0; i < n; i++) mono[i] += d[i] / chans;
    }
    return { buf, mono };
  }

  /**
   * Tapping a song further down the setlist (owner, Dec 19: "huge lags"): the first ~15 s of every song
   * is kept in memory in the background (prefetch.js), so the tapped song starts from there at once.
   * Falls back to a plain load if it can't.
   */
  let jumpToken = 0;
  function jumpFromMemory(k, dur = SKIP_BLEND, din = dur) {
    const s = segs[k];
    const u = s?.unit;
    const oa = s && !s.tail && u != null && openings.get(atKey(s.url));
    const o = s && (oa && Math.abs(oa.at - inFor(u)) < 0.5 ? oa : openings.get(s.tail ? tailKey(s.url) : s.url));
    // the first song of a session too (Dec 20: Play waited 2-9 s for the Archive though its opening was in memory);
    // the audio engine may still be waking up from this very tap, so it is awaited below
    const first = cur < 0;
    if (!o || u == null || units[u].segs[0] !== k || !(first ? oneDeck() && !!ctx && !!active.g : canBridge())) return false;
    // started inside the tap, so the phone lets the element play (and keeps the page playing when locked)
    if (first) keepAlive();
    const token = ++jumpToken;
    const t0 = performance.now();
    const awake = first && ctx.state !== 'running' ? ctx.resume().catch(() => {}) : null;
    Promise.all([decodeOpening(o.bytes, inFor(u), 4, 20, o.complete, o.tail ? { start: o.start, fileLen: s.introLen, eof: true } : o.base != null ? { start: o.start, base: o.base, fileLen: o.len } : null), awake]).then(([ready]) => {
      if (token !== jumpToken) return;
      if (!canBridge()) return playSeg(k);
      if (!resolved.has(s.url) && o.url) resolved.set(s.url, o.url);
      prep = { u, status: 'ready', ...ready };
      note(`${first ? 'first song' : "tapped song"}'s opening decoded from memory in ${Math.round(performance.now() - t0)} ms (${ready.buf.duration.toFixed(0)} s)`);
      if (!skipFromMemory(k, dur, din)) playSeg(k);
    }, (e) => {
      note(`tapped song not playable from memory (${e?.message || e}): loading it`);
      if (token === jumpToken) playSeg(k);
    });
    return true;
  }

  /** A next song's opening that failed to load is asked for again, 2 s later, up to 3 times (owner's logs, Dec 21). */
  const retryOpening = (u) => prep?.u === u && prep.status === 'failed' && (prep.tries || 0) < 3 && performance.now() - prep.at > 2000;

  /** Fetch and decode the opening of unit u (from where it will start), ready to play from memory. */
  async function prepareBridge(u) {
    const at = inFor(u);
    const tries = prep?.u === u ? (prep.tries || 0) + 1 : 0;
    const p = (prep = { u, status: 'loading', tries, at: performance.now() });
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 12000);
    try {
      const ready = await fetchPart(u, at, ac, tries, () => prep === p);
      if (!ready || prep !== p) return;
      Object.assign(p, ready, { status: 'ready' });
      note(`next song's opening ready in memory (${ready.buf.duration.toFixed(0)} s)`);
    } catch (e) {
      if (prep === p) {
        p.status = 'failed';
        p.at = performance.now();
        note(`next song's opening not loaded: ${ac.signal.aborted ? 'no answer in 12 s' : e?.message || e}${tries < 3 ? ' (will ask again)' : ''}`);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  /** Fetch and decode unit u's file from `at` s on (the next song's opening, or the spot a seek moved to). */
  async function fetchPart(u, at, ac, tries, still) {
    const s = segs[units[u].segs[0]];
    const src = tries ? fresh(s.url) : resolved.get(s.url) || s.url; // a retry asks the Archive afresh
    {
      let bytes, complete, place = null;
      // a song that starts well into its file (after the tape's tuning): fetch from there, not the whole way in
      const op = openings.get(s.url);
      const plan = !s.tail && op && midStart(parseMp3Head(op.bytes), at);
      const k0 = units[u].segs[0];
      if (s.tail) {
        // the last seconds of the track before the song on its tape (main.js withLeadIn) or of its tuning track: from the
        // end of the file, kept in the background (prefetch.js fetchTail), else fetched now
        const o = openings.get(tailKey(s.url));
        if (o) [bytes, place] = [o.bytes, { start: o.start, fileLen: s.introLen, eof: true }];
        else {
          // never a suffix range (prefetch.js fetchTailBytes: it failed on the phone)
          const t = await fetchTailBytes(src, s.introLen, ac.signal);
          if (t.url) resolved.set(s.url, t.url);
          [bytes, place] = [t.bytes, { start: t.start, fileLen: s.introLen, eof: true }];
        }
        complete = true;
      } else if (at === 0 && op && segs[k0 - 1]?.tail && segs[k0 - 1].entry === s.entry) {
        // the song after that piece (only seconds long): its opening is already in memory, so no wait on the Archive
        [bytes, complete] = [op.bytes, op.complete];
      } else if (plan) {
        const limit = bytesFor(BRIDGE_SECS + 4);
        const range = { signal: ac.signal, headers: { Range: `bytes=${plan.offset}-${plan.offset + limit - 1}` } };
        let res = await fetch(src, range);
        // the Archive's own address often answers with the whole file (owner, Dec 28: moving the bar after ~30 s then
        // downloaded everything up to that point, ran out of time and loaded plainly): ask the storage server it sent us to
        if (res.status === 200 && res.url && res.url !== src) {
          res.body?.cancel().catch(() => {});
          resolved.set(s.url, res.url);
          res = await fetch(res.url, range);
        }
        if (res.status === 206) {
          if (res.url) resolved.set(s.url, res.url);
          bytes = await readUpTo(res, limit);
          complete = bytes.length < limit;
          place = { start: plan.offset, base: plan.base, fileLen: plan.len };
        } else {
          res.body?.cancel().catch(() => {});
          // far into a song, never download the whole file up to there: ask again, afresh
          if (at >= 30) throw new Error(`no part answer (${res.status})`);
        }
      }
      if (!place && !bytes) {
        const res = await fetch(src, { signal: ac.signal });
        if (!res.ok) throw new Error(`download ${res.status}`);
        if (res.url) resolved.set(s.url, res.url);
        const limit = bytesFor(at + BRIDGE_SECS);
        bytes = await readUpTo(res, limit);
        complete = bytes.length < limit;
      }
      if (!still()) return null;
      return await decodeOpening(bytes, at, s.tail ? 2 : op && bytes === op.bytes ? 4 : 8, BRIDGE_SECS + 2, complete, place);
    }
  }

  // Owner's logs, Dec 19: the one audio element could never be held in step with the opening playing from
  // memory (each pause or jump landed it 0.5-1.4 s off), so hand-overs repeated or skipped a second.
  // Now there is no hand-over: the whole song plays from memory. While it plays, the next ~25 s of the file
  // are fetched (Range requests, like the openings) and decoded, each piece starting a little before the
  // last one ended; the exact join is found by matching the sound (locate), and the pieces are joined on
  // the very same sample with a 10 ms blend, so the join can't be heard. The element meanwhile plays
  // silence (muted), which keeps the phone treating the page as playing audio (lock screen, background).

  /** Where the bridge is, in seconds into its song. */
  const bridgePos = () => br.off + Math.max(0, ctx.currentTime - br.t0);
  /** Seconds into the song up to which music is ready. */
  const readyTo = (b) => b.off + (b.endT - b.t0);
  const remaining = (b) => readyTo(b) - bridgePos();
  const XF = 0.01; // seconds of blend at a join between pieces

  /** Play the next song's opening from memory: blended over the old song, or joined right at its end. */
  function startBridge(kind, left, dur = CROSSFADE, why = 'next song', din = dur, part = null) {
    const p = part || prep;
    const u = p.u;
    const from = part ? part.from : inFor(u); // a seek starts where the bar was moved to
    const now = ctx.currentTime;
    // same tape: the MP3 silence at the end of this track and the start of the next isn't on the tape (owner, Dec 21:
    // "sometimes gaps even though they come from the same source"), so the join skips both
    const tail = kind === 'join' && br?.eof && br.last?.buf ? quietEdge(br.last.buf, true) : 0;
    const head = kind === 'join' && from === 0 && p.off === 0 ? quietEdge(p.buf, false) : 0;
    if (tail + head > 0.002) note(`same-tape join: ${Math.round((tail + head) * 1000)} ms of MP3 silence skipped`);
    const when = kind === 'join' ? now + Math.max(0, left - tail) : now;
    const g = ctx.createGain();
    const lv = ctx.createGain();
    lv.gain.value = levelOf(u);
    g.connect(lv).connect(ctx.destination);
    lv.connect(tapNode());
    const ob = br;
    const old = ob ? ob.g.gain : active.g.fade.gain;
    old.cancelScheduledValues(now);
    old.setValueAtTime(old.value, now);
    if (kind === 'blend') {
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(1, when + din);
      old.linearRampToValueAtTime(0, when + dur);
    } else {
      // same tape, next track: no transition at all, just the next track right at the end of this one
      // (10 ms ramps only so the switch can't click)
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(1, when + 0.01);
      old.setValueAtTime(old.value, Math.max(now, when - 0.01));
      old.linearRampToValueAtTime(0, when);
    }
    if (ob) retire(ob, when + (kind === 'blend' ? dur : 0.01) + 0.1);
    const off = Math.max(0, from - p.off) + head;
    const src = ctx.createBufferSource();
    src.buffer = p.buf;
    const pg = ctx.createGain();
    src.connect(pg).connect(g);
    src.start(when, off);
    const piece = { src, g: pg, buf: p.buf, mono: p.mono, t0: when, o: off };
    const valid = p.eof ? p.buf.duration : p.buf.duration - 0.05;
    const s = segs[units[u].segs[0]];
    br = { u, g, lv, t0: when, off: p.off + off, phase: 'bridge', curSet: false, fromEl: !ob || (ob.fromEl && ob.phase === 'bridge'),
      fadeEnd: when + (kind === 'blend' ? dur : 0), last: piece, pieces: [piece], endT: when + valid - off,
      url: resolved.get(s.url) || s.url, orig: s.url, next: p.next, eof: !!p.eof, len: p.len, started: performance.now(),
      joined: 0, failed: null };
    src.onended = () => dropPiece(br, piece);
    if (!part) prep = null;
    seekTo = null;
    note(`${why}: ${kind}, from memory`);
    pump(br);
  }

  /**
   * Seconds of near-digital silence at the start (or end) of decoded audio, at most 80 ms: the MP3 encoder's delay and
   * padding, which a real tape never has (its hiss is far louder). Measured, so it works whether or not the phone's
   * decoder already trims them.
   */
  function quietEdge(buf, fromEnd) {
    const n = buf.length;
    const lim = Math.min(n, Math.round(0.08 * buf.sampleRate));
    const ch = [];
    for (let c = 0; c < buf.numberOfChannels; c++) ch.push(buf.getChannelData(c));
    let k = 0;
    for (; k < lim; k++) {
      const i = fromEnd ? n - 1 - k : k;
      if (ch.some((d) => Math.abs(d[i]) > 3e-4)) break;
    }
    return k / buf.sampleRate;
  }

  function dropPiece(b, piece) {
    if (!b) return;
    const i = b.pieces.indexOf(piece);
    if (i >= 0) b.pieces.splice(i, 1);
    piece.buf = null;
    try { piece.src.disconnect(); piece.g.disconnect(); } catch {}
  }

  /** An old bridge fading out: stop it at `at` (context time) and let go of it. */
  function retire(b, at) {
    b.retired = true;
    for (const pc of b.pieces) try { pc.src.stop(at); } catch {}
    setTimeout(() => { for (const n of [b.g, b.lv]) try { n.disconnect(); } catch {} }, Math.max(0, at - ctx.currentTime + 0.3) * 1000);
  }

  /** Keep fetching and decoding the song ahead of what plays, and join each piece on. */
  async function pump(b) {
    while (br === b && !b.eof) {
      if (b.endT - ctx.currentTime > AHEAD) { await sleep(500); continue; }
      const a = Math.max(0, b.next - OVERLAP);
      let bytes;
      // a download that hangs is dropped and asked for again (owner's log, Dec 21: one never came, and the song ran
      // out of memory 2 minutes later); the wait grows a little each time, and gives up only when memory is nearly out
      const ac = new AbortController();
      const wait = PIECE_WAIT + 3000 * Math.min(3, b.tries || 0);
      const timer = setTimeout(() => ac.abort(), wait);
      try {
        const res = await fetch(b.url, { headers: { Range: `bytes=${a}-${a + CHUNK - 1}` }, signal: ac.signal, cache: 'no-store' });
        if (res.status === 200 && res.url && res.url !== b.url && b.redirects !== 2) {
          // the Archive's own address sometimes answers a fresh retry with the whole file (owner's log, Dec 21: a drop):
          // drop that and ask the storage server it sent us to, which honours the Range
          try { res.body?.cancel(); } catch {}
          b.redirects = (b.redirects || 0) + 1;
          b.url = res.url;
          resolved.set(b.orig, res.url);
          note('a piece came back whole: asking the storage server for just that piece');
          continue;
        }
        if (res.status !== 206) {
          try { res.body?.cancel(); } catch {}
          throw new Error(res.status === 200 ? 'no range support' : `download ${res.status}`);
        }
        bytes = new Uint8Array(await res.arrayBuffer());
        if (b.tries && res.url) { b.url = res.url; resolved.set(b.orig, res.url); } // the server that answered the retry
      } catch (e) {
        if (br !== b) return;
        b.tries = (b.tries || 0) + 1;
        b.url = fresh(b.orig); // the next try asks the Archive afresh, not the server that didn't answer
        const why = ac.signal.aborted ? `no answer in ${wait / 1000} s` : e?.message || e;
        // a whole file instead of a piece: asked afresh twice more before giving up (it was one server's answer)
        if ((/range support/.test(why) && b.tries > 2) || /download 4/.test(why) || (b.tries > 3 && remaining(b) < 4)) return fail(b, `the rest of the song didn't download (${why})`);
        note(`a piece of the song was slow to download (${why}): asking the Archive again (${b.tries})`);
        await sleep(300 * b.tries);
        continue;
      } finally {
        clearTimeout(timer);
      }
      if (br !== b) return;
      b.tries = 0;
      b.redirects = 0;
      const eof = bytes.length < CHUNK;
      let audio;
      try {
        audio = await decodeBytes(fromFrame(bytes));
      } catch (e) {
        if (br !== b) return;
        // try that stretch again from a little earlier in the file before giving up on memory for this song
        b.decodeTries = (b.decodeTries || 0) + 1;
        if (b.decodeTries <= 2 && b.next - OVERLAP - 16384 * b.decodeTries > 0) {
          note(`a piece of the song didn't decode (${e?.message || e}): trying it again`);
          b.next -= 16384;
          continue;
        }
        return fail(b, `a piece of the song didn't decode (${e?.message || e})`);
      }
      b.decodeTries = 0;
      if (br !== b) return;
      if (!join(b, audio, eof)) return;
      b.next = a + bytes.length;
      b.eof = eof;
      if (eof) b.len = readyTo(b);
    }
  }

  function fail(b, why) {
    b.failed = why;
    note(`${why}: will load it when the part in memory runs out`);
    return false;
  }

  /** Join a newly decoded piece onto the end of the bridge, on the same sample. */
  function join(b, audio, eof) {
    const P = b.last;
    const sr = ctx.sampleRate;
    const { buf, mono } = copyAudio(audio, 0, audio.length);
    const L = Math.round(0.3 * sr);
    const pEnd = Math.floor(sr * (P.buf.duration - 0.05));
    const hi = pEnd - L;
    const lo = Math.max(0, hi - Math.round(25 * sr));
    let shift = null, score = 0;
    // a short probe from just inside the new piece (its first frames may not decode cleanly), found in the old one
    for (const x of [0.4, 1.0, 1.8].map((v) => Math.round(v * sr))) {
      if (x + L > mono.length || hi <= lo) break;
      const probe = mono.subarray(x, x + L);
      const c = locate(probe, P.mono, (lo + hi) / 2, (hi - lo) / 2, 32);
      if (!c || c.score < 0.5) continue;
      const f = locate(probe, P.mono, c.pos, 96, 4);
      if (f && f.score > 0.8) { shift = f.pos - x; score = f.score; break; }
    }
    if (shift == null) return fail(b, 'could not find where the next piece of the song joins');
    // switch a little before the old piece's end, where both are clean
    const sw = Math.max(pEnd - Math.round(0.05 * sr), shift + Math.round(2.2 * sr));
    const j = sw - shift; // the same moment in the new piece
    const end = eof ? buf.length : buf.length - Math.round(0.05 * sr);
    if (sw >= pEnd || j >= end) return fail(b, 'the next piece of the song was too short');
    const T = P.t0 + (sw / sr - P.o);
    if (T - XF < ctx.currentTime + 0.05) return fail(b, 'the next piece of the song came too late');
    P.g.gain.setValueAtTime(1, T - XF);
    P.g.gain.linearRampToValueAtTime(0, T);
    try { P.src.stop(T + 0.02); } catch {}
    P.mono = null;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, T - XF);
    g.gain.linearRampToValueAtTime(1, T);
    src.connect(g).connect(b.g);
    const o = j / sr - XF;
    src.start(T - XF, o);
    const piece = { src, g, buf, mono, t0: T - XF, o };
    src.onended = () => dropPiece(b, piece);
    b.pieces.push(piece);
    b.last = piece;
    b.endT = piece.t0 + (end / sr - o);
    if (!b.joined++) note(`the rest of the song is streaming into memory (joined on the same sample, match ${score.toFixed(2)})`);
    return true;
  }

  /** A second of silence, looped by the muted element while songs play from memory. */
  let silence = null;
  const onSilence = (d) => !!silence && d.el.src === silence;
  function keepAlive() {
    const el = active.el;
    if (!silence) {
      const rate = 8000, n = rate;
      const b = new Uint8Array(44 + n);
      const v = new DataView(b.buffer);
      const w = (o, t) => [...t].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
      w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
      v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true);
      v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
      silence = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
    }
    release(active);
    active.unit = -1;
    active.failed = false;
    setVol(active, 0);
    el.loop = true;
    el.src = silence;
    el.play().catch((e) => note(`could not start the silent keep-alive: ${e?.name}`));
  }

  /**
   * A skip to the very song whose opening is already in memory (Next, or tapping it in the setlist):
   * start it from memory at once instead of waiting seconds for the Archive.
   */
  function skipFromMemory(k, dur = SKIP_BLEND, din = dur) {
    if (!prep || prep.status !== 'ready' || units[prep.u].segs[0] !== k || !canBridge()) return false;
    finishFade();
    transitioning = false;
    const why = cur < 0 ? 'first song' : dur > SKIP_BLEND ? 'changed now' : 'skipped ahead';
    const at = why === 'skipped ahead' ? skipFrom(prep) : null;
    if (at != null) { const p = prep; prep = null; startBridge('blend', 0, dur, why, din, { ...p, from: at }); }
    else startBridge('blend', 0, dur, why, din);
    if (!playing) setPlaying(true);
    return true;
  }

  function bridgeTick() {
    const b = br;
    const now = ctx.currentTime;
    if (!b.curSet && now >= b.t0) {
      b.curSet = true;
      setCur(units[b.u].segs[0]);
    }
    if (b.phase === 'bridge' && now >= b.fadeEnd + 0.05) {
      // the old song is faded out: from here the element only plays silence
      b.phase = 'memory';
      if (b.fromEl) keepAlive();
    }
    if (!b.curSet) return;
    // the next song: fetch its opening in time, and at the change play it from memory too
    const u = b.u;
    const next = units[u + 1];
    if (next) {
      const kind = next.rec === units[u].rec ? 'join' : 'blend';
      const cut = cutFor(u);
      const left = b.len != null ? b.len - cut - bridgePos() : Infinity;
      if ((prep?.u !== u + 1 || retryOpening(u + 1)) && (left < 90 || performance.now() - b.started > 3000)) prepareBridge(u + 1);
      if (prep?.u === u + 1 && prep.status === 'ready' && left <= (kind === 'join' ? 0.25 : outDur(u))) {
        return startBridge(kind, left, outDur(u), 'next song', inDur(u + 1));
      }
      if (cut && left <= 0) {
        note(`song ${segs[cur].entry + 1}: music over, ${cut}s of leftover tape skipped`);
        return playSeg(next.segs[0]);
      }
    }
    if (br === b && remaining(b) < 0.3) bridgeRanOut();
  }

  /** The music in memory is about to end: the song is over, or the rest of it couldn't be fetched in time. */
  function bridgeRanOut() {
    const b = br;
    if (!b) return;
    const u = b.u;
    if (b.eof) {
      if (u + 1 >= units.length) {
        cancelBridge();
        active.el.pause();
        setPlaying(false);
        return onEnd?.();
      }
      // same tape: the next track starts exactly where this one ends (no blend, never early)
      if (prep?.u === u + 1 && prep.status === 'ready') return startBridge(units[u + 1].rec === units[u].rec ? 'join' : 'blend', remaining(b), 0.3);
      return playSeg(units[u + 1].segs[0]);
    }
    note(`the rest of the song was not ready in time${b.failed ? '' : ' (still downloading)'}: loading it`);
    const t = cancelBridge();
    playSeg(cur, t);
  }

  /** Stop any bridge. Returns where it was (seconds into its song), if it had started. */
  let lastMem = null; // where the music from memory was when it stopped (a resume on the keep-alive goes back there)
  function cancelBridge() {
    const b = br;
    if (!b) return null;
    const t = b.curSet ? bridgePos() : null;
    if (t != null) lastMem = { k: cur, t };
    br = null;
    held = false;
    for (const pc of b.pieces) try { pc.src.stop(); pc.src.disconnect(); pc.g.disconnect(); } catch {}
    b.pieces = [];
    for (const n of [b.g, b.lv]) try { n.disconnect(); } catch {}
    active.el.loop = false;
    return t;
  }

  /** Carry on from memory where the system paused it; if the audio engine won't start again, load the song from there. */
  function unhold() {
    held = false;
    note('carrying on from memory where it was held');
    ctx?.resume().catch(() => {});
    active.el.play().catch(() => {});
    setPlaying(true);
    setTimeout(() => {
      if (br && playing && ctx && ctx.state !== 'running') {
        note('audio engine stayed stopped: loading the song from where it was');
        const t = cancelBridge();
        playSeg(cur, t != null ? Math.max(0, t - 1) : null);
      }
    }, 1500);
  }

  function startActive() {
    active.startedAt = performance.now();
    if (active.el.readyState < 3) setLoading(true);
    const el = active.el;
    startReq = { el, t: performance.now(), ct: el.currentTime };
    note(`play: song ${segs[cur]?.entry + 1}, ${active.stream ? 'streamed' : 'plain'}, ready ${el.readyState}`);
    el.play().catch((e) => {
      note(`play() refused: ${e?.name} ${e?.message || ''}`);
      // not allowed to start without a tap (e.g. after the route was rebuilt): show as paused
      if (e?.name === 'NotAllowedError' && active.el === el) {
        setPlaying(false);
        onBlocked?.();
      }
    });
    setPlaying(true);
    prefetcher.kick();
  }

  function isBuffered(deck, t) {
    const r = deck.el.buffered;
    for (let i = 0; i < r.length; i++) if (t >= r.start(i) && t < r.end(i) - 0.5) return true;
    return false;
  }

  /** Play seg k from its start (at = null: where the music starts) or `at` seconds in. */
  // Moving the progress bar while a song plays from memory (owner's log, Dec 27: a drag reloaded the song plainly, which
  // could start it over before it jumped): the part of the file from that second is fetched and decoded, the music
  // carries on meanwhile, and it blends to the new spot in 0.25 s. Falls back to a plain load where that can't work.
  let seekTo = null; // { t, k }: a seek waiting for its part of the file (the bar shows it meanwhile)
  let seekN = 0;
  async function seekFromMemory(t) {
    const b = br;
    const u = b.u;
    const k = units[u].segs[0];
    const s = segs[k];
    const plain = (why) => { if (seekTo?.n === n) { if (why) note(`moving to ${t.toFixed(0)} s: ${why}, loading it`); playSeg(cur, t); } };
    const n = ++seekN;
    seekTo = { t, k, n };
    onTime?.();
    if (s.tail) return plain('a borrowed lead-in');
    if (cur !== k) return plain('not the song in memory');
    if (t >= 8 && !midStart(parseMp3Head(openings.get(s.url)?.bytes || new Uint8Array(0)), t)) return plain('no header in memory');
    // two tries, the second asking the Archive afresh (its first answer is often slow or the whole file), before a plain load
    for (let tries = 0; tries < 2; tries++) {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 6000);
      try {
        const ready = await fetchPart(u, t, ac, tries, () => seekTo?.n === n);
        if (!ready || seekTo?.n !== n) return;
        if (br !== b || cur !== k) return plain('the music in memory moved on'); // the memory ran out meanwhile
        startBridge('blend', 0, 0.25, `moved to ${t.toFixed(0)} s`, 0.25, { ...ready, u, from: t });
        return;
      } catch (e) {
        if (seekTo?.n !== n) return;
        const why = ac.signal.aborted ? 'no answer in 6 s' : e?.message || e;
        if (tries) return plain(`didn't come from memory (${why})`);
        note(`moving to ${t.toFixed(0)} s: ${why}, asking the Archive again`);
      } finally {
        clearTimeout(timer);
      }
    }
  }

  function playSeg(k, at = null) {
    const s = segs[k];
    if (!s) return;
    seekTo = null;
    cancelBridge();
    if (at == null) at = s.tail ? s.introAt : s.entry === 0 && s.file === 0 ? inFor(0) : s.j === 0 && s.file === 0 ? s.trimIn || 0 : 0;
    finishFade();
    transitioning = false;
    // never 'move the playhead' of the silent keep-alive: it isn't the song (owner's log, Dec 21: song 10 'ended at 1.0 of 1.0 s')
    const b = active.unit === s.unit && !active.failed && !onSilence(active) ? bound(active, s.j) : null;
    if (b && (!active.stream || isBuffered(active, b.start + at))) {
      // already loaded in the playing deck: just move the playhead
      active.el.currentTime = b.start + at;
    } else if (standby.unit === s.unit && !standby.failed && s.j === 0 && Math.abs(at - (standby.inAt || 0)) < 0.5) {
      const old = active;
      active = standby;
      standby = old;
      release(standby);
      standby.unit = -1;
      if (!active.stream && active.el.readyState >= 1) active.el.currentTime = at;
    } else {
      release(standby);
      standby.unit = -1;
      load(active, s.unit, s.j, at);
    }
    setVol(active, 1);
    cur = -1;
    setCur(k);
    startActive();
    preloadNext();
    unlock(standby);
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      const vis = document.visibilityState;
      if (vis === 'hidden') hiddenAt = performance.now();
      note(`app ${vis === 'hidden' ? 'in the background' : 'back on screen'} (playing ${playing}, song ${active.el.paused ? 'paused' : 'running'}, audio engine ${ctx ? ctx.state : 'off'})`);
      if (ctx && playing && ctx.state !== 'running') ctx.resume().catch(() => {});
    });
  }

  const api = {
    get canCrossfade() { return fade || (graphWanted() && !!AC); },
    get levelMatching() { return graphWanted(); },
    get enhanced() { return enhanced; },
    get log() { return log.slice(); },
    /** take the latest line ending in `m` out of the log (a tester mark undone) */
    unnote(m) {
      for (let i = log.length - 1; i >= 0; i--) if (log[i].endsWith(` ${m}`)) { log.splice(i, 1); break; }
      try { localStorage.setItem(LS_LOG, JSON.stringify(log)); } catch {}
    },
    /** Add a line to the playback log (app events from main.js). */
    note,
    get seamless() { return useMse; },
    /** Whether one file of a tape runs into the next with no break: streamed, or played from memory on iPhone. */
    get joinsFiles() { return useMse || (oneDeck() && enhanced); },
    /** queue: entries from playQueue(); each entry has urls[] and id (recording). */
    setQueue(queue) {
      this.stop();
      segs = segsOf(queue);
      cur = -1;
      retried.clear();
      cancelBridge();
      prep = null;
      buildUnits();
      for (const d of decks) { release(d); d.unit = -1; d.el.removeAttribute('src'); d.el.load(); }
      // start fetching the opening of the show now, so Play starts right away
      if (units.length) load(active, 0);
      prefetcher.kick();
    },
    /** Play song i (file f); `at`: seconds into it (null: where the music starts). */
    /**
     * Swap in a new queue that holds the very file playing now (e.g. the whole original night of the
     * song you're hearing), without a break: the element keeps playing. False if that can't be done.
     */
    adopt(queue, i, f = 0) {
      const url = cur >= 0 ? segs[cur].url : null;
      const next = segsOf(queue);
      let k = next.findIndex((s) => s.entry === i && s.file === f);
      // a borrowed lead-in (main.js withLeadIn) shifts a song's files by one in one setlist and not the other: find it by its file
      if (url && (k < 0 || next[k].url !== url)) { const k2 = next.findIndex((s) => s.entry === i && s.url === url); if (k2 >= 0) k = k2; }
      // streaming plays a stretch of one tape as one stream: swap only when the new setlist keeps that very stretch, with
      // the song on now in the same place in it (a Miracle Set edited while playing, owner Dec 21)
      const sameStretch = () => {
        if (!useMse) return true;
        let a = k, b = k;
        while (a > 0 && next[a - 1].rec === next[k].rec) a--;
        while (b + 1 < next.length && next[b + 1].rec === next[k].rec) b++;
        const was = units[segs[cur].unit].segs.map((q) => segs[q].url);
        return k - a === segs[cur].j && b - a + 1 === was.length && was.every((u, q) => next[a + q].url === u);
      };
      const keep = url && playing && !fading && k >= 0 && next[k].url === url
        && (br ? br.curSet && br.phase === 'memory' : !active.failed && !onSilence(active) && (!active.stream || sameStretch()));
      if (!keep) return false;
      prep = null;
      release(standby);
      standby.unit = -1;
      segs = next;
      retried.clear();
      buildUnits();
      // playing from memory: the same file carries on, now as this song of the new setlist
      if (br) br.u = segs[k].unit;
      else active.unit = segs[k].unit;
      cur = -1;
      setCur(k);
      if (br) br.lv.gain.setTargetAtTime(levelOf(br.u), ctx.currentTime, 0.8);
      else setLevel(active, levelOf(active.unit), true);
      note(`same recording: carried on into the new setlist at song ${i + 1}`);
      prefetcher.kick();
      return true;
    },
    /** Whether a song's opening is already in memory (On Tour changes start once it is, owner, Dec 31). */
    openingReady(i) {
      const k = segs.findIndex((s) => s.entry === i && s.file === 0);
      const s = segs[k];
      if (!s || s.unit == null) return false;
      const oa = !s.tail && openings.get(atKey(s.url));
      return !!((oa && Math.abs(oa.at - inFor(s.unit)) < 0.5) || openings.get(s.tail ? tailKey(s.url) : s.url));
    },
    play(i, f = 0, at = null, { blend = SKIP_BLEND, din = blend } = {}) {
      ensureGraph();
      held = false;
      const k = segs.findIndex((s) => s.entry === i && s.file === f);
      if (k < 0) return;
      if (at == null && (skipFromMemory(k, blend, din) || jumpFromMemory(k, blend, din))) return;
      jumpToken++; // a plain play cancels a jump still decoding
      playSeg(k, at);
    },
    toggle({ tap = false } = {}) {
      if (tap && !playing && routeSuspect && ctx && cur >= 0) {
        const k = cur;
        const t = api.time().t;
        freshEngine();
        ensureGraph();
        playSeg(k, Math.max(0, t - 1));
        return;
      }
      ensureGraph();
      if (cur < 0) { if (segs.length && !jumpFromMemory(0)) playSeg(0); return; }
      if (playing && br) {
        // pausing mid-bridge: keep the place, in the element
        note('paused during a song change from memory');
        const t = cancelBridge();
        active.el.pause();
        if (t != null) load(active, segs[cur].unit, segs[cur].j, t);
        else setVol(active, 1);
        setPlaying(false);
        return;
      }
      if (playing) {
        finishFade();
        active.el.pause();
        setPlaying(false);
      } else if (held && br) {
        unhold();
      } else if (onSilence(active)) {
        // paused while the song played from memory: the element only holds the silent keep-alive, so load the song
        // itself from where it was (owner's log, Dec 21: Play restarted the 1 s of silence and the song 'ended')
        note('resuming: loading the song from where it was');
        playSeg(cur, lastMem?.k === cur ? Math.max(0, lastMem.t - 1) : null);
      } else {
        startActive();
      }
    },
    /** Play only, never pause (a car's or the lock screen's Play): picks up where it was, even if the system stopped the
     * music without saying so (the audio engine suspended while the app still thinks it plays). */
    resume() {
      ensureGraph();
      if (held && br) return unhold();
      if (cur < 0 || !playing) return this.toggle();
      if (br) {
        if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
        active.el.play().catch(() => {});
        setTimeout(() => {
          if (br && playing && ctx && ctx.state !== 'running') {
            note('audio engine stayed stopped after Play: loading the song from where it was');
            const t = cancelBridge();
            playSeg(cur, t != null ? Math.max(0, t - 1) : null);
          }
        }, 1500);
        return;
      }
      if (active.el.paused) startActive();
    },
    stop() {
      cancelBridge();
      finishFade();
      for (const d of decks) d.el.pause();
      transitioning = false;
      setPlaying(false);
    },
    /** Seek within the current song. */
    seek(t) {
      if (cur < 0) return;
      // never past the music's end: what's left of the tape there is cut, so the song would count as over (owner's log,
      // Dec 27: dragging to the end of Dire Wolf skipped to the next song, and again, two songs on)
      const end = this.time().d;
      if (Number.isFinite(end)) t = Math.min(t, Math.max(0, end - 6));
      t = Math.max(0, t);
      if (br) {
        if (br.curSet && br.phase === 'memory' && ctx) return seekFromMemory(t);
        return playSeg(cur, t);
      }
      finishFade();
      const b = bound(active, segs[cur].j);
      if (!active.stream) {
        active.el.currentTime = t;
        return;
      }
      const target = (b ? b.start : 0) + t;
      if (isBuffered(active, target)) {
        active.el.currentTime = target;
        return;
      }
      const wasPlaying = playing;
      playSeg(cur, t); // not buffered: restart the stream from there
      if (!wasPlaying) this.toggle();
    },
    /** Where the song is, and how long it plays: the file's length less the leftover tape cut at its end. */
    time() {
      if (cur < 0) return { t: 0, d: NaN };
      const unit = units[segs[cur].unit];
      const cut = unit && unit.segs[unit.segs.length - 1] === cur ? cutFor(segs[cur].unit) : 0;
      const end = (len) => (len != null && Number.isFinite(len) ? Math.max(1, len - cut) : NaN);
      if (br?.curSet) return { t: seekTo?.k === cur ? seekTo.t : bridgePos(), d: end(br.len) };
      const b = bound(active, segs[cur].j);
      const t = active.el.currentTime - (b ? b.start : 0);
      return { t: Math.max(0, t), d: end(b?.len) };
    },
    get playing() { return playing; },
    /** What's playing, for visuals (null when the sound doesn't pass through Web Audio). */
    get analyser() { return tap && ctx && ctx.state === 'running' && graphWanted() ? tap : null; },
    get loading() { return loading; },
    get current() { return cur >= 0 ? { entry: segs[cur].entry, file: segs[cur].file } : null; },
    _decks: decks, // for tests
    _levels: levels,
    get _route() { return ctx ? { state: ctx.state, heard, off: graphOff } : { off: graphOff }; },
  };
  return api;
}
