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

import { MseStream, mseSupported } from './mse.js';
import { createPrefetcher, levels, openings, resolved } from './prefetch.js';
import { locate, bytesFor } from './bridge.js';

const CROSSFADE = 2.0; // seconds, between different nights
const SKIP_BLEND = 0.3; // seconds, when the listener skips to a song already in memory
const JOIN_LEAD = 0.06; // seconds early to start the next file on the same tape (plain mode)
const TICK = 50; // ms
const BRIDGE_SECS = 30; // seconds of the next song's opening kept in memory (iPhone, see bridge.js)
const BRIDGE_LEAD = 2.5; // seconds ahead of the bridge to start loading the rest of the song
const TAKE_OVER = 0.4; // seconds of blend when the element takes over from the bridge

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
export function createPlayer({ onTrack, onTime, onPlayState, onError, onEnd, onLoading, onBlocked, seamless = true, enhanced = !appleWebKit() } = {}) {
  // kept across page reloads (turning Enhanced playback on reloads the page)
  const LS_LOG = 'estimated-setlist:log';
  const log = (() => { try { return JSON.parse(localStorage.getItem(LS_LOG)) || []; } catch { return []; } })();
  const note = (m) => {
    log.push(`${new Date().toISOString().slice(11, 19)} ${m}`);
    while (log.length > 80) log.shift();
    try { localStorage.setItem(LS_LOG, JSON.stringify(log)); } catch {}
  };
  // Did the last page close normally, or did the phone end it (memory, a crash)? pagehide marks a normal close.
  const last = log[log.length - 1] || '';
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
  const canBridge = () => oneDeck() && !!ctx && ctx.state === 'running' && !!active.g?.big;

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
    el.preservesPitch = false; // only matters while lining up a muted element with a bridge
    el.webkitPreservesPitch = false;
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
      if (playing && cur >= 0) {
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
      if (br) return; // the player paused it itself, to load the rest of the next song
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
        setPlaying(false);
      } else if (d.el === el && fading && !el.ended) {
        note(`${d === active ? 'incoming' : 'outgoing'} song paused by the system during a crossfade`);
      }
    });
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
        ctx.addEventListener?.('statechange', () => note(`audio engine ${ctx.state}`));
      }
      for (const d of decks) {
        if (d.g) continue;
        const src = ctx.createMediaElementSource(d.el);
        const fadeG = ctx.createGain();
        const level = ctx.createGain();
        const an = ctx.createAnalyser();
        an.fftSize = 512;
        src.connect(fadeG).connect(level).connect(ctx.destination);
        src.connect(an); // listens before the fade, so a deck fading in isn't taken for silence
        const big = ctx.createAnalyser(); // longer window, to line the element up with a bridge
        big.fftSize = 32768;
        src.connect(big);
        d.g = { fade: fadeG, level, an, big, buf: new Float32Array(512) };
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
  function levelOf(u) {
    const unit = units[u];
    return unit ? levels.get(segs[units[runStart(u)].segs[0]].url) ?? 1 : 1;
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
        if (segs[k].file !== 0) return;
        const level = graphWanted() && firstOfUnit.has(k);
        const opening = useMse || oneDeck(); // iPhone: openings in memory so a tapped song starts at once
        if (opening || level) order.push({ url: segs[k].url, opening, level });
      };
      for (let k = from; k < segs.length; k++) add(k);
      for (let k = from - 1; k >= 0; k--) add(k);
      return order;
    },
    busy: () => loading,
    onLevel(url) {
      for (const d of decks) {
        if (d.unit >= 0 && segs[units[runStart(d.unit)].segs[0]].url === url) setLevel(d, levels.get(url), d === active && playing);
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
    return newNight(u) && s.file === 0 ? s.trimIn || 0 : 0;
  }
  /** Seconds to drop before the end of unit u when the next unit is another night. */
  function cutFor(u) {
    const unit = units[u];
    const last = segs[unit.segs[unit.segs.length - 1]];
    const next = units[u + 1];
    return next && next.rec !== unit.rec && last.trimCut ? last.trimCut : 0;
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
  function release(deck) {
    deck.stream?.close();
    deck.stream = null;
    deck.el.pause();
  }

  function load(deck, u, j = 0, at = 0, fresh = false) {
    release(deck);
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
      deck.el.src = fresh ? `${url}${url.includes('?') ? '&' : '?'}retry=${Date.now()}` : resolved.get(url) || url;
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
      fading = { from: old, to: next, start: performance.now(), dur: CROSSFADE * 1000 };
    } else {
      release(old);
      old.unit = -1;
      preloadNext();
    }
  }

  function tick() {
    if (fading) {
      const x = Math.min(1, (performance.now() - fading.start) / fading.dur);
      // equal-power curves keep the loudness steady through the blend
      setVol(fading.to, Math.sin((x * Math.PI) / 2));
      setVol(fading.from, Math.cos((x * Math.PI) / 2));
      if (x >= 1) finishFade();
    }
    if (!playing || cur < 0) return onTime?.();
    if (br) {
      bridgeTick();
      return onTime?.();
    }
    watchdog();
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
      if (prep?.u !== u + 1 && (left < 90 || performance.now() - (active.startedAt || 0) > 3000)) prepareBridge(u + 1);
      if (prep?.u === u + 1 && prep.status === 'ready' && left <= (kind === 'join' ? 0.25 : CROSSFADE)) {
        return startBridge(kind === 'join' ? 'join' : 'blend', left);
      }
    }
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
    if (ready && left <= (kind === 'blend' ? CROSSFADE : JOIN_LEAD)) handOver(kind);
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
    finishFade();
    if (standby.unit === u + 1 && !standby.failed) handOver('cut');
    else playSeg(units[u + 1].segs[0]);
  }

  for (const d of decks) makeEl(d);

  function segsOf(queue) {
    return queue.flatMap((e, entry) => e.urls.map((url, file) => ({
      entry, file, url, rec: e.id,
      trimIn: file === 0 ? e.trimIn : undefined,
      trimCut: file === e.urls.length - 1 ? e.trimCut : undefined,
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

  /** Decode a song's opening (the first bytes of its file) from `at` s on: { buf, mono, off }. */
  async function decodeOpening(bytes, at, min = 8, max = BRIDGE_SECS + 2) {
    const audio = await new Promise((ok, no) => {
      const r = ctx.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ok, no);
      if (r?.then) r.then(ok, no);
    });
    const sr = audio.sampleRate;
    const from = Math.max(0, Math.floor((at - 0.5) * sr));
    // keep only what's needed (the owner's log, Dec 19: 51 s were kept for a 30 s opening; memory counts on iPhone)
    const n = Math.min(audio.length - from, Math.floor(sr * max));
    if (n < sr * min) throw new Error('opening too short');
    const chans = Math.min(2, audio.numberOfChannels);
    const buf = ctx.createBuffer(chans, n, sr);
    const mono = new Float32Array(n);
    for (let c = 0; c < chans; c++) {
      const d = audio.getChannelData(c).subarray(from, from + n);
      buf.getChannelData(c).set(d);
      for (let i = 0; i < n; i++) mono[i] += d[i] / chans;
    }
    return { buf, mono, off: from / sr };
  }

  /**
   * Tapping a song further down the setlist (owner, Dec 19: "huge lags"): the first ~15 s of every song
   * is kept in memory in the background (prefetch.js), so the tapped song starts from there at once,
   * blended in, while the one element loads the rest. Falls back to a plain load if it can't.
   */
  let jumpToken = 0;
  function jumpFromMemory(k) {
    const s = segs[k];
    const u = s?.unit;
    const o = s && openings.get(s.url);
    if (cur < 0 || br || !o || u == null || units[u].segs[0] !== k || !canBridge()) return false;
    const token = ++jumpToken;
    const t0 = performance.now();
    decodeOpening(o.bytes, inFor(u), 4, 20).then((ready) => {
      if (token !== jumpToken || br || !canBridge()) return token === jumpToken && playSeg(k);
      prep = { u, status: 'ready', ...ready };
      note(`tapped song's opening decoded from memory in ${Math.round(performance.now() - t0)} ms (${ready.buf.duration.toFixed(0)} s)`);
      if (!skipFromMemory(k)) playSeg(k);
    }, (e) => {
      note(`tapped song not playable from memory (${e?.message || e}): loading it`);
      if (token === jumpToken) playSeg(k);
    });
    return true;
  }

  /** Fetch and decode the opening of unit u (from where it will start), ready to play from memory. */
  async function prepareBridge(u) {
    const s = segs[units[u].segs[0]];
    const at = inFor(u);
    const p = (prep = { u, status: 'loading' });
    try {
      const res = await fetch(resolved.get(s.url) || s.url);
      if (!res.ok) throw new Error(`download ${res.status}`);
      if (res.url) resolved.set(s.url, res.url);
      const bytes = await readUpTo(res, bytesFor(at + BRIDGE_SECS));
      if (prep !== p) return;
      const ready = await decodeOpening(bytes, at);
      if (prep !== p) return;
      Object.assign(p, ready, { status: 'ready' });
      note(`next song's opening ready in memory (${ready.buf.duration.toFixed(0)} s)`);
    } catch (e) {
      if (prep === p) {
        p.status = 'failed';
        note(`next song's opening not loaded: ${e?.message || e}`);
      }
    }
  }

  /** Where the bridge is, in seconds into its song. */
  const bridgePos = () => br.off + Math.max(0, ctx.currentTime - br.t0);
  const remaining = (b) => b.p.off + b.p.buf.duration - bridgePos();

  /** Play the next song's opening from memory: blended over the old song, or joined right at its end. */
  function startBridge(kind, left, dur = CROSSFADE, why = 'next song') {
    const p = prep;
    const u = p.u;
    const now = ctx.currentTime;
    const when = kind === 'join' ? now + Math.max(0, left) : now;
    const src = ctx.createBufferSource();
    src.buffer = p.buf;
    const g = ctx.createGain();
    const lv = ctx.createGain();
    lv.gain.value = levelOf(u);
    const an = ctx.createAnalyser();
    an.fftSize = 32768;
    src.connect(g).connect(lv).connect(ctx.destination);
    src.connect(an);
    const old = active.g.fade.gain;
    old.cancelScheduledValues(now);
    old.setValueAtTime(old.value, now);
    if (kind === 'blend') {
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(1, when + dur);
      old.linearRampToValueAtTime(0, when + dur);
    } else {
      // same tape, next track: no transition at all, just the next track right at the end of this one
      // (10 ms ramps only so the switch can't click)
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(1, when + 0.01);
      old.setValueAtTime(old.value, Math.max(now, when - 0.01));
      old.linearRampToValueAtTime(0, when);
    }
    const off = Math.max(0, inFor(u) - p.off);
    src.start(when, off);
    br = { u, p, src, g, lv, an, t0: when, off: p.off + off, phase: 'bridge', curSet: false,
      fadeEnd: when + (kind === 'blend' ? dur : 0), trace: [], err: null };
    src.onended = () => br && br.src === src && bridgeRanOut();
    prep = null;
    note(`${why}: ${kind}, from memory`);
  }

  /**
   * A skip to the very song whose opening is already in memory (Next, or tapping it in the setlist):
   * start it from memory at once instead of waiting seconds for the Archive.
   */
  function skipFromMemory(k) {
    if (cur < 0 || br || !prep || prep.status !== 'ready' || units[prep.u].segs[0] !== k || !canBridge()) return false;
    finishFade();
    transitioning = false;
    startBridge('blend', 0, SKIP_BLEND, 'skipped ahead');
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
      // the old song is faded out: load the rest of the new one, muted, a little ahead of the bridge
      b.phase = 'loading';
      b.loadT = performance.now();
      b.target = bridgePos() + BRIDGE_LEAD;
      load(active, b.u, 0, b.target);
      setVol(active, 0);
      active.el.play().catch((e) => note(`could not start the rest of the song: ${e?.name}`));
    } else if (b.phase === 'loading') {
      const el = active.el;
      if (!el.paused && el.readyState >= 3 && el.currentTime > b.target + 0.05) {
        b.phase = 'align';
        note(`rest of the song playing (muted) after ${((performance.now() - b.loadT) / 1000).toFixed(1)} s`);
        align(b);
      }
    }
    if (br === b && remaining(b) < 0.3) bridgeRanOut();
  }

  /** Seconds the element is behind the bridge (negative: ahead), from what both are playing. */
  function measure(b) {
    const big = active.g.big;
    const N = big.fftSize;
    const x = new Float32Array(N);
    const y = new Float32Array(N);
    big.getFloatTimeDomainData(x);
    b.an.getFloatTimeDomainData(y);
    const sr = ctx.sampleRate;
    const ref = b.p.mono;
    const rb = locate(y, ref, (bridgePos() - b.p.off) * sr - N, 0.25 * sr, 8);
    const re = locate(x, ref, (active.el.currentTime - b.p.off) * sr - N, 1.5 * sr, 16);
    if (!rb || !re || rb.score < 0.5 || re.score < 0.5) return null;
    return (rb.pos - re.pos) / sr;
  }

  /** Nudge the muted element into step with the bridge, then hand over. */
  /**
   * Line the element (muted, playing the rest of the song) up with the bridge, then hand over.
   * Owner's log, Dec 19: on iPhone every playbackRate change made the element stall, so nudging by speed never
   * converged (-2531 > 1298 > 1431 ms) and the hand-over replayed a second or two. Now the speed is never touched:
   * an element ahead of the bridge is paused for exactly that long (it stays buffered, so it picks up at once; the
   * time it takes to pick up is learned as `comp`), and one behind jumps ahead past the bridge first.
   */
  let comp = 0.04; // seconds an element takes to pick up after a pause (learned)
  const SETTLE = 800; // ms after a pause or jump before measuring again (the analyser holds the last 0.74 s)
  async function align(b) {
    const el = active.el;
    el.playbackRate = 1;
    const push = (x) => { if (b.trace[b.trace.length - 1] !== x || typeof x === 'number') b.trace.push(x); };
    let held = false;
    while (br === b) {
      await sleep(200);
      if (br !== b) return;
      if (remaining(b) < 1.5) break;
      // measure only while the element really plays (a stall would throw the measurement off)
      const t0 = el.currentTime;
      await sleep(250);
      if (br !== b) return;
      if (el.paused || el.readyState < 3 || el.currentTime - t0 < 0.15) {
        push('stall');
        continue;
      }
      const d = measure(b); // seconds the element is behind the bridge (negative: ahead)
      if (d == null) {
        push('?');
        continue;
      }
      b.err = d;
      push(Math.round(d * 1000));
      if (held && Math.abs(d) < 0.5) comp = Math.min(0.4, Math.max(0, comp + d)); // learn from the last pause
      held = false;
      if (Math.abs(d) <= 0.03) break;
      if (d < 0 && d > -5) {
        const wait = Math.max(0, -d - comp);
        el.pause();
        push(`hold ${Math.round(wait * 1000)}`);
        await sleep(wait * 1000);
        if (br !== b) return;
        held = true;
        el.play().catch(() => {});
        await sleep(SETTLE);
      } else {
        // behind (or far off): jump a little past the bridge, then the next round holds it back to it
        el.currentTime = Math.max(0, el.currentTime + d + 1.2);
        push('jump');
        await sleep(SETTLE);
      }
    }
    takeOver(b, b.err == null || Math.abs(b.err) > 0.04 ? 'not lined up in time' : '');
  }

  /** Blend from the bridge to the element (both now playing the same thing in step). */
  function takeOver(b, why = '') {
    if (br !== b) return;
    const now = ctx.currentTime;
    const eg = active.g.fade.gain;
    eg.cancelScheduledValues(now);
    eg.setValueAtTime(0, now);
    // in step: a short blend can't be heard; not in step: a quick switch (a long blend of two copies a second or
    // two apart sounded like the section repeating, owner's log Dec 19)
    const T = why ? 0.15 : TAKE_OVER;
    eg.linearRampToValueAtTime(1, now + T);
    const bg = b.g.gain;
    bg.cancelScheduledValues(now);
    bg.setValueAtTime(bg.value, now);
    bg.linearRampToValueAtTime(0, now + T);
    try { b.src.stop(now + T + 0.05); } catch {}
    active.el.playbackRate = 1;
    active.startedAt = performance.now();
    br = null;
    setTimeout(() => { for (const n of [b.src, b.g, b.lv, b.an]) try { n.disconnect(); } catch {} }, (T + 0.3) * 1000);
    // trace: how far apart (ms) the two were at each check, before each nudge
    note(`handed over from memory${b.err != null ? ` (lined up: ${b.trace.slice(-12).join(' > ')} ms)` : ' (not lined up)'}${why ? `, ${why}` : ''}`);
  }

  /** The bridge is about to end: hand over if the element plays, otherwise load the song plainly. */
  function bridgeRanOut() {
    const b = br;
    if (!b) return;
    if (b.phase === 'align') return takeOver(b, 'opening ran out');
    note('the rest of the song was not ready in time: loading it');
    const t = cancelBridge();
    playSeg(cur, t);
  }

  /** Stop any bridge. Returns where it was (seconds into its song), if it had started. */
  function cancelBridge() {
    const b = br;
    if (!b) return null;
    const t = b.curSet ? bridgePos() : null;
    br = null;
    try { b.src.stop(); } catch {}
    for (const n of [b.src, b.g, b.lv, b.an]) try { n.disconnect(); } catch {}
    active.el.playbackRate = 1;
    return t;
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
  function playSeg(k, at = null) {
    const s = segs[k];
    if (!s) return;
    cancelBridge();
    if (at == null) at = s.j === 0 && s.file === 0 ? s.trimIn || 0 : 0;
    finishFade();
    transitioning = false;
    const b = active.unit === s.unit && !active.failed ? bound(active, s.j) : null;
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
    get seamless() { return useMse; },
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
      const keep = url && playing && !br && !active.stream && !active.failed && !fading;
      const next = segsOf(queue);
      const k = next.findIndex((s) => s.entry === i && s.file === f);
      if (!keep || k < 0 || next[k].url !== url) return false;
      cancelBridge();
      prep = null;
      release(standby);
      standby.unit = -1;
      segs = next;
      retried.clear();
      buildUnits();
      active.unit = segs[k].unit;
      cur = -1;
      setCur(k);
      setLevel(active, levelOf(active.unit), true);
      note(`same recording: carried on into the new setlist at song ${i + 1}`);
      prefetcher.kick();
      return true;
    },
    play(i, f = 0, at = null) {
      ensureGraph();
      const k = segs.findIndex((s) => s.entry === i && s.file === f);
      if (k < 0) return;
      if (at == null && (skipFromMemory(k) || jumpFromMemory(k))) return;
      jumpToken++; // a plain play cancels a jump still decoding
      playSeg(k, at);
    },
    toggle() {
      ensureGraph();
      if (cur < 0) return playSeg(0);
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
      } else {
        startActive();
      }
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
      if (br) return playSeg(cur, t);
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
    time() {
      if (cur < 0) return { t: 0, d: NaN };
      if (br?.curSet) {
        const b = br.phase === 'bridge' ? null : bound(active, 0);
        return { t: bridgePos(), d: b && b.len != null ? b.len : NaN };
      }
      const b = bound(active, segs[cur].j);
      const t = active.el.currentTime - (b ? b.start : 0);
      return { t: Math.max(0, t), d: b && b.len != null ? b.len : NaN };
    },
    get playing() { return playing; },
    get loading() { return loading; },
    get current() { return cur >= 0 ? { entry: segs[cur].entry, file: segs[cur].file } : null; },
    _decks: decks, // for tests
    _levels: levels,
    get _route() { return ctx ? { state: ctx.state, heard, off: graphOff } : { off: graphOff }; },
  };
  return api;
}
