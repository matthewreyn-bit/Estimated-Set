// Seamless song changes on iPhone ("bridging").
//
// iPhone can't start a second, preloaded audio element (it reports 'ended' at 0.0 s), and the one
// element can't be held in step with anything else (owner's logs, Dec 19). So with Enhanced playback
// songs play from memory through Web Audio: the next song's opening (~30 s) is fetched and decoded
// ahead of time, and while it plays the rest of the file is fetched and decoded in pieces. Each piece
// starts a little before the last one ends; `locate` finds where its sound matches, and the two are
// joined on the same sample, so the joins can't be heard.
//
// This file holds the parts that don't need a browser (so they can be tested in Node).

/** Average blocks of `d` samples (a cheap low-pass + downsample). */
export function decimate(x, d) {
  const n = Math.floor(x.length / d);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < d; j++) s += x[i * d + j];
    out[i] = s / d;
  }
  return out;
}

/** Normalised correlation of `snap` with `ref` placed at `pos` (snap[0] lines up with ref[pos]). */
function score(snap, ref, pos) {
  let xy = 0, xx = 0, yy = 0;
  for (let i = 0; i < snap.length; i++) {
    const a = snap[i], b = ref[pos + i];
    xy += a * b; xx += a * a; yy += b * b;
  }
  return xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : 0;
}

/**
 * Where in `ref` does `snap` come from? Searches start positions within `radius` samples of
 * `around` (the expected start). Coarse search on downsampled audio, then refined sample by sample.
 * Returns { pos, score } (score 1 = identical), or null if there's nothing to search.
 */
export function locate(snap, ref, around, radius, d = 8) {
  const lo = Math.max(0, Math.floor(around - radius));
  const hi = Math.min(ref.length - snap.length, Math.ceil(around + radius));
  if (hi < lo || snap.length < d * 16) return null;
  const s = decimate(snap, d);
  const r = decimate(ref, d);
  let best = -2, bestPos = lo;
  for (let p = Math.floor(lo / d); p <= Math.floor(hi / d) && p + s.length <= r.length; p++) {
    const v = score(s, r, p);
    if (v > best) { best = v; bestPos = p * d; }
  }
  // refine at full rate around the coarse answer
  let fine = -2, finePos = bestPos;
  for (let p = Math.max(lo, bestPos - 2 * d); p <= Math.min(hi, bestPos + 2 * d); p++) {
    const v = score(snap, ref, p);
    if (v > fine) { fine = v; finePos = p; }
  }
  return { pos: finePos, score: fine };
}


/** Bytes of a song's opening to fetch so that `secs` seconds are covered (up to 320 kbit/s). */
export const bytesFor = (secs) => Math.min(4 * 1024 * 1024, Math.ceil(secs * 40000));
