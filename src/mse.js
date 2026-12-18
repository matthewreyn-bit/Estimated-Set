// Seamless streaming of several MP3 files as one continuous track (Media Source Extensions).
//
// Every MP3 starts and ends with a sliver of padding the encoder adds. Played one after
// another, those slivers (plus the time a new file takes to start) make an audible gap,
// which breaks a segue. Here the files of a run are fed into one MediaSource, back to back,
// with the padding cut away using the encoder's own numbers from the file's LAME header,
// so the music flows exactly as it was recorded.

import { openings, resolved } from './prefetch.js';

const MS = typeof window !== 'undefined' ? window.ManagedMediaSource || window.MediaSource : null;

/**
 * Extra decoder delay to trim on top of the encoder delay in the LAME header. Measured in
 * Chromium with a continuous tone split into two LAME files: 0 joins them with no gap and no
 * phase jump (the browser's decoder already drops its own 529-sample delay), 529 leaves 12 ms
 * of silence. Adjustable for testing.
 */
export const tuning = { decoderDelay: 0 };
const AHEAD = 45; // seconds of audio to keep buffered ahead of the playhead
const BEHIND = 20; // seconds kept behind it (for a quick skip back)
const HEAD_BYTES = 131072; // enough to hold ID3 tags and the first frame

export function mseSupported() {
  try {
    return !!MS && MS.isTypeSupported('audio/mpeg');
  } catch {
    return false;
  }
}

const SR = {
  3: [44100, 48000, 32000], // MPEG 1
  2: [22050, 24000, 16000], // MPEG 2
  0: [11025, 12000, 8000], // MPEG 2.5
};

/**
 * Read the first MP3 frame and its Xing/Info + LAME header.
 * Returns { sampleRate, spf, frames, delay, padding, toc, bytes, audioStart } or null if the bytes
 * don't (yet) hold a complete header. delay/padding are null when there is no LAME tag.
 */
export function parseMp3Head(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let o = 0;
  if (b.length < 10) return null;
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) {
    const size = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
    o = 10 + size + (b[5] & 0x10 ? 10 : 0);
  }
  // find a frame sync
  while (o + 4 <= b.length && !(b[o] === 0xff && (b[o + 1] & 0xe0) === 0xe0 && ((b[o + 1] >> 1) & 3) === 1)) o++;
  if (o + 200 > b.length) return null;
  const ver = (b[o + 1] >> 3) & 3;
  const srIdx = (b[o + 2] >> 2) & 3;
  if (ver === 1 || srIdx === 3) return null;
  const sampleRate = SR[ver][srIdx];
  const mono = b[o + 3] >> 6 === 3;
  const spf = ver === 3 ? 1152 : 576;
  const xo = o + 4 + (ver === 3 ? (mono ? 17 : 32) : mono ? 9 : 17);
  const tag = String.fromCharCode(b[xo], b[xo + 1], b[xo + 2], b[xo + 3]);
  const head = { sampleRate, spf, frames: null, delay: null, padding: null, toc: null, bytes: null, audioStart: o };
  if (tag !== 'Xing' && tag !== 'Info') return head;
  const u32 = (p) => ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;
  const flags = u32(xo + 4);
  let p = xo + 8;
  if (flags & 1) { head.frames = u32(p); p += 4; }
  if (flags & 2) { head.bytes = u32(p); p += 4; }
  if (flags & 4) { head.toc = Array.from(b.subarray(p, p + 100)); p += 100; }
  if (flags & 8) p += 4;
  if (p + 24 <= b.length && b[p] >= 0x20 && b[p] < 0x7f) {
    head.delay = (b[p + 21] << 4) | (b[p + 22] >> 4);
    head.padding = ((b[p + 22] & 0x0f) << 8) | b[p + 23];
  }
  return head;
}

