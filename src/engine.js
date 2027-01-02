// Estimated Setlist song-picking engine.
// Implements the rules in section 3 of the build brief, in order:
//  1. load the template setlist (songs, set breaks, encore, segue marks)
//  2. split it into blocks: one song, or a run of songs joined by segues
//  3. for each block, find another show in the era that played the same songs back to back;
//     pick one at random and take the whole run from that night
//  4. if no show played the whole run, take the longest part some show did play, then the rest
//     (owner's choice, "Keep segues together", on by default: when no other night played the
//     whole run, take it whole from the template night instead, so the segue still flows)
//  5. single songs: a random show in the era that played it, avoiding the previous song's night
//     when possible, never the template if another version exists
//  6. Drums comes from the same night as the song before it
//  7. reprises use the same night as the first half, if that night also had the reprise
//  8. if no other night has the song, use the template's own version and label it

/** Small seeded RNG so a rebuild can be reproduced. */
export function makeRng(seed = Date.now()) {
  let a = seed >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.pick = (arr) => arr[Math.floor(rng() * arr.length)];
  /** A pick where each item's chance follows weight(item) (all zero or none given: an even pick). */
  rng.weighted = (arr, weight) => {
    const ws = arr.map((x) => Math.max(0, weight(x) || 0));
    const sum = ws.reduce((a, b) => a + b, 0);
    if (!(sum > 0)) return rng.pick(arr);
    let u = rng() * sum;
    for (let k = 0; k < arr.length; k++) if ((u -= ws[k]) < 0) return arr[k];
    return arr[arr.length - 1];
  };
  return rng;
}

/** Add derived fields to every show of an era: flat song list and audio lookup. */
export function prepareEra(era) {
  for (const show of era.shows) {
    if (show.flat) continue;
    show.flat = [];
    show.sets.forEach((set, si) =>
      set.songs.forEach((sg, i) =>
        show.flat.push({ name: sg.name, segue: sg.segue, set: si, setLabel: set.label, idxInSet: i })
      )
    );
    show.trackAt = new Array(show.flat.length).fill(null);
    (show.rec?.tracks || []).forEach((t, ti) => t.pos.forEach((p) => (show.trackAt[p] = ti)));
  }
  era.byDate = Object.fromEntries(era.shows.map((s) => [s.date, s]));
  return era;
}

/** Can positions p..p+len-1 of `show` be played on their own, with no audio from outside? */
export function cleanAudio(show, p, len) {
  const last = p + len - 1;
  for (let i = p; i <= last; i++) if (show.trackAt[i] == null) return false;
  const first = show.rec.tracks[show.trackAt[p]];
  const end = show.rec.tracks[show.trackAt[last]];
  // a run plays as one stretch of one tape: on a two-tape night it never spans both
  for (let i = p + 1; i <= last; i++) if (tapeOf(show, show.trackAt[i]) !== tapeOf(show, show.trackAt[p])) return false;
  return first.pos[0] === p && end.pos[end.pos.length - 1] === last;
}

/**
 * Two-tape nights (owner, Dec 23): where a night's full recording is an audience tape and a soundboard holds part of it
 * (usually one set), the soundboard's tracks sit in the same `rec.tracks` with their own `id` and `grade`; whole segue
 * runs only (build_data.py `second_tape`). The tape a track is on, and the sound grade of song p.
 */
export function tapeOf(show, ti) {
  return show.rec.tracks[ti]?.id || show.rec.id;
}

/** Is position p a repeat of a song played earlier that night (the second half of a sandwich)? */
export function isRepeat(show, p) {
  const name = show.flat[p].name;
  for (let j = p - 1; j >= 0; j--) if (show.flat[j].name === name) return true;
  return false;
}

/** Did `show` play `names` back to back (same set) starting at p, with clean audio? */
function playsRunAt(show, p, names) {
  const f = show.flat;
  if (p + names.length > f.length) return false;
  for (let k = 0; k < names.length; k++) {
    if (f[p + k].name !== names[k] || f[p + k].set !== f[p].set) return false;
  }
  return cleanAudio(show, p, names.length);
}

/** Sound quality tier of a night's recording: 0 soundboard or matrix, 1 good audience tape, 2 rough. */
export function soundGrade(show, p) {
  const r = show.rec;
  if (!r) return 3;
  const g = p != null && r.tracks[show.trackAt?.[p]]?.grade;
  if (g) return { sbd: 0, aud: 1, rough: 2 }[g] ?? 1;
  if (r.grade) return { sbd: 0, aud: 1, rough: 2 }[r.grade] ?? 1;
  return r.sbd || r.kind === 'mtx' ? 0 : 1;
}

