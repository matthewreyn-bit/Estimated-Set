#!/usr/bin/env python3
"""Record a compact sound fingerprint of the start and end of every track, so the trims can be worked out (and
re-worked) without decoding the Internet Archive's audio again: for every 0.5 s, the loudness in 32 frequency bands
(dB, rounded), for the first HEAD_S s of each track's first file, the last TAIL_S s of its last file, and the whole of
each tape's separate tuning tracks (`rec.intro`, examples of tuning and crowd). Written to features/features-YEAR.npz
(.github/workflows/features.yml commits it to the branch features-YEAR, not to main).

    python3 scripts/dump_features.py 1977
"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from analyze_trims import SR, WIN, decode  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
HEAD_S = 90
TAIL_S = 150
BANDS = 32


def band_matrix(n):
    freqs = np.fft.rfftfreq(n, 1 / SR)
    edges = np.geomspace(40, SR / 2, BANDS + 1)
    return np.stack([(freqs >= edges[b]) & (freqs < edges[b + 1]) for b in range(BANDS)]).astype(np.float32)


def fingerprint(x):
    n = int(SR * WIN)
    count = len(x) // n
    if count == 0:
        return np.zeros((0, BANDS), np.int8)
    frames = x[: count * n].reshape(count, n) * np.hanning(n)
    spec = np.abs(np.fft.rfft(frames, axis=1)) ** 2
    m = band_matrix(n)
    e = spec @ m.T / np.maximum(m.sum(1), 1)
    db = 10 * np.log10(e + 1e-12)
    return np.clip(np.round(db), -127, 127).astype(np.int8)


def run(job):
    rec, file, part = job
    url = f"https://archive.org/download/{rec}/{quote(file)}"
    try:
        if part == "head":
            x = decode_part(url, ["-t", str(HEAD_S)])
        elif part == "tail":
            x = decode_part(url, None, TAIL_S)
        else:
            x = decode_part(url, ["-t", "600"])
        return job, fingerprint(x)
    except Exception as e:  # noqa: BLE001
        print("error", job, str(e)[-200:], flush=True)
        return job, None


def decode_part(url, after, sseof=None):
    import subprocess
    cmd = ["ffmpeg", "-v", "error", "-nostdin"] + (["-sseof", f"-{sseof}"] if sseof else []) + ["-i", url]
    cmd += after or []
    cmd += ["-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    for _ in range(3):
        r = subprocess.run(cmd, capture_output=True, timeout=600)
        if r.returncode == 0 and r.stdout:
            return np.frombuffer(r.stdout, dtype=np.float32)
    raise RuntimeError(r.stderr.decode()[-300:])


def main(year):
    era = json.loads((ROOT / f"public/data/era-{year}.json").read_text())
    jobs = []
    for show in era["shows"]:
        rec = show.get("rec")
        if not rec:
            continue
        for t in rec["tracks"]:
            jobs.append((t.get("id", rec["id"]), t["f"][0], "head"))
            jobs.append((t.get("id", rec["id"]), t["f"][-1], "tail"))
        for it in rec.get("intro") or []:
            jobs.append((rec["id"], it["f"], "intro"))
    jobs = list(dict.fromkeys(jobs))
    # a year's file already there (the workflow restores it from its branch): keep it, record only what's new (owner,
    # Dec 29: nights switched to Betty boards); parts no longer in the data are dropped
    path = ROOT / f"features/features-{year}.npz"
    out = {}
    if path.exists():
        with np.load(path) as old:
            want = {"|".join(j) for j in jobs}
            out = {k: old[k] for k in old.files if k in want}
        jobs = [j for j in jobs if "|".join(j) not in out]
    print(f"{year}: {len(jobs)} parts to record ({len(out)} kept)", flush=True)
    with ThreadPoolExecutor(12) as pool:
        for n, (job, fp) in enumerate(pool.map(run, jobs), 1):
            if fp is not None:
                out["|".join(job)] = fp
            if n % 200 == 0:
                print(f"  {n}/{len(jobs)}", flush=True)
    Path(ROOT / "features").mkdir(exist_ok=True)
    np.savez_compressed(ROOT / f"features/features-{year}.npz", **out)
    print(f"{year}: {len(out)} saved", flush=True)


if __name__ == "__main__":
    for y in sys.argv[1:]:
        main(y)
