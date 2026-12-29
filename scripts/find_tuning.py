#!/usr/bin/env python3
"""Where each song really starts and ends, telling tuning, crowd noise and applause from the band playing, so a show
changing nights keeps about 10 s of crowd and tuning between songs (owner, Dec 21: "some of the gaps are like 30
seconds... make sure the crowd noise/tuning is shorter, say ~10 seconds"), instead of the long stretches of tuning the
first analysis (analyze_trims.py) counted as music.

Reads the sound fingerprints recorded by .github/workflows/features.yml (branch features-YEAR, file
features/features-YEAR.npz: loudness in 32 bands every 0.5 s for the first 90 s and last 150 s of every track, and the
whole of each tape's separate tuning tracks). A logistic regression, trained on those tuning tracks (not the band
playing) against the middles of songs (the band playing), scores every half second; then:

- in: the song starts where 10 s of mostly "band playing" begins, walked back over anything before it that still
  sounds like the song (a soft opening is kept: score over 0.3 and within 12 dB of the song's level, up to 1.5 s gaps).
- cut / gap: the song ends where its last such stretch ends (a song starting at the very end after 20 s of none is
  the next song on the same track), walked forward the same way (a soft ending is kept); cut = the rest less 2 s,
  gap = how long the band stays away.

Writes public/data/trims-YEAR.json, keeping the first analysis' values where this one finds nothing. Needs numpy and
scikit-learn.

    git fetch origin features-1977 && git checkout FETCH_HEAD -- features/features-1977.npz   # for each year
    python3 scripts/find_tuning.py 1972 1973 1974 1977 1978
"""

import json
import sys
import warnings
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression

warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parent.parent
SR = 11025
EDGES = np.geomspace(40, SR / 2, 33)
NEED = 20  # windows (10 s) that must be mostly the band playing
FRAC = 0.75
SOFT_P = 0.3  # a soft opening or ending: still this likely the band...
SOFT_DB = -12  # ...and within this many dB of the song's level
SOFT_GAP = 3  # windows stepped over
RING = 2.0  # s of applause the cut leaves (the player keeps up to 3 s more)
LONG_GAP = 40  # windows (20 s): then song to the end of the track is the next song
END_SLACK = 20


def load(year):
    d = np.load(ROOT / f"features/features-{year}.npz")
    return {k: d[k].astype(np.float32) for k in d.keys()}


def era(year):
    e = json.loads((ROOT / f"public/data/era-{year}.json").read_text())
    lens = {}
    for sh in e["shows"]:
        r = sh.get("rec")
        for t in (r or {}).get("tracks", []):
            lens[(t.get("id", r["id"]), t["f"][0])] = t["len"]
            lens[(t.get("id", r["id"]), t["f"][-1])] = t["len"]
    return lens


USUAL_SLACK = 10  # an all-tuning cut never leaves a song shorter than its usual track length (a quarter of its
#                   tracks are shorter) less this


def usual_lengths(years):
    """Each single-song track: (song, length); and the length a quarter of its tracks are shorter than, over all the years given.
    Most tracks carry little tuning, so the median is about how long the song itself runs."""
    track, by = {}, {}
    for y in years:
        p = ROOT / f"public/data/era-{y}.json"
        if not p.exists():
            continue
        for sh in json.loads(p.read_text())["shows"]:
            r = sh.get("rec")
            flat = [x["name"] for st in sh["sets"] for x in st["songs"]]
            for t in (r or {}).get("tracks", []):
                if len(t.get("pos", [])) != 1 or t["pos"][0] >= len(flat):
                    continue
                name = flat[t["pos"][0]]
                track[(t.get("id", r["id"]), t["f"][-1])] = (name, t["len"])
                by.setdefault(name, []).append(t["len"])
    return track, {n: float(np.percentile(v, 25)) for n, v in by.items() if len(v) >= 3}