/**
 * Owner, Dec 28: when a song has to come from an audience tape (no soundboard or matrix night has it), the best audience
 * tape every time, not one at random: a Charlie Miller transfer first, then the night listeners rate highest (rated.json).
 * `cands` all share one sound grade; returns those that tie for the best (the same list when they're soundboards).
 */
export function bestAudience(cands, showOf, posOf, rated) {
  if (cands.length < 2 || soundGrade(showOf(cands[0]), posOf(cands[0])) === 0) return cands;
  const rank = (c) => {
    const sh = showOf(c);
    const t = sh.rec?.tracks?.[sh.trackAt?.[posOf(c)]];
    return (t?.id ? 0 : sh.rec?.miller ? 10 : 0) + (rated?.[sh.date.slice(0, 10)]?.[0] || 0);
  };
  const top = Math.max(...cands.map(rank));
  return cands.filter((c) => rank(c) === top);
}

/**
 * Owner's addition (Dec 28, after tester marks "Not enough crowd/tuning"): does song p's track have the tape's own crowd and
 * tuning to play before it? Either the track itself starts 8 s or more before the first note (trims `in`), or it starts on
 * the music (`lead` measured) and the crowd can be borrowed from the end of the track before it on the same tape (one file,
 * its end measured as crowd, at least 4 s) or, for a tape's first track, from the tape's own tuning track (main.js
 * `withLeadIn` plays those). Used only to choose among nights of the same sound grade: never trades sound for crowd.
 */
export function hasCrowd(show, p, trims) {
  if (!trims || !show.rec) return false;
  const r = show.rec;
  const ti = show.trackAt?.[p];
  const t = r.tracks[ti];
  if (!t) return false;
  const tape = tapeOf(show, ti);
  const v = trims[`${tape}/${t.f[0]}`];
  if (!v) return false;
  if ((v.in ?? 0) >= 8) return true;
  if (v.lead == null) return false;
  if (ti > 0) {
    const pt = r.tracks[ti - 1];
    if (!pt || tapeOf(show, ti - 1) !== tape || pt.f.length !== 1) return false;
    const end = trims[`${tape}/${pt.f[0]}`];
    return end?.gap > 0 && !(end.cut > end.gap) && !end.noBorrow && end.gap - 8 >= 4; // main.js withLeadIn borrows only from 8 s past that song's last note
  }
  return tape === r.id && !!(r.intro || []).length;
}
/**
 * Owner's weighting (Dec 28). Best sound is never weighed: it filters first, so everything here only reorders chances among
 * tapes of the same sound grade. A night's chance is multiplied by:
 * - crowd before the song: x3 (`CROWD_W`, hasCrowd), so changes sound like a live tape;
 * - discovery, in tiers (owner: fans know the famous nights by heart, but the other great shows should be in the mix):
 *   the year's 3 most played nights on the Archive (loved.json; Barton Hall, Veneta, RFK...) x0.7 (`OVERPLAYED_W`); the rest
 *   of the most played quarter x1.2 (`GREAT_W`); hidden gems, nights outside it rated in the year's top quarter by listeners
 *   (rated.json, 5+ reviews) x1.2 (`GEM_W`), so they stay in rotation and lesser-known nights still come up;
 * - rest: a night heard in your last few shows on this phone x0.3 (`REST_W`, `era.recent`, a Set kept by main.js);
 * - tours: each tour of the year a fairer share, sqrt(average tour size / its tour's size), at most x1.3 (`era.tourW`, main.js), so the
 *   busiest tour (spring '77: 33 of 60 nights) doesn't win by numbers alone.
 */
