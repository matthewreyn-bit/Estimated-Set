"""Add a second tape to the nights whose chosen recording is an audience tape (owner, Dec 23: two-tape nights), without
rebuilding the rest of the data: each segue run a soundboard has whole plays from it (build_data.second_tape).

    python3 scripts/second_tapes.py 1976 1977 1978
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_data as B  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent


def run(year):
    path = ROOT / f"public/data/era-{year}.json"
    era = json.loads(path.read_text())
    namer = B.Namer({n for s in era["shows"] for n in B.flat_songs(s)})
    total = 0
    for show in era["shows"]:
        rec = show.get("rec")
        if not rec or rec.get("grade") == "sbd" or any(t.get("id") for t in rec["tracks"]):
            continue
        sb = B.best_soundboard(show, namer)
        moved = sb and B.second_tape(show, rec, sb)
        if moved:
            names = B.flat_songs(show)
            total += len(moved)
            print(f"{show['date']}: {len(moved)} songs from {sb[0]['identifier']}: " + ", ".join(names[p] for p in moved))
    path.write_text(json.dumps(era, separators=(",", ":")))
    print(f"{year}: {total} songs now from a soundboard")


if __name__ == "__main__":
    for y in sys.argv[1:]:
        run(y)
