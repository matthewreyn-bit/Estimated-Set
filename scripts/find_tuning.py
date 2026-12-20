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
            lens[(r["id"], t["f"][0])] = t["len"]
            lens[(r["id"], t["f"][-1])] = t["len"]
    return lens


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


def song_in(m, ref, P):
    p = P(window_x(m, ref))
    tot = bands(m)[0]
    runs = stretches(p)
    if not runs:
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


def song_end(m, ref, P):
    if len(m) < 40:
        return None
    p = P(window_x(m, ref))
    tot = bands(m)[0]
    n = len(p)
    runs = stretches(p)
    if not runs:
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


def run_year(year, P):
    D = load(year)
    lvl = tape_levels(D)
    path = ROOT / f"public/data/trims-{year}.json"
    old = json.loads(path.read_text()) if path.exists() else {}
    out = {k: dict(v) for k, v in old.items()}
    n_in = n_cut = 0
    for k, m in D.items():
        rec, f, part = k.split("|")
        if rec not in lvl or part == "intro":
            continue
        key = f"{rec}/{f}"
        if part == "head":
            v = song_in(m, lvl[rec], P)
            if v is None:
                continue
            e = out.setdefault(key, {})
            if v >= 4:
                e["in"] = v
                n_in += 1
            else:
                e.pop("in", None)
        else:
            v = song_end(m, lvl[rec], P)
            if v is None:
                continue
            out.setdefault(key, {}).update(cut=v[0], gap=v[1])
            n_cut += 1
    out = {k: v for k, v in out.items() if v}
    path.write_text(json.dumps(out, separators=(",", ":")))
    ins = [v["in"] for v in out.values() if "in" in v]
    print(f"{year}: {n_in} starts and {n_cut} ends found; {len(ins)} starts skip tuning (median {np.median(ins):.1f} s)")


if __name__ == "__main__":
    years = sys.argv[1:] or ["1972", "1973", "1974", "1977", "1978"]
    P = train([y for y in years if (ROOT / f"features/features-{y}.npz").exists()])
    for y in years:
        run_year(y, P)