export const CROWD_W = 3;
export const OVERPLAYED_W = 0.7;
export const GREAT_W = 1.2;
export const GEM_W = 1.2;
// a Betty Cantor-Jackson board or a Charlie Miller transfer, as equals (owner, Dec 29: "these sound amazing"), a bit above
// other soundboards; only ever among nights of the same sound grade (Best sound filters first)
export const TOP_TAPE_W = 1.3;
export const REST_W = 0.3;
const tierCache = new WeakMap();
/** 'overplayed' | 'great' | 'gem' | null for a night, by its year's Archive plays (loved) and listener ratings (rated). */
export function nightTier(date, loved, rated) {
  if (!loved || !date) return null;
  let byRated = tierCache.get(loved);
  if (!byRated) tierCache.set(loved, (byRated = new WeakMap()));
  const key = rated || loved;
  let tiers = byRated.get(key);
  if (!tiers) {
    tiers = new Map();
    const byYear = {};
    for (const [d, n] of Object.entries(loved)) (byYear[d.slice(0, 4)] ||= []).push([d, n]);
    for (const [y, list] of Object.entries(byYear)) {
      list.sort((a, b) => b[1] - a[1]);
      const quarter = Math.max(1, Math.round(list.length / 4));
      list.forEach(([d], k) => { if (k < 3) tiers.set(d, 'overplayed'); else if (k < quarter) tiers.set(d, 'great'); });
      if (rated) {
        const stars = list.map(([d]) => rated[d]).filter((v) => v && v[1] >= 5).map((v) => v[0]).sort((a, b) => a - b);
        const bar = stars.length >= 4 ? stars[Math.floor(stars.length * 0.75)] : Infinity;
        for (const [d] of list) if (!tiers.has(d) && rated[d]?.[1] >= 5 && rated[d][0] >= bar) tiers.set(d, 'gem');
      }
      void y;
    }
    byRated.set(key, tiers);
  }
  return tiers.get(date.slice(0, 10)) || null;
}
const TIER_W = { overplayed: OVERPLAYED_W, great: GREAT_W, gem: GEM_W };
export function pickWeight(show, p, trims, era = {}) {
  let w = trims ? (hasCrowd(show, p, trims) ? CROWD_W : 1) : 1;
  w *= TIER_W[nightTier(show.date, era.loved, era.rated)] ?? 1;
  if (era.recent?.has(show.date)) w *= REST_W;
  w *= era.tourW?.get(show.date) ?? 1;
  const tape = show.rec?.tracks?.find((t) => t.pos.includes(p));
  if (show.rec && !tape?.id && (show.rec.betty || show.rec.miller) && show.rec.kind !== 'aud') w *= TOP_TAPE_W;
  return w;
}

/**
 * All {show, p} where another show of the era played `names` back to back.
 * With bestSound (the owner's "best sound" choice), only nights in the best sound tier that
 * has the run are kept: an audience tape is used only when no soundboard night played it.
 */
function runCandidates(era, template, names, bestSound = false) {
  let out = [];
  for (const show of era.shows) {
    if (show === template || !show.rec) continue;
    for (let p = 0; p < show.flat.length; p++) if (playsRunAt(show, p, names)) out.push({ show, p });
  }
  if (bestSound && out.length) {
    const best = Math.min(...out.map((c) => soundGrade(c.show, c.p)));
    out = out.filter((c) => soundGrade(c.show, c.p) === best);
    out = bestAudience(out, (c) => c.show, (c) => c.p, era.rated);
  }
  // Prefer nights where the run was also played as a continuous segue, if there are any.
  const segued = out.filter(({ show, p }) =>
    names.every((_, k) => k === names.length - 1 || show.flat[p + k].segue)
  );
  return cleanEdges(segued.length ? segued : out, names.length);
}

/**
 * Owner's report (Dec 21: Shakedown Street from 8/31/78, where it ran straight into Good Lovin', was cut off mid-music
 * on a show where it stands alone): a song or run that stands alone on the template comes, when another night has one,
 * from a night where it also stood alone, so its track has a real ending and a real start. Both edges clean first, then
 * a clean ending, then any. A deliberate addition to rules 3 and 5 (a preference, never a reason to drop a song).
 */
function cleanEdges(cands, len) {
  const f = (c, q) => c.show.flat[q];
  const endOk = (c) => { const a = f(c, c.p + len - 1), b = f(c, c.p + len); return !a.segue || !b || b.set !== a.set; };
  const startOk = (c) => { const a = f(c, c.p - 1), b = f(c, c.p); return !a || !a.segue || a.set !== b.set; };
  const both = cands.filter((c) => endOk(c) && startOk(c));
  if (both.length) return both;
  const end = cands.filter(endOk);
  return end.length ? end : cands;
}

export function blocksOf(show) {
  const blocks = [];
  let cur = [];
  show.flat.forEach((sg, i) => {
    cur.push(i);
    const last = i === show.flat.length - 1 || show.flat[i + 1].set !== sg.set;
    if (!sg.segue || last) {
      blocks.push(cur);
      cur = [];
    }
  });
  return blocks;
}

/**
 * Rebuild `template` (a show of `era`) from other nights.
 * Returns { era, template, seed, items } where items[i] corresponds to template.flat[i]:
 *   { name, setLabel, segue, kind, date, srcPos, runId, runIndex, runLen }
 * kind: 'run' (segue block from one night), 'single', 'drums', 'reprise', 'own', or 'none' (no audio).
 */
