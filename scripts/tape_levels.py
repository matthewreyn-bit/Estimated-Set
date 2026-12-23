#!/usr/bin/env python3
"""How loud each tape is, from the sound fingerprints (features/features-YEAR.npz, see dump_features.py), so the player can
even out tapes without sampling them over the network (owner, Dec 23: "level volume levels for consistency without
overcooking"). For every tape: the 90th percentile of the loudness of its half seconds over its tracks' measured
starts (from 20 s in) and ends (to 40 s before the end) (the loud parts, as prefetch.js measureLevel does on a 10 s sample, but over the whole tape), in dBFS.
Writes public/data/levels.json: { tape id: dB }.

    python3 scripts/tape_levels.py
"""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from dump_features import band_matrix, fingerprint, SR, WIN  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
N = int(SR * WIN)
M = band_matrix(N)
NBINS = M.sum(1)
# from band dB (mean power per bin) to the RMS of the signal: Parseval for a Hann-windowed frame
CAL = None


def frame_db(fp):
    """dBFS RMS of each half second from its 32 band levels."""
    p = (10 ** (fp.astype(np.float64) / 10)) @ NBINS
    return 10 * np.log10(p + 1e-12) + CAL


def calibrate():
    global CAL
    rng = np.random.default_rng(1)
    x = rng.standard_normal(SR * 20)
    x = np.convolve(x, np.ones(4) / 4, "same") * 0.1  # roughly music-shaped (more low than high)
    CAL = 0.0
    got = frame_db(fingerprint(x.astype(np.float32))).mean()
    n = len(x) // N
    want = 10 * np.log10(np.mean(x[: n * N] ** 2))
    CAL = want - got


def main():
    calibrate()
    out = {}
    for y in ["1972", "1973", "1974", "1975", "1976", "1977", "1978", "1979"]:
        p = ROOT / f"features/features-{y}.npz"
        if not p.exists():
            print(f"{y}: no fingerprints, skipped")
            continue
        d = np.load(p)
        by = {}
        for k in d.files:
            tape, _, part = k.split("|")
            if part == "intro":
                continue
            # the song's body only: past the crowd and tuning at a track's start, before the applause at its end
            fp = d[k][40:] if part == "head" else d[k][:-80]
            if len(fp):
                by.setdefault(tape, []).append(frame_db(fp))
        for tape, parts in by.items():
            v = np.concatenate(parts)
            v = v[v > -70]  # silence between tracks says nothing about the music's level
            if len(v) >= 40:
                out[tape] = round(float(np.percentile(v, 90)), 1)
        print(f"{y}: {len(by)} tapes")
    path = ROOT / "public/data/levels.json"
    old = json.loads(path.read_text()) if path.exists() else {}
    old.update(out)
    path.write_text(json.dumps(old, separators=(",", ":"), sort_keys=True))
    v = np.array(list(old.values()))
    print(f"{len(old)} tapes: median {np.median(v):.1f} dBFS, 10%-90% {np.percentile(v, 10):.1f} to {np.percentile(v, 90):.1f}")


if __name__ == "__main__":
    main()
