#!/usr/bin/env python3
"""Find where the music really starts and ends in each track, so a show can change nights
cleanly instead of playing a tape's leftover tuning, crowd noise or the first bars of the
next song.

For every track in public/data/era-YYYY.json this decodes the first 45 s of its first file
and the last 150 s of its last file (ffmpeg reads just those parts over HTTP), labels each
half second as music, loud noise (applause) or quiet (tuning, crowd murmur), and writes
public/data/trims-YYYY.json:

    { "<recording id>/<file>": { "in": seconds to skip at the start,
                                 "cut": seconds to drop before the end } }

Only confident findings are written; the player uses them when the next song comes from a
different night (never inside a segue from one tape). data/trim-report-YYYY.md shows each
analysed part as a bar (one character per 2 s: # music, ~ applause, . quiet) for review.

Needs ffmpeg, numpy and access to archive.org audio (it runs in GitHub Actions:
.github/workflows/trims.yml).

    python3 scripts/analyze_trims.py 1977 1978
"""

import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SR = 11025
WIN = 0.5  # seconds per analysis window
HEAD_S = 45
TAIL_S = 150

LOUD_DB = 10  # within this many dB of the part's loud level counts as loud
NOISE_FLAT = 0.30  # spectral flatness above this is noise-like (applause), below is tonal
MIN_GAP = 12  # windows (6 s) of non-music that mark the end of a song
RING = 2.0  # seconds of applause/decay kept after the music before the change
MIN_CUT = 8.0  # don't bother trimming less than this
MAX_MUSIC_AFTER = 50  # windows (25 s): more music than this after a gap means the song went on
LONG_GAP = 40  # windows (20 s): a gap this long, followed by music that runs off the end of the track,
               # is the song ending and the next song starting on the same track (owner's 5/5/77 Peggy-O)
END_SLACK = 20  # windows (10 s): 'runs off the end' = music within this much of the track's end


def features(x, sr=SR):
    """Per window: loudness (dB) and spectral flatness (0 tonal .. 1 noise)."""
    n = int(sr * WIN)
    count = len(x) // n
    if count == 0:
        return np.zeros(0), np.zeros(0)
    frames = x[: count * n].reshape(count, n)
    rms = np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12)
    db = 20 * np.log10(rms)
    spec = np.abs(np.fft.rfft(frames * np.hanning(n), axis=1)) ** 2 + 1e-12
    freqs = np.fft.rfftfreq(n, 1 / sr)
    band = spec[:, (freqs > 100) & (freqs < 5000)]
    flat = np.exp(np.mean(np.log(band), axis=1)) / np.mean(band, axis=1)
    return db, flat


def labels(db, flat):
    """'M' music, 'n' loud noise (applause), 'q' quiet, smoothed over 2.5 s."""
    if len(db) == 0:
        return ""
    loud = np.percentile(db, 90)
    raw = np.where(db > loud - LOUD_DB, np.where(flat < NOISE_FLAT, "M", "n"), "q")
    out = []
    for i in range(len(raw)):
        w = list(raw[max(0, i - 2): i + 3])
        out.append(max("Mnq", key=w.count))
    return "".join(out)


def find_cut(lab):
    r = cut_and_gap(lab)
    return r[0] if r else None


def cut_and_gap(lab):
    """(seconds to drop before the end of a tail part, seconds of the gap after the song), or None.

    The end of a song is the first stretch of 6 s or more without music, after at least 10 s
    of music, that is followed by little music (the start of the next song at most), not by
    the song carrying on (a quiet passage inside a song).
    """
    t = len(lab)
    i = 0
    while i < t:
        if lab[i] == "M":
            i += 1
            continue
        j = i
        while j < t and lab[j] != "M":
            j += 1
        after = lab[j:]
        last_m = max((k for k, c in enumerate(lab) if c == "M"), default=-1)
        next_song = j - i >= LONG_GAP and last_m >= t - END_SLACK
        if j - i >= MIN_GAP and lab[:i].count("M") >= 20 and (after.count("M") < MAX_MUSIC_AFTER or next_song):
            cut = t * WIN - (i * WIN + RING)
            return (round(cut, 1), round((j - i) * WIN, 1)) if cut >= MIN_CUT else None
        i = j
    return None