export function buildGhostShow(era, template, seed = Date.now(), { bestSound = true, keepSegues = true } = {}) {
  prepareEra(era);
  const rng = makeRng(seed);
  const T = template.flat;
  const items = T.map((sg) => ({ name: sg.name, setLabel: sg.setLabel, segue: sg.segue, kind: null }));
  let runCounter = 0;

  // rule 7: where does each repeated song first appear?
  const firstHalf = T.map((sg, i) => {
    for (let j = i - 1; j >= 0; j--) if (T[j].name === sg.name) return j;
    return -1;
  });

  /** If position i is a reprise whose first half is assigned, the night + position it must use. */
  function reprisePin(i) {
    const f = firstHalf[i];
    if (f < 0) return null;
    const a = items[f];
    if (!a.kind) return { pending: true };
    if (a.kind === 'none') return null;
    const show = era.byDate[a.date];
    for (let q = a.srcPos + 1; q < show.flat.length; q++) {
      if (show.flat[q].name === T[i].name) return { show, q };
    }
    return null; // that night didn't have the reprise: normal rules apply
  }

  function assign(i, show, srcPos, kind, run) {
    Object.assign(items[i], { kind, date: show.date, srcPos }, run || {});
  }

  function prevDate(i) {
    return i > 0 && items[i - 1].kind && items[i - 1].kind !== 'none' ? items[i - 1].date : null;
  }

  /** Candidates for template positions a..a+len-1, respecting reprise pins. Null if blocked. */
  function candidatesFor(a, len) {
    const names = T.slice(a, a + len).map((s) => s.name);
    let cands = matchHalves(runCandidates(era, template, names, bestSound), a, len);
    for (let i = a; i < a + len; i++) {
      const pin = reprisePin(i);
      if (!pin) continue;
      if (pin.pending) {
        // first half not chosen yet; only OK if it is inside this same run
        if (firstHalf[i] < a) return [];
        continue;
      }
      cands = cands.filter(({ show, p }) => show === pin.show && p + (i - a) === pin.q);
    }
    return cands;
  }

  /** Prefer sources where first halves line up with first halves and reprises with reprises. */
  function matchHalves(cands, a, len) {
    const ok = cands.filter(({ show, p }) => {
      for (let k = 0; k < len; k++) if (isRepeat(show, p + k) !== isRepeat(template, a + k)) return false;
      return true;
    });
    return ok.length ? ok : cands;
  }

  /**
   * Owner's addition (Dec 21): the show's first song comes from a night where it opened the show too, when one
   * did, so it starts with that night's crowd and tuning, like the start of a real tape.
   */
  const openers = (a, cands) => {
    if (a !== 0) return cands;
    const opened = cands.filter((c) => c.p === 0);
    // no night opened with it: any night whose track has a measured lead-in still starts like a tape
    const first = opened.length ? opened : cands;
    // and among those, nights whose own track starts with crowd and tuning (owner, Dec 21: "make sure first song always
    // starts with crowd noise and tuning"): 2 = the track analysis found 5 s or more before the first note; 1 = no
    // separate tuning track on the tape (its tuning is likely in the song's track); 0 = the tape split the tuning off
    // into its own track, so the song's track starts right on the music (14 of 15 such shows checked)
    const lead = (c) => {
      const t = c.show.rec.tracks[c.show.trackAt[c.p]];
      if ((era.trims?.[`${tapeOf(c.show, c.show.trackAt[c.p])}/${t?.f[0]}`]?.in ?? 0) >= 5) return 2;
      return (c.show.rec.intro || []).length && !t?.id ? 0 : 1;
    };
    const best = Math.max(...first.map(lead));
    return first.filter((c) => lead(c) === best);
  };

  function takeRun(a, len, cands) {
    // rule 6 inside a run: a run starting with Drums prefers the previous song's night
    let pool = openers(a, cands);
    if (T[a].name === 'Drums') {
      const pd = prevDate(a);
      const same = cands.filter((c) => c.show.date === pd);
      if (same.length) pool = same;
    }
    const { show, p } = rng.weighted(pool, (c) => pickWeight(c.show, c.p, a === 0 ? null : era.trims, era));
    const runId = ++runCounter;
    for (let k = 0; k < len; k++) {
      assign(a + k, show, p + k, 'run', { runId, runIndex: k, runLen: len });
    }
  }

  function single(i) {
    const name = T[i].name;
    // rule 7: reprise from the first half's night
    const pin = reprisePin(i);
    if (pin && !pin.pending && cleanAudio(pin.show, pin.q, 1)) {
      return assign(i, pin.show, pin.q, pin.show === template ? 'own' : 'reprise');
    }
    // rule 6: Drums from the same night as the song before it
    if (name === 'Drums') {
      const pd = prevDate(i);
      const show = pd && era.byDate[pd];
      if (show && show !== template) {
        const after = items[i - 1].srcPos;
        const qs = show.flat.map((s, q) => q).filter((q) => show.flat[q].name === 'Drums' && cleanAudio(show, q, 1));
        if (qs.length) return assign(i, show, qs.find((q) => q > after) ?? qs[0], 'drums');
      }
    }
    // rule 5: random other night, avoiding the previous song's night when possible
    let cands = matchHalves(runCandidates(era, template, [name], bestSound), i, 1);
    const pd = prevDate(i);
    const notPrev = cands.filter((c) => c.show.date !== pd);
    if (notPrev.length) cands = notPrev;
    cands = openers(i, cands);
    if (cands.length) {
      // each night once (its best spot counts), weighed by crowd before the song and how loved it is
      const w = (c) => pickWeight(c.show, c.p, i === 0 ? null : era.trims, era);
      const nights = [...new Set(cands.map((c) => c.show.date))];
      const night = rng.weighted(nights, (d) => Math.max(...cands.filter((x) => x.show.date === d).map(w)));
      const c = rng.weighted(cands.filter((x) => x.show.date === night), w);
      return assign(i, c.show, c.p, 'single');
    }
    // rule 8: the template's own version
    if (template.rec && template.trackAt[i] != null) return assign(i, template, i, 'own');
    items[i].kind = 'none';
    items[i].date = template.date;
    items[i].srcPos = i;
  }

  /**
   * Owner's addition (Dec 2026): when no other night played a segue run, keep it together by
   * taking the whole run from the template night itself (labelled 'own'), rather than splitting
   * it across nights. Not when a reprise in the run is pinned to another night (rule 7).
   */
  function templateRun(a, len) {
    if (!keepSegues || !template.rec || !cleanAudio(template, a, len)) return false;
    for (let i = a; i < a + len; i++) {
      const pin = reprisePin(i);
      if (pin && !pin.pending && !(pin.show === template && pin.q === i)) return false;
    }
    const runId = ++runCounter;
    for (let k = 0; k < len; k++) assign(a + k, template, a + k, 'own', { runId, runIndex: k, runLen: len });
    return true;
  }

  function resolve(a, b) {
    if (a > b) return;
    if (a === b) return single(a);
    // rule 3: the whole run from one night
    const whole = candidatesFor(a, b - a + 1);
    if (whole.length) return takeRun(a, b - a + 1, whole);
    if (templateRun(a, b - a + 1)) return;
    // rule 4: the longest part some night played, then the rest
    for (let len = b - a; len >= 2; len--) {
      for (let s = a; s + len - 1 <= b; s++) {
        const cands = candidatesFor(s, len);
        if (cands.length) {
          resolve(a, s - 1);
          // re-check: resolving the left part may have pinned a reprise inside this part
          const again = candidatesFor(s, len);
          if (again.length) takeRun(s, len, again);
          else resolve(s, s + len - 1);
          resolve(s + len, b);
          return;
        }
      }
    }
    for (let i = a; i <= b; i++) single(i);
  }

  for (const block of blocksOf(template)) resolve(block[0], block[block.length - 1]);
  return { era: era.era, template: template.date, seed, bestSound, keepSegues, items };
}

