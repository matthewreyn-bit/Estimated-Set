// Background loading, so songs start fast and sound even.
//
// 1. Openings: the first ~15 s of every song in the queue is fetched ahead of time and kept in
//    memory. Skipping to a song then starts from memory while the rest streams in (mse.js).
//    The address the Archive redirects to is remembered too, which saves a round trip.
// 2. Levels: tapes were recorded and transferred at very different volumes. A 10 s sample
//    from the middle of each tape's first song is decoded and measured, and the player turns
//    that tape up or down toward a common level (within limits, and never into clipping).

import { parseMp3Head } from './mse.js';

export const HEAD = 384 * 1024; // bytes of each song's opening to keep (~15 s)
const SAMPLE = 256 * 1024; // bytes sampled from the middle of a tape to measure its level (~10 s)
const TARGET_DB = -16; // level the loud parts of every tape are brought toward
const STRENGTH = 0.75; // how much of the difference to correct (full correction flattens ballads)
const MAX_CUT_DB = -6;
const MAX_BOOST_DB = 6;

/** url -> { bytes: Uint8Array, url: final address, complete: bool } */
export const openings = new Map();
/** url -> final address after the Archive's redirect */
export const resolved = new Map();
/** url -> linear gain for the tape that url starts */
export const levels = new Map();

/**
 * Loudness of decoded audio: the 90th-percentile RMS of 400 ms windows (the loud parts,
 * ignoring pauses and crowd lulls), in dBFS, and the peak sample.
 */
export function measureLevel(channels, sampleRate) {
  const n = channels[0].length;
  const win = Math.max(1, Math.floor(sampleRate * 0.4));
  const rms = [];
  let peak = 0;
  for (let s = 0; s + win <= n; s += win) {
    let sum = 0;
    for (let i = s; i < s + win; i++) {
      let v = 0;
      for (const c of channels) v += c[i];
      v /= channels.length;
      sum += v * v;
      for (const c of channels) peak = Math.max(peak, Math.abs(c[i]));
    }
    rms.push(Math.sqrt(sum / win));
  }
  if (!rms.length) return null;
  rms.sort((a, b) => a - b);
  const loud = rms[Math.min(rms.length - 1, Math.floor(rms.length * 0.9))];
  if (loud < 1e-5) return null; // silence: nothing to go on
  return { loudDb: 20 * Math.log10(loud), peak };
}

/**
 * Tape levels from the data (owner, Dec 23: "level volume levels for consistency without overcooking"): the loud parts of
 * each whole tape, measured from its sound fingerprints (scripts/tape_levels.py, public/data/levels.json), not from a 10 s
 * sample of whichever song a stretch starts on (a ballad sample turned the whole stretch up). Each tape is brought 75% of
 * the way toward the middle of all tapes, at most 6 dB either way, and a boost never lifts its loud parts above
 * TAPE_CEIL (peaks stay clear of clipping). A tape in the data needs no sample from the Archive.
 */
let tapeDb = {};
let tapeMid = null;
const TAPE_CEIL = -14;
export function setTapeLevels(obj) {
  tapeDb = obj || {};
  const v = Object.values(tapeDb).sort((a, b) => a - b);
  tapeMid = v.length ? v[Math.floor(v.length / 2)] : null;
}
export const hasTapeLevel = (id) => tapeMid != null && tapeDb[id] != null;
export function gainForTape(id) {
  const l = tapeDb[id];
  let db = STRENGTH * (tapeMid - l);
  db = Math.max(MAX_CUT_DB, Math.min(MAX_BOOST_DB, db));
  if (db > 0) db = Math.min(db, Math.max(0, TAPE_CEIL - l));
  return 10 ** (db / 20);
}

/** Linear gain that brings a tape with this measurement toward the common level. */
export function gainFor(m) {
  if (!m) return 1;
  let db = STRENGTH * (TARGET_DB - m.loudDb);
  db = Math.max(MAX_CUT_DB, Math.min(MAX_BOOST_DB, db));
  if (db > 0 && m.peak > 0) db = Math.min(db, Math.max(0, 20 * Math.log10(0.97 / m.peak)));
  return 10 ** (db / 20);
}

let decoder = null;
async function decode(bytes) {
  const Ctx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!Ctx) return null;
  decoder ||= new Ctx(1, 1, 44100);
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const audio = await new Promise((res, rej) => {
    const p = decoder.decodeAudioData(buf, res, rej);
    if (p?.then) p.then(res, rej);
  });
  const ch = [];
  for (let c = 0; c < Math.min(2, audio.numberOfChannels); c++) ch.push(audio.getChannelData(c));
  return measureLevel(ch, audio.sampleRate);
}

