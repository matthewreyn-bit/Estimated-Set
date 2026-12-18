// Gapless player: two <audio> "decks" take turns.
//
// While one deck plays, the other loads the next file. Shortly before the current file
// ends, the next deck starts, so there is no silence while the next file loads.
//  - Files that follow each other on the same tape (same recording) are joined with a
//    straight cut, a few hundredths of a second early, to cover the MP3 padding.
//  - Files from different nights are crossfaded, so the crowd and tape sound blend.
//    iPhones and iPads don't let a web page change an <audio> element's volume, so there
//    the change is a straight gapless cut instead.
// If the page is in the background and timers are slowed, the 'ended' event still
// moves on to the already-loaded next deck.

const CROSSFADE = 2.0; // seconds, between different nights
const JOIN_LEAD = 0.06; // seconds early to start the next file on the same tape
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

export function createPlayer({ onTrack, onTime, onPlayState, onError, onEnd, onLoading } = {}) {
  const decks = [0, 1].map(() => {
    const el = document.createElement('audio');
    el.preload = 'auto';
    return { el, seg: -1 };
  });
  let active = decks[0];
  let standby = decks[1];
  let segs = []; // [{ entry, file, url, rec }]
  let cur = -1;
  let playing = false;
  let transitioning = false;
  let fading = null; // { from, to, start, dur }
  let timer = null;
  const fade = canFadeVolume();
  let unlocked = false;
  let loading = false;
  const setLoading = (v) => {
    if (loading !== v) {
      loading = v;
      onLoading?.(v);
    }
  };

  // -- helpers ---------------------------------------------------------------
  const kindAfter = (k) => {
    const a = segs[k];
    const b = segs[k + 1];
    if (!a || !b) return null;
    return a.rec === b.rec ? 'join' : fade ? 'blend' : 'cut';
  };
  const leadFor = (kind) => (kind === 'blend' ? CROSSFADE : JOIN_LEAD);

  function load(deck, k) {
    deck.seg = k;
    deck.failed = false;
    deck.el.src = segs[k].url;
    deck.el.volume = 1;
    deck.el.load();
  }

  function preloadNext() {
    const k = cur + 1;
    if (k >= segs.length || standby.seg === k || fading) return;
    load(standby, k);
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
    fading.from.el.pause();
    fading.from.el.volume = 1;
    fading.to.el.volume = 1;
    fading = null;
    preloadNext();
  }

  function becomeActive(next) {
    const old = active;
    active = next;
    standby = old;
    cur = next.seg;
    transitioning = false;
    onTrack?.(segs[cur].entry, segs[cur].file);
    return old;
  }

  /** Start the standby deck (already holding segment cur+1) and hand over to it. */
  function handOver(kind) {
    const next = standby;
    transitioning = true;
    next.el.currentTime = 0;
    next.el.volume = kind === 'blend' ? 0 : 1;
    next.el.play().catch(() => {});
    const old = becomeActive(next);
    if (kind === 'blend') {
      fading = { from: old, to: next, start: performance.now(), dur: CROSSFADE * 1000 };
    } else {
      old.el.pause();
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
    onTime?.();
    if (transitioning || !playing) return;
    const kind = kindAfter(cur);
    if (!kind) return;
    const el = active.el;
    const left = el.duration - el.currentTime;
    if (!Number.isFinite(left)) return;
    if (standby.seg !== cur + 1) preloadNext();
    const ready = standby.seg === cur + 1 && !standby.failed && standby.el.readyState >= 3;
    if (ready && left <= leadFor(kind) && !fading) handOver(kind);
  }

  function onEnded(deck) {
    if (deck !== active || !playing) return;
    if (cur + 1 >= segs.length) {
      setPlaying(false);
      return onEnd?.();
    }
    finishFade();
    if (standby.seg === cur + 1 && !standby.failed) handOver('cut');
    else playSeg(cur + 1);
  }

  for (const d of decks) {
    d.el.addEventListener('ended', () => onEnded(d));
    d.el.addEventListener('error', () => {
      if (!d.el.getAttribute('src')) return;
      d.failed = true;
      if (d === active && playing) {
        setLoading(false);
        onError?.(segs[cur]?.entry);
      }
    });
    d.el.addEventListener('timeupdate', () => d === active && onTime?.());
    d.el.addEventListener('waiting', () => d === active && playing && setLoading(true));
    d.el.addEventListener('playing', () => d === active && setLoading(false));
    d.el.addEventListener('loadedmetadata', () => d === active && onTime?.());
    // the lock-screen / headphone controls pause the element directly
    d.el.addEventListener('pause', () => {
      if (d === active && playing && !d.el.ended && !transitioning && !fading) setPlaying(false);
    });
  }

  function playSeg(k) {
    if (!segs[k]) return;
    finishFade();
    transitioning = false;
    standby.el.pause();
    if (standby.seg === k && !standby.failed) {
      const old = active;
      active = standby;
      standby = old;
    } else if (active.seg !== k || active.failed) {
      load(active, k);
    }
    standby.el.pause();
    cur = k;
    active.el.currentTime = 0;
    active.el.volume = 1;
    if (active.el.readyState < 3) setLoading(true);
    active.el.play().catch(() => {});
    setPlaying(true);
    onTrack?.(segs[k].entry, segs[k].file);
    preloadNext();
    unlock(standby);
  }

  return {
    canCrossfade: fade,
    /** queue: entries from playQueue(); each entry has urls[] and id (recording). */
    setQueue(queue) {
      this.stop();
      segs = queue.flatMap((e, entry) => e.urls.map((url, file) => ({ entry, file, url, rec: e.id })));
      cur = -1;
      for (const d of decks) { d.seg = -1; d.el.removeAttribute('src'); d.el.load(); }
      // start fetching the opening song now, so Play starts right away
      if (segs.length) load(active, 0);
    },
    /** Play queue entry i (from its first file, or file f). */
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
        if (active.el.readyState < 3) setLoading(true);
        active.el.play().catch(() => {});
        setPlaying(true);
      }
    },
    stop() {
      setLoading(false);
      finishFade();
      for (const d of decks) d.el.pause();
      transitioning = false;
      setPlaying(false);
    },
    seek(t) {
      finishFade();
      transitioning = false;
      active.el.currentTime = t;
    },
    time() {
      return { t: active.el.currentTime || 0, d: active.el.duration };
    },
    get playing() { return playing; },
    get loading() { return loading; },
    get current() { return cur >= 0 ? { entry: segs[cur].entry, file: segs[cur].file } : null; },
    // for tests
    _decks: decks,
  };
}