# Tracks that can sound like tuning on purpose: never trimmed for having no music in what was measured
FREE_FORM = ("space", "drums", "jam", "feedback", "tuning", "rhythm devils", "noodl")


def free_form(year):
    e = json.loads((ROOT / f"public/data/era-{year}.json").read_text())
    out = set()
    for sh in e["shows"]:
        r = sh.get("rec")
        flat = [x["name"].lower() for st in sh["sets"] for x in st["songs"]]
        for t in (r or {}).get("tracks", []):
            names = [flat[q] for q in t.get("pos", []) if q < len(flat)]
            if not names or any(w in n for n in names for w in FREE_FORM):
                for f in t["f"]:
                    out.add((t.get("id", r["id"]), f))
    return out


NONE_P = 0.05  # at most this share of half seconds sounding like the band: then none of what was measured is the song...
NONE_DB = -9  # ...and its loudest tenth is this far under the band's level (a loud stretch is kept, whatever it is)
LOUD = -12  # dB under the band's level: louder for half of any 3 s may be the song (a soft ending), so a cut never
#             goes past it (single plucks of tuning don't count: Cassidy 5/7/77 has three)


def loud_spots(tot, ref):
    """Half seconds inside 3 s that are more than half louder than LOUD."""
    hot = (tot - ref > LOUD).astype(int)
    c = np.concatenate([[0], np.cumsum(hot)])
    out = np.zeros(len(hot), bool)
    for i in range(0, max(0, len(hot) - 6) + 1):
        if c[i + 6] - c[i] >= 3:
            out[i:i + 6] |= hot[i:i + 6].astype(bool)
    return np.nonzero(out)[0]


def bands(m):
    p = 10 ** (m / 10)
    tot = 10 * np.log10(p.sum(1) + 1e-12)
    bass = 10 * np.log10(p[:, EDGES[1:] <= 180].sum(1) + 1e-12)
    sub = 10 ** (m[:, 3:28] / 10)
    flat = np.exp(np.mean(np.log(sub + 1e-12), 1)) / np.mean(sub, 1)
    return tot, bass, flat


def tape_levels(D):
    """Each tape's playing level: the median loudness inside its songs."""
    tape = {}
    for k, m in D.items():
        rec, _, part = k.split("|")
        if part == "head" and len(m) >= 180:
            tape.setdefault(rec, []).append(np.median(bands(m)[0][120:180]))
        if part == "tail" and len(m) >= 200:
            tape.setdefault(rec, []).append(np.median(bands(m)[0][:60]))
    return {r: float(np.median(v)) for r, v in tape.items()}


def window_x(m, ref):
    tot, bass, flat = bands(m)
    win = np.lib.stride_tricks.sliding_window_view(np.pad(tot, 6, mode="edge"), 13)
    bw = np.lib.stride_tricks.sliding_window_view(np.pad(bass, 6, mode="edge"), 13)
    return np.column_stack([m - tot[:, None], tot - ref, win.std(1), np.percentile(win, 20, axis=1) - ref,
                            np.percentile(win, 80, axis=1) - ref, np.percentile(bw, 20, axis=1) - ref, flat])


def train(years):
    X, Y = [], []
    for y in years:
        D, lens = load(y), era(y)
        lvl = tape_levels(D)
        for k, m in D.items():
            rec, f, part = k.split("|")
            if rec not in lvl or len(m) < 20:
                continue
            W = window_x(m, lvl[rec])
            if part == "intro":
                X.append(W); Y.append(np.zeros(len(W)))
            elif part == "head" and lens.get((rec, f), 0) > 200 and len(m) >= 180:
                X.append(W[120:180]); Y.append(np.ones(60))
            elif part == "tail" and lens.get((rec, f), 0) > 420 and len(m) >= 300:
                X.append(W[:120:2]); Y.append(np.ones(60))
    X, Y = np.vstack(X), np.concatenate(Y)
    mu, sd = X.mean(0), X.std(0) + 1e-6
    clf = LogisticRegression(max_iter=3000, C=0.3, class_weight="balanced").fit((X - mu) / sd, Y)
    print(f"trained on {len(Y)} half seconds ({int((Y == 0).sum())} of tuning tracks)", flush=True)
    return lambda W: clf.predict_proba((W - mu) / sd)[:, 1]