/**
 * The original night itself, in the same shape as a rebuilt show: every song from its own tape,
 * in order, so it plays as one continuous recording.
 */
export function originalShow(era, show) {
  prepareEra(era);
  const items = show.flat.map((sg, i) => ({
    name: sg.name, setLabel: sg.setLabel, segue: sg.segue,
    ...(show.trackAt[i] == null ? { kind: 'none' } : { kind: 'own', date: show.date, srcPos: i }),
  }));
  return { era: era.era, template: show.date, seed: 0, original: true, items };
}

/** Distinct nights a rebuilt show uses. */
export function nightsUsed(ghost) {
  return new Set(ghost.items.filter((it) => it.kind !== 'none').map((it) => it.date)).size;
}

/**
 * Turn a rebuilt show into a play queue: one entry per audio track, in order.
 * Consecutive songs that share one track (e.g. "Help On The Way > Slipknot!" on one file)
 * become a single entry listing both song indexes.
 */
export function playQueue(era, ghost) {
  const q = [];
  ghost.items.forEach((it, i) => {
    if (it.kind === 'none') return;
    const show = era.byDate[it.date];
    const ti = show?.rec ? show.trackAt[it.srcPos] : undefined;
    // A saved rebuild can outlive the data it was made from (a different recording chosen later):
    // skip the song rather than crash.
    if (ti == null || !show.rec.tracks[ti]) return;
    const last = q[q.length - 1];
    if (last && last.date === it.date && last.track === ti) {
      last.items.push(i);
      last.lastPos = it.srcPos;
      return;
    }
    const t = show.rec.tracks[ti];
    // `run`: one stretch of tape. It goes on only when this song follows the last one on that night's setlist (songs
    // with no audio between don't break it); two songs of one night that weren't back to back (a Miracle Set arranged in
    // another order) are a change of night for the player: trimmed and blended, not joined (owner, Dec 21).
    const id = tapeOf(show, ti);
    const follows = last && last.date === it.date && last.id === id && it.srcPos > last.lastPos &&
      show.flat.slice(last.lastPos + 1, it.srcPos).every((_, k) => show.trackAt[last.lastPos + 1 + k] == null);
    q.push({
      date: it.date,
      track: ti,
      lastPos: it.srcPos,
      run: follows ? last.run : `${id}#${q.length}`,
      items: [i],
      files: t.f,
      len: t.len,
      id,
      aud: soundGrade(show, it.srcPos) > 0, // an audience tape: the player takes longer over a change to or from one
      urls: t.f.map((f) => `https://archive.org/download/${id}/${encodeURIComponent(f)}`),
    });
  });
  // the last song before a set break or the encore (owner, Dec 29: "we're going to take a break..." was cut off): the
  // player lets that song's own tape run on longer, the band's talk included
  q.forEach((e, k) => {
    const a = ghost.items[e.items[e.items.length - 1]], b = q[k + 1] && ghost.items[q[k + 1].items[0]];
    if (a && b && a.setLabel && b.setLabel && a.setLabel !== b.setLabel) e.setEnd = true;
  });
  return q;
}