/** Seconds to skip at the start, and the real length, of a file with this header. */
export function trimFor(head) {
  if (!head || head.frames == null || head.delay == null) return null;
  const pre = head.delay + tuning.decoderDelay;
  const samples = head.frames * head.spf - head.delay - head.padding;
  return { pre: pre / head.sampleRate, len: samples / head.sampleRate };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const heads = new Map(); // url -> header, so a seek can reuse it

/**
 * Stream `urls` (in order) into `el` as one track, starting at file `start`, `at` seconds in.
 * bounds[i] = { start, len } on the element's timeline, filled in as files arrive.
 * Calls onFail(err) if the files can't be fetched (for example, no CORS), so the caller can
 * fall back to plain playback.
 */
export class MseStream {
  constructor(el, urls, { start = 0, at = 0, onFail, onBounds, onLog } = {}) {
    this.log = onLog || (() => {});
    this.el = el;
    this.urls = urls;
    this.bounds = urls.map(() => null);
    this.onFail = onFail;
    this.onBounds = onBounds;
    this.closed = false;
    this.done = false;
    this.ms = new MS();
    if ('disableRemotePlayback' in el) el.disableRemotePlayback = true; // required by ManagedMediaSource on iOS
    this.url = URL.createObjectURL(this.ms);
    el.src = this.url;
    this.ms.addEventListener('sourceopen', () => {
      this.log(`stream open (${MS === window.ManagedMediaSource ? 'managed' : 'standard'}, system wants data: ${this.ms.streaming !== false})`);
      this.run(start, at).catch((e) => this.fail(e));
    }, { once: true });
    this.ms.addEventListener('startstreaming', () => this.log('system asks for data'));
    this.ms.addEventListener('endstreaming', () => this.log('system has enough data'));
  }

  fail(e) {
    if (this.closed) return;
    this.log(`stream error: ${e?.name || ''} ${e?.message || e}`);
    this.closed = true;
    this.onFail?.(e);
  }

  close() {
    this.closed = true;
    this.reader?.cancel().catch(() => {});
    URL.revokeObjectURL(this.url);
  }

  async append(chunk) {
    const sb = this.sb;
    for (;;) {
      if (this.closed) return;
      try {
        sb.appendBuffer(chunk);
        await new Promise((r) => sb.addEventListener('updateend', r, { once: true }));
        return;
      } catch (e) {
        if (e.name !== 'QuotaExceededError') throw e;
        await this.trimBehind(true);
        await sleep(500);
      }
    }
  }

  async trimBehind(force = false) {
    const sb = this.sb;
    const t = this.el.currentTime;
    if (!sb.buffered.length || sb.updating) return;
    const from = sb.buffered.start(0);
    const keep = force ? 3 : BEHIND;
    if (t - from > keep + 5) {
      sb.remove(from, t - keep);
      await new Promise((r) => sb.addEventListener('updateend', r, { once: true }));
    }
  }

  /** Wait until there's room to buffer more (and, on iOS, until the system wants data). */
  async room() {
    for (;;) {
      if (this.closed) return;
      const sb = this.sb;
      const end = sb.buffered.length ? sb.buffered.end(sb.buffered.length - 1) : 0;
      const streaming = this.ms.streaming !== false;
      if (streaming && end - this.el.currentTime < AHEAD) return;
      await this.trimBehind();
      await sleep(400);
    }
  }

  /** Fetch from the address the Archive redirected to last time, else the original. */
  async get(url, headers = {}) {
    const alt = resolved.get(url);
    if (alt) {
      try {
        const r = await fetch(alt, { headers });
        if (r.ok) return r;
      } catch {}
      resolved.delete(url);
    }
    const r = await fetch(url, { headers });
    if (r.ok && r.url && r.url !== url) resolved.set(url, r.url);
    return r;
  }

  async head(url) {
    if (heads.has(url)) return heads.get(url);
    const op = openings.get(url);
    if (op) {
      const h = parseMp3Head(op.bytes);
      if (h) { heads.set(url, h); return h; }
    }
    const r = await this.get(url, { Range: `bytes=0-${HEAD_BYTES - 1}` });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const h = parseMp3Head(new Uint8Array(await r.arrayBuffer()));
    heads.set(url, h);
    return h;
  }

  async run(start, at) {
    this.sb = this.ms.addSourceBuffer('audio/mpeg');
    if (this.sb.mode !== 'sequence') this.sb.mode = 'sequence';
    let t = 0; // timeline position where the next file begins
    for (let i = start; i < this.urls.length && !this.closed; i++) {
      const url = this.urls[i];
      const seekIn = i === start && at > 0;
      let h = heads.get(url) || null;
      if (seekIn && !h) h = await this.head(url);
      const trim = trimFor(h);
      let headers = {};
      let offset = 0;
      if (seekIn && trim && h.bytes) {
        const pct = Math.min(99, Math.max(0, (at / trim.len) * 100));
        const frac = h.toc ? h.toc[Math.floor(pct)] / 256 : pct / 100;
        offset = h.audioStart + Math.floor(frac * h.bytes);
        headers = { Range: `bytes=${offset}-` };
      }
      const op = seekIn ? null : openings.get(url); // the opening, fetched ahead of time

      let first = null; // bytes held back until the header can be read
      let placed = false;
      const place = (bytes) => {
        if (!h && !seekIn) {
          h = parseMp3Head(bytes);
          if (h) heads.set(url, h);
        }
        const tr = trimFor(h);
        this.sb.abort(); // reset the parser between files (also resets the append window)
        if (seekIn && offset > 0) {
          this.sb.timestampOffset = t;
          this.sb.appendWindowStart = t;
          this.bounds[i] = { start: t - at, len: tr ? tr.len : null };
        } else if (tr) {
          this.sb.timestampOffset = t - tr.pre;
          this.sb.appendWindowStart = t;
          this.sb.appendWindowEnd = t + tr.len;
          this.bounds[i] = { start: t, len: tr.len };
        } else {
          this.sb.timestampOffset = t;
          this.bounds[i] = { start: t, len: null };
        }
        if (tr) this.sb.appendWindowEnd = this.bounds[i].start + tr.len;
        this.onBounds?.();
        placed = true;
      };

      let res = null;
      let skip = 0;
      if (op) {
        // start from memory right away, then stream the rest
        place(op.bytes);
        await this.room();
        await this.append(op.bytes);
        this.log(`file ${i + 1}: opening from memory (${Math.round(op.bytes.length / 1024)} KB)`);
        if (this.closed) return;
        if (!op.complete) {
          res = await this.get(url, { Range: `bytes=${op.bytes.length}-` });
          if (res.status === 200) skip = op.bytes.length; // range ignored: drop what we have
        }
      } else {
        res = await this.get(url, headers);
      }
      if (res && !res.ok) throw new Error(`HTTP ${res.status}`);
      if (res) this.log(`file ${i + 1}: download ${res.status}`);
      this.reader = res ? res.body.getReader() : null;

      while (this.reader) {
        const { value, done } = await this.reader.read();
        if (this.closed) return;
        if (done) break;
        let chunk = value;
        if (skip) {
          const drop = Math.min(skip, chunk.length);
          skip -= drop;
          chunk = chunk.subarray(drop);
          if (!chunk.length) continue;
        }
        if (!placed) {
          first = first ? concat(first, chunk) : chunk;
          const ready = seekIn || parseMp3Head(first) || first.length > HEAD_BYTES;
          if (!ready) continue;
          place(first);
          chunk = first;
          first = null;
        }
        await this.room();
        await this.append(chunk);
      }
      if (!placed && first) {
        place(first);
        await this.append(first);
      }
      // the file's end on the timeline
      const b = this.bounds[i];
      if (b.len == null) {
        const sb = this.sb;
        b.len = (sb.buffered.length ? sb.buffered.end(sb.buffered.length - 1) : b.start) - b.start;
      }
      t = b.start + b.len;
      if (seekIn && offset > 0 && b.start + b.len < t) t = b.start + b.len;
      this.onBounds?.();
    }
    if (this.closed) return;
    this.sb.abort();
    this.done = true;
    if (this.ms.readyState === 'open') this.ms.endOfStream();
  }
}

function concat(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}