def find_in(lab):
    """Seconds to skip at the start of a head part (tuning before the song), or None."""
    if len(lab) < 20 or lab[:12].count("M") >= 4:
        return None
    for j in range(len(lab) - 8):
        if lab[j: j + 8].count("M") >= 6:
            start = max(0.0, j * WIN - 1.0)
            return round(start, 1) if start >= 5 else None
    return None


def bar(lab):
    chars = {"M": "#", "n": "~", "q": "."}
    return "".join(chars[max("Mnq", key=lab[k: k + 4].count)] for k in range(0, len(lab), 4))


def decode(url, part):
    cmd = ["ffmpeg", "-v", "error", "-nostdin"]
    cmd += ["-sseof", f"-{TAIL_S}"] if part == "tail" else []
    cmd += ["-i", url]
    cmd += ["-t", str(HEAD_S)] if part == "head" else []
    cmd += ["-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    for attempt in range(3):
        r = subprocess.run(cmd, capture_output=True, timeout=300)
        if r.returncode == 0 and r.stdout:
            return np.frombuffer(r.stdout, dtype=np.float32)
    raise RuntimeError(r.stderr.decode()[-300:])


def analyse(job):
    rec, file, part = job
    url = f"https://archive.org/download/{rec}/{quote(file)}"
    try:
        lab = labels(*features(decode(url, part)))
    except Exception as e:  # noqa: BLE001 - report and carry on
        return job, None, f"error: {e}"
    value = cut_and_gap(lab) if part == "tail" else find_in(lab)
    return job, value, bar(lab)


def run_year(year, second=False, missing=False):
    """second: only the second tapes of two-tape nights, added to the year's trims (the rest is kept as it is).
    missing: only recordings with nothing in the year's trims yet (owner, Dec 29: nights switched to Betty boards)."""
    era = json.loads((ROOT / f"public/data/era-{year}.json").read_text())
    old = ROOT / f"public/data/trims-{year}.json"
    known = {k.split("/")[0] for k in json.loads(old.read_text())} if missing and old.exists() else set()
    jobs = []
    for show in era["shows"]:
        rec = show.get("rec")
        if not rec:
            continue
        for t in rec["tracks"]:
            if second and not t.get("id"):
                continue
            if missing and t.get("id", rec["id"]) in known:
                continue
            jobs.append((t.get("id", rec["id"]), t["f"][0], "head"))
            jobs.append((t.get("id", rec["id"]), t["f"][-1], "tail"))
    print(f"{year}: {len(jobs)} parts to analyse", flush=True)
    trims = json.loads(old.read_text()) if (second or missing) and old.exists() else {}
    report = [f"# Trim report {year}", "", "One character per 2 s: # music, ~ applause, . quiet.", ""]
    with ThreadPoolExecutor(8) as pool:
        for n, ((rec, file, part), value, info) in enumerate(pool.map(analyse, jobs), 1):
            key = f"{rec}/{file}"
            if value is not None and part == "head":
                trims.setdefault(key, {})["in"] = value
            elif value is not None:
                # gap: how long the music stays away after the song; the app trusts long cuts only with a long gap
                trims.setdefault(key, {}).update(cut=value[0], gap=value[1])
            tag = "" if value is None else (f"  skip {value}s" if part == "head" else f"  cut {value[0]}s (gap {value[1]}s)")
            report.append(f"- `{key}` {part}{tag}  `{info}`")
            if n % 200 == 0:
                print(f"  {n}/{len(jobs)}", flush=True)
    (ROOT / f"public/data/trims-{year}.json").write_text(json.dumps(trims, separators=(",", ":")))
    (ROOT / f"data/trim-report-{year}{'-second' if second else '-new' if missing else ''}.md").write_text("\n".join(report) + "\n")
    cuts = [v["cut"] for v in trims.values() if "cut" in v]
    ins = [v["in"] for v in trims.values() if "in" in v]
    print(f"{year}: {len(cuts)} ends trimmed (median {np.median(cuts) if cuts else 0:.0f}s), "
          f"{len(ins)} starts trimmed (median {np.median(ins) if ins else 0:.0f}s)", flush=True)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    for y in args or ["1977", "1978"]:
        run_year(y, "--second-tapes" in sys.argv, "--missing" in sys.argv)