/**
 * The segue run a song belongs to on its night (owner, Dec 21: Scarlet > Fire, Help > Slip > Franklin's stay together),
 * as [first, last] positions. Drums and Space start or end a run here: a whole second-set suite would be an hour a night.
 */
export function segueRun(show, p) {
  const f = show.flat;
  if (!f[p]) return [p, p];
  const jam = (q) => f[q].name === 'Drums' || f[q].name === 'Space';
  let a = p, b = p;
  if (!jam(p)) {
    while (a > 0 && f[a - 1].segue && f[a - 1].set === f[p].set && !jam(a - 1)) a--;
    while (b < f.length - 1 && f[b].segue && f[b + 1].set === f[p].set && !jam(b + 1)) b++;
  }
  return [a, b];
}

/**
 * Other nights of the same year to hear a song (or a segue run) on (owner, Dec 21: "Same song, 3 nights" from a hearted
 * song). Nights that played the whole run back to back, segued, each song on its own track(s); best sound tier first;
 * never `keepDate`; one from the early part of the year and one from the late part, so the versions show how the
 * song changed. Returns up to `n` [{ date, srcPos }] (srcPos: the run's first song).
 */
export function versionNights(era, names, keepDate, rng = makeRng(), n = 2, avoid = []) {
  prepareEra(era);
  if (typeof names === 'string') names = [names];
  let cands = [];
  for (const show of era.shows) {
    if (!show.rec || show.date === keepDate) continue;
    const p = show.flat.findIndex((s, q) => s.name === names[0] && playsRunAt(show, q, names) &&
      names.every((_, k) => k === names.length - 1 || show.flat[q + k].segue));
    if (p >= 0) cands.push({ show, p });
  }
  if (cands.length) {
    const best = Math.min(...cands.map((c) => soundGrade(c.show, c.p)));
    cands = cands.filter((c) => soundGrade(c.show, c.p) === best);
  }
  cands.sort((a, b) => (a.show.date < b.show.date ? -1 : 1));
  // "New nights" (owner, Dec 21: it seemed not to work): nights not just shown come first, so a tap always changes them
  // when the year has others; the ones just shown fill in only when there aren't enough
  const shown = new Set(avoid);
  const fresh = cands.filter((c) => !shown.has(c.show.date));
  if (shown.size && fresh.length < cands.length) {
    const rest = cands.filter((c) => shown.has(c.show.date));
    const out = [];
    const left = fresh.slice();
    while (out.length < n && left.length) out.push(left.splice(Math.floor(rng() * left.length), 1)[0]);
    while (out.length < n && rest.length) out.push(rest.splice(Math.floor(rng() * rest.length), 1)[0]);
    if (fresh.length >= 6 && n === 2) {
      const third = Math.floor(fresh.length / 3);
      const early = rng.pick(fresh.slice(0, third));
      out.splice(0, 2, early, rng.pick(fresh.slice(-third)));
    }
    return out.sort((a, b) => (a.show.date < b.show.date ? -1 : 1)).map((c) => ({ date: c.show.date, srcPos: c.p }));
  }
  let out;
  if (n === 2 && cands.length >= 2) {
    const third = Math.max(1, Math.floor(cands.length / 3));
    const early = rng.pick(cands.slice(0, third));
    out = [early, rng.pick(cands.slice(-third).filter((c) => c !== early))];
  } else {
    const left = cands.slice();
    out = [];
    while (out.length < n && left.length) out.push(left.splice(Math.floor(rng() * left.length), 1)[0]);
  }
  return out.slice(0, n).sort((a, b) => (a.show.date < b.show.date ? -1 : 1)).map((c) => ({ date: c.show.date, srcPos: c.p }));
}