async function readAll(res, limit) {
  const reader = res.body.getReader();
  const parts = [];
  let len = 0;
  while (len < limit) {
    const { value, done } = await reader.read();
    if (done) break;
    parts.push(value);
    len += value.length;
  }
  reader.cancel().catch(() => {});
  const out = new Uint8Array(Math.min(len, limit));
  let o = 0;
  for (const p of parts) {
    const take = Math.min(p.length, out.length - o);
    out.set(p.subarray(0, take), o);
    o += take;
    if (o >= out.length) break;
  }
  return out;
}

/** Fetch the opening of `url` into `openings`. */
async function fetchOpening(url) {
  const res = await fetch(url, { headers: { Range: `bytes=0-${HEAD - 1}` } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (res.url && res.url !== url) resolved.set(url, res.url);
  const bytes = await readAll(res, HEAD);
  const h = parseMp3Head(bytes);
  const total = h?.bytes ? h.audioStart + h.bytes : null;
  openings.set(url, { bytes, url: res.url || url, complete: bytes.length < HEAD || (total != null && bytes.length >= total) });
  return h;
}

/** The file's length in seconds from its MP3 header, when the header says (Xing/Info frame count). */
export const headLen = (h) => (h?.frames ? (h.frames * h.spf) / h.sampleRate : null);

/**
 * Where to start fetching a file to play it from `at` s (2 s before, so the decoder settles), from its MP3 header:
 * { offset: byte, base: the time there (an estimate, to about a frame for steady bit rates, within ~0.5 s otherwise) },
 * or null when the header can't say or `at` is near the start (the opening already holds it).
 */
export function midStart(h, at) {
  const len = headLen(h);
  if (!h?.bytes || !len || at < 8 || at > len - 4) return null;
  const t = at - 2;
  const pct = Math.min(99.999, (t / len) * 100);
  const i = Math.floor(pct);
  const frac = h.toc ? (h.toc[i] + ((i < 99 ? h.toc[i + 1] : 256) - h.toc[i]) * (pct - i)) / 256 : pct / 100;
  return { offset: h.audioStart + Math.floor(frac * h.bytes), base: t, len };
}

/**
 * The part of `url` a song starts in when it starts well into its file (after the tape's tuning, Dec 21): HEAD bytes
 * from 2 s before `at`, kept in `openings` under `key` with { start, base, len, at }. Needs the file's opening (its
 * header) first.
 */
async function fetchAt(url, key, at) {
  const h = parseMp3Head(openings.get(url)?.bytes || new Uint8Array(0));
  const plan = midStart(h, at);
  if (!plan) throw new Error('no header');
  const res = await fetch(resolved.get(url) || url, { headers: { Range: `bytes=${plan.offset}-${plan.offset + HEAD - 1}` } });
  if (res.status !== 206) throw new Error(`HTTP ${res.status}`);
  const bytes = await readAll(res, HEAD);
  openings.set(key, { bytes, url: res.url || url, complete: bytes.length < HEAD, start: plan.offset, base: plan.base, len: plan.len, at });
}

export const TAIL = 640 * 1024; // bytes kept from the end of a tape's tuning track (~25 s or more)

/**
 * The end of `url` (a tape's tuning track, played into the first song), kept in `openings` under `key`, with where those
 * bytes start in the file (`start`: 0 = from its start).
 */
/** Bits per second of the first MP3 frame (for a file with no Xing header), or 0. */
function frameKbps(b, o) {
  const ver = (b[o + 1] >> 3) & 3, layer = (b[o + 1] >> 1) & 3, idx = b[o + 2] >> 4;
  if (layer !== 1 || idx === 0 || idx === 15) return 0;
  const v1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  const v2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  return (ver === 3 ? v1 : v2)[idx] * 1000;
}

/**
 * The last ~TAIL bytes of a file, running to its end. Asked as "from byte N on", never "the last N bytes": a suffix range
 * isn't a plain request across sites, so the phone asks permission first (a preflight), which fails through the
 * Archive's redirect to its storage servers (owner's log, Dec 31: every borrowed lead-in "Load failed" or got "no answer",
 * so those songs loaded plainly at the change, an abrupt cut, then a jump into the song). N comes from the file's own
 * header (its Xing byte count, or its bit rate x `secs`). Returns { bytes, start, url }; start is 0 when the bytes begin
 * the file, else 1 (the place is set from the file's length when decoded).
 */
export async function fetchTailBytes(url, secs = 0, signal) {
  const res = await fetch(url, { signal, headers: { Range: 'bytes=0-65535' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const where = res.url || url;
  if (res.status !== 206) { // the whole file came back: keep its end
    const all = await readAll(res, 64 * 1024 * 1024);
    const st = Math.max(0, all.length - TAIL);
    return { bytes: all.slice(st), start: st, url: where };
  }
  const headBytes = await readAll(res, 65536);
  const h = parseMp3Head(headBytes);
  let total = h?.bytes ? h.audioStart + h.bytes : 0;
  if (!total && h && secs > 0) total = h.audioStart + Math.round((frameKbps(headBytes, h.audioStart) / 8) * secs);
  if (!total) throw new Error('length unknown');
  if (total <= headBytes.length) return { bytes: headBytes, start: 0, url: where };
  const from = Math.max(0, total - TAIL);
  let r2 = await fetch(where, { signal, headers: { Range: `bytes=${from}-` } });
  if (r2.status === 416) r2 = await fetch(where, { signal, headers: { Range: `bytes=${Math.max(0, from - TAIL)}-` } });
  if (r2.status !== 206) throw new Error(`HTTP ${r2.status}`);
  const bytes = await readAll(r2, TAIL * 3);
  return { bytes, start: from > 0 ? 1 : 0, url: where };
}

async function fetchTail(url, key, secs) {
  const t = await fetchTailBytes(url, secs);
  if (t.url && t.url !== url) resolved.set(url, t.url);
  openings.set(key, { bytes: t.bytes, url: t.url, complete: true, tail: true, start: t.start });
}

/** Just the header of `url` (enough to find the middle of the file), when openings aren't kept. */
async function fetchHead(url) {
  const res = await fetch(resolved.get(url) || url, { headers: { Range: 'bytes=0-65535' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (res.url && res.url !== url) resolved.set(url, res.url);
  return parseMp3Head(await readAll(res, 65536));
}

async function fetchLevel(url, h) {
  if (!h?.bytes) return;
  const from = h.audioStart + Math.floor(h.bytes * 0.45);
  const to = Math.min(h.audioStart + h.bytes - 1, from + SAMPLE - 1);
  if (to - from < 32 * 1024) return;
  const res = await fetch(resolved.get(url) || url, { headers: { Range: `bytes=${from}-${to}` } });
  if (res.status !== 206) return; // the server ignored the range: don't pull a whole song for this
  const m = await decode(await readAll(res, SAMPLE));
  levels.set(url, gainFor(m));
}

/**
 * Works through a list of jobs one at a time, in priority order. `want` returns the current
 * list: [{ url, level: bool }], most urgent first. `busy()` pauses it (while the playing song
 * is still buffering). `onLevel(url)` is called when a tape's level is known.
 */
export function createPrefetcher({ want, busy, onLevel }) {
  let running = 0;
  let stopped = false;
  const WORKERS = 2;
  const inflight = new Set();
  const failed = new Set();
  const measured = new Set();

  async function loop() {
    running++;
    try {
      while (!stopped) {
        if (busy()) {
          await new Promise((r) => setTimeout(r, 500));
          continue;
        }
        const job = want().find((j) => !failed.has(j.url) && !inflight.has(j.url) &&
          ((j.opening !== false && !openings.has(j.url)) || (j.level && !measured.has(j.url))));
        if (!job) break;
        inflight.add(job.url);
        try {
          let h = null;
          if (job.tail) await fetchTail(job.src, job.url, job.secs);
          else if (job.at != null) await fetchAt(job.src, job.url, job.at);
          else if (openings.has(job.url)) h = parseMp3Head(openings.get(job.url).bytes);
          else if (job.opening !== false) h = await fetchOpening(job.url);
          else h = await fetchHead(job.url);
          if (job.level && !measured.has(job.url)) {
            measured.add(job.url);
            await fetchLevel(job.url, h).catch(() => {});
            if (levels.has(job.url)) onLevel?.(job.url);
          }
        } catch {
          failed.add(job.url);
        } finally {
          inflight.delete(job.url);
        }
      }
    } finally {
      running--;
    }
  }

  return {
    kick() {
      stopped = false;
      for (let n = running; n < WORKERS; n++) loop();
    },
    stop() { stopped = true; },
  };
}

/**
 * Fetch the openings of songs about to be offered (the Same song card, picked nights), one after another, so a tap on
 * Play starts from memory instead of waiting for the Archive (owner, Dec 21: a gap before the versions).
 */
const warming = new Set();
export async function warmOpenings(urls) {
  for (const u of urls) {
    // { url, at }: a song that will start well into its file (after the tape's tuning): that part too, kept as the
    // player looks for it (`<url>#at`)
    const url = typeof u === 'string' ? u : u.url;
    const at = typeof u === 'string' ? null : u.at;
    if (warming.has(url)) continue;
    warming.add(url);
    try {
      if (!openings.has(url)) await fetchOpening(url);
      if (at >= 8 && openings.get(`${url}#at`)?.at !== at) await fetchAt(url, `${url}#at`, at);
    } catch {} finally { warming.delete(url); }
  }
}
