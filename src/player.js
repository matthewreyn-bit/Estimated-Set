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
// crossfaded. iPhones and iPads don't let a web page change an <audio> element's volume,
// so there that change is a straight gapless cut instead.
// If timers are slowed in the background, the 'ended' event still moves on.

import { MseStream, mseSupported } from './mse.js';

const CROSSFADE = 2.0; // seconds, between different nights
const JOIN_LEAD = 0.06; // seconds early to start the next file on the same tape (plain mode)
const TICK = 50; // ms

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

export function createPlayer({ onTrack, onTime, onPlayState, onError, onEnd, onLoading, seamless = true } = {}) {
  const decks = [0, 1].map(() => {
    const el = document.createElement('audio');
    el.preload = 'auto';
    return { el, unit: -1, stream: null, failed: false };
  });
  let active = decks[0];
  let standby = decks[1];
  let segs = []; // [{ entry, file, url, rec, unit, j }]
  let units = []; // [{ segs: [k...], rec }]
  let cur = -1; // current seg
  let playing = false;
  let transitioning = false;
  let fading = null;
  let timer = null;
  let loading = false;
  let unlocked = false;
  let useMse = seamless && mseSupported();
  const fade = canFadeVolume();

  const setLoading = (v) => {
    if (loading !== v) {
      loading = v;
      onLoading?.(v);
    }
  };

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
  const streamed = (u) => useMse && units[u].segs.length > 1;

  /** Where seg j of the deck's unit sits on the deck's timeline. */
  function bound(deck, j) {
    if (deck.stream) return deck.stream.bounds[j];
    return j === 0 ? { start: 0, len: Number.isFinite(deck.el.duration) ? deck.el.duration : null } : null;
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

  function load(deck, u, j = 0, at = 0) {
    release(deck);
    deck.unit = u;
    deck.failed = false;
    deck.el.volume = 1;
    const unit = units[u];
    if (streamed(u)) {
      deck.stream = new MseStream(deck.el, unit.segs.map((k) => segs[k].url), {
        start: j,
        at,
        onFail: () => streamFailed(deck),
        onBounds: () => deck === active && onTime?.(),
      });
      deck.startAt = null;
    } else {
      deck.el.src = segs[unit.segs[0]].url;
      deck.el.load();
      deck.startAt = at || null;
    }
  }

  /** Streaming didn't work (e.g. no CORS): switch to plain playback for good. */
  function streamFailed(deck) {
    if (!useMse) return;
    useMse = false;
    const k = deck === active && cur >= 0 ? cur : -1;
    const wasPlaying = playing;
    for (const d of decks) { release(d); d.unit = -1; }
    buildUnits();
    if (k >= 0 && wasPlaying) playSeg(k);
    else if (units.length) load(active, k >= 0 ? segs[k].unit : 0);
  }

  function preloadNext() {
    const u = segs[cur]?.unit;
    if (u == null || u + 1 >= units.length || fading) return;
    if (standby.unit === u + 1 && !standby.failed) return;
    load(standby, u + 1);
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
    fading.to.el.volume = 1;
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
    return next.rec === units[u].rec ? 'join' : fade ? 'blend' : 'cut';
  }

  /** Start the standby deck (holding the next unit) and hand over to it. */
  function handOver(kind) {
    const next = standby;
    transitioning = true;
    if (!next.stream) next.el.currentTime = 0;
    next.el.volume = kind === 'blend' ? 0 : 1;
    next.el.play().catch(() => {});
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
      fading.to.el.volume = Math.sin((x * Math.PI) / 2);
      fading.from.el.volume = Math.cos((x * Math.PI) / 2);
      if (x >= 1) finishFade();
    }
    if (!playing || cur < 0) return onTime?.();
    const k = segAt(active);
    if (k !== cur) setCur(k);
    onTime?.();
    if (transitioning || fading) return;
    const kind = crossKind();
    if (!kind) return;
    const left = unitEnd(active) - active.el.currentTime;
    if (!Number.isFinite(left)) return;
    const u = segs[cur].unit;
    if (standby.unit !== u + 1) preloadNext();
    const ready = standby.unit === u + 1 && !standby.failed && standby.el.readyState >= 3;
    if (ready && left <= (kind === 'blend' ? CROSSFADE : JOIN_LEAD)) handOver(kind);
  }

  function onEnded(deck) {
    if (deck !== active || !playing) return;
    const u = segs[cur].unit;
    if (u + 1 >= units.length) {
      setPlaying(false);
      return onEnd?.();
    }
    finishFade();
    if (standby.unit === u + 1 && !standby.failed) handOver('cut');
    else playSeg(units[u + 1].segs[0]);
  }

  for (const d of decks) {
    d.el.addEventListener('ended', () => onEnded(d));
    d.el.addEventListener('error', () => {
      if (!d.el.getAttribute('src')) return;
      if (d.stream) return streamFailed(d);
      d.failed = true;
      if (d === active && playing) {
        setLoading(false);
        onError?.(segs[cur]?.entry);
      }
    });
    d.el.addEventListener('timeupdate', () => {
      if (d !== active) return;
      if (playing && cur >= 0) {
        const k = segAt(d);
        if (k !== cur) setCur(k);
      }
      onTime?.();
    });
    d.el.addEventListener('loadedmetadata', () => {
      if (d.startAt) { d.el.currentTime = d.startAt; d.startAt = null; }
      if (d === active) onTime?.();
    });
    d.el.addEventListener('waiting', () => d === active && playing && setLoading(true));
    d.el.addEventListener('playing', () => d === active && setLoading(false));
    // lock-screen / headphone controls pause the element directly
    d.el.addEventListener('pause', () => {
      if (d === active && playing && !d.el.ended && !transitioning && !fading) setPlaying(false);
    });
  }

  function startActive() {
    if (active.el.readyState < 3) setLoading(true);
    active.el.play().catch(() => {});
    setPlaying(true);
  }

  function isBuffered(deck, t) {
    const r = deck.el.buffered;
    for (let i = 0; i < r.length; i++) if (t >= r.start(i) && t < r.end(i) - 0.5) return true;
    return false;
  }

  /** Play seg k from its start (or `at` seconds in). */
  function playSeg(k, at = 0) {
    const s = segs[k];
    if (!s) return;
    finishFade();
    transitioning = false;
    const b = active.unit === s.unit && !active.failed ? bound(active, s.j) : null;
    if (b && (!active.stream || isBuffered(active, b.start + at))) {
      // already loaded in the playing deck: just move the playhead
      active.el.currentTime = b.start + at;
    } else if (standby.unit === s.unit && !standby.failed && s.j === 0 && at === 0) {
      const old = active;
      active = standby;
      standby = old;
      release(standby);
      standby.unit = -1;
      if (!active.stream) active.el.currentTime = 0;
    } else {
      release(standby);
      standby.unit = -1;
      load(active, s.unit, s.j, at);
    }
    active.el.volume = 1;
    cur = -1;
    setCur(k);
    startActive();
    preloadNext();
    unlock(standby);
  }

  return {
    get canCrossfade() { return fade; },
    get seamless() { return useMse; },
    /** queue: entries from playQueue(); each entry has urls[] and id (recording). */
    setQueue(queue) {
      this.stop();
      segs = queue.flatMap((e, entry) => e.urls.map((url, file) => ({ entry, file, url, rec: e.id })));
      cur = -1;
      buildUnits();
      for (const d of decks) { release(d); d.unit = -1; d.el.removeAttribute('src'); d.el.load(); }
      // start fetching the opening of the show now, so Play starts right away
      if (units.length) load(active, 0);
    },
    play(i, f = 0) {
      const k = segs.findIndex((s) => s.entry === i && s.file === f);
      if (k >= 0) playSeg(k);
    },
    toggle() {
      if (cur < 0) return playSeg(0);
      if (playing) {
        finishFade();
        active.el.pause();
        setPlaying(false);
      } else {
        startActive();
      }
    },
    stop() {
      finishFade();
      for (const d of decks) d.el.pause();
      transitioning = false;
      setPlaying(false);
    },
    /** Seek within the current song. */
    seek(t) {
      if (cur < 0) return;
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
      const b = bound(active, segs[cur].j);
      const t = active.el.currentTime - (b ? b.start : 0);
      return { t: Math.max(0, t), d: b && b.len != null ? b.len : NaN };
    },
    get playing() { return playing; },
    get loading() { return loading; },
    get current() { return cur >= 0 ? { entry: segs[cur].entry, file: segs[cur].file } : null; },
    _decks: decks, // for tests
  };
}
