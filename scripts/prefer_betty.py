"""Switch nights to a better-ranked recording (owner, Dec 29: Betty Cantor-Jackson boards, as equals with Charlie Miller's
transfers, the better rated by listeners first; build_data.candidates), without rebuilding the rest of the data. A night
moves only to a recording ranked above the one it has that covers at least as many of its songs.

    python3 scripts/prefer_betty.py 1972 1973 1976 1977 1978

Writes data/new-tapes-YEAR.txt (the recordings added, for the trims/features analysis) and data/betty-report.md.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_data as B  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent


def coverage(show, rec):
    n = len(B.flat_songs(show))
    have = {p for t in rec["tracks"] for p in t["pos"]}
    return len(have) / n if n else 0


def run(year, report):
    path = ROOT / f"public/data/era-{year}.json"
    era = json.loads(path.read_text())
    namer = B.Namer({n for s in era["shows"] for n in B.flat_songs(s)})
    new = []
    report.append(f"## {year}")
    for show in era["shows"]:
        rec = show.get("rec")
        if not rec:
            continue
        cur = coverage(show, rec)
        setlist = B.flat_songs(show)
        docs = B.candidates(show["date"])[:B.MAX_SEARCH]
        mine = next((d for d in docs if d["identifier"] == rec["id"]), None)
        rec["betty"] = bool(mine and B.is_betty(mine))
        top = rec.get("miller") or rec["betty"]
        for doc in docs:
            if doc["identifier"] == rec["id"]:
                break
            # only to a Betty board (from anything but one), or to Betty/Miller from neither: never Miller to another
            # Miller version (fixed, repitched and pitch-corrected copies would lose to older ones with more reviews)
            if not ((B.is_betty(doc) and not rec["betty"]) or (not top and B.top_tier(doc))):
                continue
            tracks, covered, notes, intro = B.match_recording(setlist, B.item_files(doc["identifier"]), namer)
            cov = len(covered) / len(setlist)
            if cov + 1e-9 < cur or cov == 0:
                continue
            kind = B.rec_kind(doc)
            was = rec["id"]
            show["rec"] = {"id": doc["identifier"], "sbd": kind == "sbd", "kind": kind, "miller": B.is_miller(doc),
                           "betty": B.is_betty(doc), "grade": B.grade(doc, kind), "tracks": tracks}
            if intro:
                show["rec"]["intro"] = intro
            new.append(doc["identifier"])
            tag = "Betty" if B.is_betty(doc) else "Miller" if B.is_miller(doc) else kind
            line = f"- {show['date']}: `{was}` > `{doc['identifier']}` ({tag}, {kind}, {B.listener_score(doc):.2f} stars adj., {cov:.0%} vs {cur:.0%})"
            report.append(line)
            print(line)
            break
    path.write_text(json.dumps(era, separators=(",", ":")))
    (ROOT / f"data/new-tapes-{year}.txt").write_text("\n".join(new) + ("\n" if new else ""))
    report.append(f"{len(new)} nights switched\n")
    print(f"{year}: {len(new)} nights switched")


if __name__ == "__main__":
    report = ["# Recordings switched to Betty / Miller (Dec 29)", ""]
    for y in sys.argv[1:]:
        run(y, report)
    (ROOT / "data/betty-report.md").write_text("\n".join(report) + "\n")