def stretches(p):
    """Runs of windows inside 10 s of mostly the band playing, joined over gaps up to 6 s."""
    good = p > 0.5
    n = len(p)
    c = np.concatenate([[0], np.cumsum(good)])
    sus = np.zeros(n, bool)
    for i in range(0, n - NEED + 1):
        if good[i] and c[i + NEED] - c[i] >= FRAC * NEED:
            sus[i:i + NEED] |= good[i:i + NEED]
    runs, i = [], 0
    while i < n:
        if sus[i]:
            j = i
            while j < n and sus[j]:
                j += 1
            if runs and i - runs[-1][1] <= 12:
                runs[-1][1] = j
            else:
                runs.append([i, j])
            i = j
        else:
            i += 1
    return runs


def soft(p, rel, k):
    return p[k] > SOFT_P and rel[k] > SOFT_DB


def all_tuning(p, tot, ref, free):
    """Nothing measured sounds like the band, and none of it is near the band's level (owner, Dec 21)."""
    return not free and (p > 0.5).mean() <= NONE_P and np.percentile(tot, 90) - ref < NONE_DB


def song_in(m, ref, P, free=False):
    if len(m) < 20:  # nothing (or almost nothing) measured for this track
        return None
    p = P(window_x(m, ref))
    tot = bands(m)[0]
    runs = stretches(p)
    if not runs:
        # the whole first 90 s is tuning and crowd: the music starts after it, and not before the first loud moment
        if len(m) >= 170 and all_tuning(p, tot, ref, free):
            loud = loud_spots(tot, ref)
            return min(85.0, (loud[0] if len(loud) else len(m)) * 0.5)
        return None
    s = runs[0][0]
    rel = tot - np.median(tot[s:s + 60])
    i, miss = s, 0
    for j in range(s - 1, -1, -1):
        if soft(p, rel, j):
            i, miss = j, 0
        else:
            miss += 1
            if miss > SOFT_GAP:
                break
    return i * 0.5


TEASE_AFTER = 60  # half seconds


def song_end(m, ref, P, free=False):
    if len(m) < 40:
        return None
    p = P(window_x(m, ref))
    tot = bands(m)[0]
    n = len(p)
    runs = stretches(p)
    if not runs:
        # the whole last 150 s is tuning and crowd (owner, Dec 21: Cassidy 5/7/77 ran into almost 3 minutes of tuning,
        # beyond what is measured): the music ended before it; cut from the last loud moment on (a soft ending stays)
        if n >= 280 and all_tuning(p, tot, ref, free):
            loud = loud_spots(tot, ref)
            j = loud[-1] + 1 if len(loud) else 0
            # nothing loud in its first 30 s: the song was over before what was measured, and the loud bits later on are
            # a tease or a burst of tuning, not a soft ending (owner, Dec 29: 5/5/77 Estimated Prophet kept almost 2 min)
            if len(loud) and loud[0] >= TEASE_AFTER:
                j = 0
            cut = (n - j) * 0.5 - RING
            return (round(cut, 1), round((n - j) * 0.5, 1), "tuning") if cut >= 20 else None
        return None
    nxt = None
    if len(runs) > 1 and runs[-1][1] >= n - END_SLACK and runs[-1][0] - runs[-2][1] >= LONG_GAP:
        nxt = runs.pop()[0]
    end = runs[-1][1]
    if end >= n - 2:
        return None
    rel = tot - np.median(tot[max(0, end - 60):end])
    j, miss = end, 0
    for k in range(end, nxt or n):
        if soft(p, rel, k):
            j, miss = k + 1, 0
        else:
            miss += 1
            if miss > SOFT_GAP:
                break
    cut = (n - j) * 0.5 - RING
    gap = ((nxt or n) - j) * 0.5
    return (round(cut, 1), round(gap, 1)) if cut >= 4 else None