/**
 * A show-shaped object that plays one song (or segue run) from several nights in a row, played like a whole night
 * (`original`). `picks`: [{ date, srcPos, label }], each night's songs grouped under its label.
 */
export function versionsShow(era, names, picks) {
  prepareEra(era);
  return {
    era: era.era, template: picks[0].date, seed: 0, original: true, versions: true, song: names.join(' > '),
    items: picks.flatMap((x) => names.map((name, k) => ({
      name, setLabel: x.label, segue: k < names.length - 1, kind: 'own', date: x.date, srcPos: x.srcPos + k,
    }))),
  };
}

/**
 * One night from each of `n` other years for a song or segue run (owner, Dec 21: "3 more nights from different
 * years"): years drawn at random among those that played it, each night as in versionNights (best sound tier).
 * `byYear`: { year: era }. Returns [{ date, srcPos }] in date order.
 */
export function yearNights(byYear, names, keepYear, rng = makeRng(), n = 3) {
  const found = Object.keys(byYear).filter((y) => y !== keepYear)
    .map((y) => versionNights(byYear[y], names, null, rng, 1)[0]).filter(Boolean);
  const out = [];
  while (out.length < n && found.length) out.push(found.splice(Math.floor(rng() * found.length), 1)[0]);
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

/**
 * Every song title with the nights it can be heard on (own track), for the Songs tab: Map name ->
 * [{ date, srcPos, len, grade }] in date order. `eraList`: prepared eras.
 */
export function songVersions(eraList) {
  const out = new Map();
  for (const era of eraList) {
    prepareEra(era);
    for (const show of era.shows) {
      if (!show.rec) continue;
      show.flat.forEach((s, p) => {
        if (!cleanAudio(show, p, 1)) return;
        if (!out.has(s.name)) out.set(s.name, []);
        out.get(s.name).push({ date: show.date, srcPos: p, len: show.rec.tracks[show.trackAt[p]].len || 0, grade: soundGrade(show, p) });
      });
    }
  }
  for (const v of out.values()) v.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.srcPos - b.srcPos));
  return out;
}

// ------------------------------------------------------- Arrange my set ---
// (owner, Dec 21): a Miracle Set put in show order, like a real night or in the usual order of a year or of all years.
// Units are songs or whole segue runs, named by their first song, so segues always stay together.
const setCat = (f) => (f.setLabel === 'Encore' ? 'E' : f.set === 0 ? '1' : '2');
const relPos = (len, i) => (len > 1 ? i / (len - 1) : 0.5);

/** Where each song was played: Map name -> { 1: [], 2: [], E: [] } of places in its set, 0 (first) to 1 (last). */
export function songSpots(shows) {
  const m = new Map();
  for (const s of shows) {
    const len = {};
    s.flat.forEach((f) => { len[f.set] = (len[f.set] || 0) + 1; });
    s.flat.forEach((f) => {
      if (!m.has(f.name)) m.set(f.name, { 1: [], 2: [], E: [] });
      m.get(f.name)[setCat(f)].push(relPos(len[f.set], f.idxInSet));
    });
  }
  return m;
}

/** A song's usual spot: the set it was most often in, and its middle place there. */
export function usualSpot(spots, name) {
  const s = spots.get(name);
  if (!s) return { c: '2', r: 0.5 };
  const c = ['1', '2', 'E'].sort((a, b) => s[b].length - s[a].length)[0];
  const rs = [...s[c]].sort((a, b) => a - b);
  return { c, r: rs[Math.floor(rs.length / 2)] };
}

/** Real nights that played the most of these songs (`keys`: first songs of the units), most played night first on a tie. */
export function bestNights(shows, keys, loved = {}) {
  return shows.map((show) => ({ show, hit: keys.filter((k) => show.flat.some((f) => f.name === k)).length }))
    .filter((x) => x.hit > 0)
    .sort((a, b) => b.hit - a.hit || (loved[b.show.date] || 0) - (loved[a.show.date] || 0));
}

/**
 * Put units in sets: as on `night` (a show) where it played them, else in their usual spot. Returns
 * [{ label, rows: [{ k, usual }] }] (k: the unit's index), sets in order, each in playing order.
 */
export function arrangeSets(keys, spots, night = null) {
  const placed = keys.map((key, k) => {
    const f = night?.flat.find((x) => x.name === key);
    if (f) return { k, c: setCat(f), r: relPos(night.flat.filter((x) => x.set === f.set).length, f.idxInSet), usual: false };
    return { k, ...usualSpot(spots, key), usual: !!night };
  });
  const label = { 1: 'Set 1', 2: 'Set 2', E: 'Encore' };
  return ['1', '2', 'E'].map((c) => ({ label: label[c],
    rows: placed.filter((x) => x.c === c).sort((a, b) => a.r - b.r || a.k - b.k).map(({ k, usual }) => ({ k, usual })) }))
    .filter((s) => s.rows.length);
}