QUIET_BAND = 0.08  # a quiet tail: at most this share of half seconds sounding like the band...
QUIET_SHARE = 0.85  # ...and at least this share well under the tape's level (NONE_DB)


def quiet_tail(m, ref, P):
    """Seconds of tuning and talk at the end of a song whose end wasn't found (owner, Dec 23: "make sure crowd noise and
    tuning that is not too long is natural"): the longest stretch reaching the end of what was measured in which almost
    nothing sounds like the band and nearly all is quiet. 30 s or more, else None."""
    p = P(window_x(m, ref)) > 0.5
    q = (bands(m)[0] - ref) < NONE_DB
    n = len(p)
    cb, cq = np.cumsum(p[::-1])[::-1], np.cumsum(q[::-1])[::-1]
    k = next((k for k in range(n - 60) if cb[k] / (n - k) <= QUIET_BAND and cq[k] / (n - k) >= QUIET_SHARE), None)
    return None if k is None else (n - k) * 0.5


def add_quiet_tails(year, P, usual):
    """Only adds cuts: a single-song track that ends a song (no segue, not Drums/Space/jams), has no cut yet and ends in a
    quiet tail loses it, never leaving the song shorter than its usual length (`usual_lengths`, less USUAL_SLACK)."""
    D = load(year)
    lvl = tape_levels(D)
    path = ROOT / f"public/data/trims-{year}.json"
    out = json.loads(path.read_text()) if path.exists() else {}
    e = json.loads((ROOT / f"public/data/era-{year}.json").read_text())
    added = 0
    for sh in e["shows"]:
        r = sh.get("rec")
        flat = [x for st in sh["sets"] for x in st["songs"]]
        for t in (r or {}).get("tracks", []):
            if len(t["pos"]) != 1 or t["pos"][0] >= len(flat) or flat[t["pos"][0]]["segue"]:
                continue
            name = flat[t["pos"][0]]["name"]
            tid, f = t.get("id", r["id"]), t["f"][-1]
            key = f"{tid}/{f}"
            m = D.get(f"{tid}|{f}|tail")
            if any(w in name.lower() for w in FREE_FORM) or "cut" in out.get(key, {}) or m is None or len(m) < 120 \
                    or tid not in lvl or name not in usual[1]:
                continue
            tail = quiet_tail(m, lvl[tid], P)
            if tail is None:
                continue
            cut = min(tail - RING, t["len"] - (usual[1][name] - USUAL_SLACK))
            if cut >= 30:
                out.setdefault(key, {}).update(cut=round(cut, 1), gap=round(tail, 1))
                added += 1
    path.write_text(json.dumps(out, separators=(",", ":")))
    print(f"{year}: {added} quiet tails cut")


def second_ids(year):
    """The second tapes of two-tape nights (owner, Dec 23)."""
    e = json.loads((ROOT / f"public/data/era-{year}.json").read_text())
    return {t["id"] for sh in e["shows"] for t in ((sh.get("rec") or {}).get("tracks") or []) if t.get("id")}