// ---------------------------------------------------------------- Shuffle ---
// (owner, Dec 21): endless play with nothing to choose. A real night's running order, every song (segue runs whole)
// from another night near it in time. "Through the years" moves a clock through the nights a few at a time, so the
// sound changes slowly, and the running orders come from the same stretch; at either end it turns around.
const SHUFFLE_WINDOWS = [6, 15, 40];
const SHUFFLE_SKIP = /^(drums|space|rhythm devils|tuning)$/i; // nights either side of the clock to look in, wider only when a song isn't there

/**
 * One running order of Shuffle. `nights`: shows with a recording, in date order. `clock`: index into nights (may be
 * fractional); `dir`: +1 or -1, or 0 to stay in place (one year: then songs and orders come from any of its nights).
 * `step`: nights the clock moves per song. `recent`: "date:pos" keys heard lately, avoided while others exist.
 * Returns { tpl, items: [{ name, date, srcPos, label }], clock, dir }.
 */
export function shuffleOrder(nights, clock, dir, step, rng = makeRng(), { recent = new Set(), bestSound = true, trims = null, weigh = null, tpl: forced = null } = {}) {
  for (const s of nights) if (!s.flat) prepareEra({ shows: [s] });
  const n = nights.length;
  const near = (c, w) => (dir === 0 ? nights : nights.slice(Math.max(0, Math.round(c) - w), Math.min(n, Math.round(c) + w + 1)));
  const tpls = near(clock, 6).filter((s) => s.flat.length >= 8);
  // a tour played in order gives the night whose setlist plays (owner, Dec 30: Pick a tour)
  const tpl = forced || rng.pick(tpls.length ? tpls : near(clock, 6));
  const items = [];
  let c = clock;
  let d = dir;
  for (let p = 0; p < tpl.flat.length;) {
    const [, b] = segueRun(tpl, p);
    const label = tpl.flat[p].setLabel;
    // no Drums, Rhythm Devils or Space in Shuffle (owner, Dec 21): a run is split around them, its songs kept
    const chunks = [[]];
    for (const x of tpl.flat.slice(p, b + 1)) {
      if (SHUFFLE_SKIP.test(x.name)) chunks.push([]);
      else chunks[chunks.length - 1].push(x.name);
    }
    p = b + 1;
    for (const names of chunks.filter((ch) => ch.length)) {
    let found = null;
    for (const w of dir === 0 ? [n] : SHUFFLE_WINDOWS) {
      let cands = [];
      for (const show of near(c, w)) {
        if (show === tpl && near(c, w).length > 1) continue;
        show.flat.forEach((x, q) => {
          if (x.name === names[0] && playsRunAt(show, q, names) && names.every((_, k) => k === names.length - 1 || show.flat[q + k].segue)
            && !(names.length === 1 && isRepeat(show, q))) cands.push({ show, q });
        });
      }
      const fresh = cands.filter((x) => !recent.has(`${x.show.date}:${x.q}`));
      if (fresh.length) cands = fresh;
      if (bestSound && cands.length) {
        const best = Math.min(...cands.map((x) => soundGrade(x.show, x.q)));
        cands = cands.filter((x) => soundGrade(x.show, x.q) === best);
        cands = bestAudience(cands, (x) => x.show, (x) => x.q, weigh?.rated);
      }
      // after the sound grade, never instead of it: weighed by crowd before the song and how loved the night is
      if (cands.length) { found = rng.weighted(cands, (c) => pickWeight(c.show, c.q, trims, weigh || {})); break; }
    }
    // no other night of the tour has it on its own track (a small tour like Egypt '78): the setlist's own night, so the
    // setlist isn't left with a song or two (owner, Dec 31)
    if (!found) {
      const own = [];
      tpl.flat.forEach((x, q) => { if (x.name === names[0] && playsRunAt(tpl, q, names)) own.push({ show: tpl, q }); });
      if (own.length) found = own[0];
    }
    if (!found) continue; // not even there on its own track (next chunk)
    names.forEach((name, k) => items.push({ name, date: found.show.date, srcPos: found.q + k, label }));
    recent.add(`${found.show.date}:${found.q}`);
    if (d) {
      c += d * step * names.length;
      if (c > n - 1) { c = n - 1 - (c - (n - 1)); d = -1; }
      if (c < 0) { c = -c; d = 1; }
    }
    }
  }
  return { tpl: tpl.date, items, clock: c, dir: d };
}