def run_year(year, P, usual=({}, {}), only=None):
    """only: rewrite just these tapes' values (the second tapes), leaving every other value as it is."""
    D = load(year)
    lvl = tape_levels(D)
    free = free_form(year)
    path = ROOT / f"public/data/trims-{year}.json"
    old = json.loads(path.read_text()) if path.exists() else {}
    out = {k: dict(v) for k, v in old.items()}
    n_in = n_cut = 0
    for k, m in D.items():
        rec, f, part = k.split("|")
        if rec not in lvl or part == "intro" or (only is not None and rec not in only):
            continue
        key = f"{rec}/{f}"
        if part == "head":
            v = song_in(m, lvl[rec], P, (rec, f) in free)
            if v is None:
                continue
            e = out.setdefault(key, {})
            if v >= 4:
                e["in"] = v
                e.pop("lead", None)
                n_in += 1
            else:
                # the music starts at once (under 4 s in): the player then borrows the crowd before it from the end
                # of the tape's previous track (owner, Dec 21: 10/9/77 Estimated Prophet came in too fast)
                e.pop("in", None)
                e["lead"] = v
        else:
            v = song_end(m, lvl[rec], P, (rec, f) in free)
            if v is None:
                continue
            if len(v) > 2:
                # A quiet song (a cappella, a soft ballad) can read as tuning: keep at least its usual length
                name, ln = usual[0].get((rec, f), (None, None))
                med = usual[1].get(name)
                if med is None:
                    continue
                cut = min(v[0], round(ln - (med - USUAL_SLACK), 1))
                if cut < 20 or out.get(key, {}).get("cut", 0) >= cut:
                    continue  # never cuts less than what was found before
                v = (cut, v[1])
            out.setdefault(key, {}).update(cut=v[0], gap=v[1])
            n_cut += 1
    out = {k: v for k, v in out.items() if v}
    path.write_text(json.dumps(out, separators=(",", ":")))
    ins = [v["in"] for v in out.values() if "in" in v]
    print(f"{year}: {n_in} starts and {n_cut} ends found; {len(ins)} starts skip tuning (median {np.median(ins):.1f} s)")


def add_teases(year, P, usual):
    """Only the all-tuning ends that now reach back past a tease (TEASE_AFTER): bigger cuts, never under the usual length."""
    D, lvl, free = load(year), None, free_form(year)
    lvl = tape_levels(D)
    path = ROOT / f"public/data/trims-{year}.json"
    out = json.loads(path.read_text())
    n = 0
    for k, m in D.items():
        rec, f, part = k.split("|")
        if rec not in lvl or part != "tail":
            continue
        v = song_end(m, lvl[rec], P, (rec, f) in free)
        if not v or len(v) < 3:
            continue
        name, ln = usual[0].get((rec, f), (None, None))
        med = usual[1].get(name)
        if med is None or "Bid You" in (name or ""):  # a cappella: quiet, never tuning
            continue
        cut = min(v[0], round(ln - (med - USUAL_SLACK), 1))
        key = f"{rec}/{f}"
        if cut < 20 or out.get(key, {}).get("cut", 0) >= cut - 5:
            continue
        print(f"  {key}: cut {out.get(key, {}).get('cut')} > {cut}")
        out.setdefault(key, {}).update(cut=cut, gap=v[1])
        n += 1
    path.write_text(json.dumps(out, separators=(",", ":")))
    print(f"{year}: {n} longer tuning cuts")


if __name__ == "__main__":
    ALL = ["1972", "1973", "1974", "1975", "1976", "1977", "1978", "1979"]
    years = [a for a in sys.argv[1:] if not a.startswith("--")] or ALL
    # trained on every year we have fingerprints for, whichever years are rewritten
    P = train([y for y in ALL if (ROOT / f"features/features-{y}.npz").exists()])
    usual = usual_lengths(ALL)
    for y in years:
        if "--teases" in sys.argv:
            add_teases(y, P, usual)
        elif "--quiet-tails" in sys.argv:
            add_quiet_tails(y, P, usual)
        else:
            only = second_ids(y) if "--second-tapes" in sys.argv else None
            if "--new-tapes" in sys.argv:  # the recordings prefer_betty.py switched to (owner, Dec 29)
                f = ROOT / f"data/new-tapes-{y}.txt"
                only = set(f.read_text().split()) if f.exists() else set()
            run_year(y, P, usual, only)
