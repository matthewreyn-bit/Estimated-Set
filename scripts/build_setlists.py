"""Every setlist, 1965-1995, for Ticket Stub (owner, Dec 22): text only, no recordings.

Downloads gdshowsdb's yearly files (the same source as data/*.yaml) into .cache/gdshowsdb and writes
public/data/setlists.json: {"songs": [names], "shows": [[date, venue, city, state, [[label, [code, ...]], ...]], ...]}
where code = song index * 2 + 1 if it segued into the next song.
"""
import json, pathlib, urllib.request, yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache" / "gdshowsdb"
URL = "https://raw.githubusercontent.com/jefmsmit/gdshowsdb/master/data/gdshowsdb/{}.yaml"

# Nights whose first set in gdshowsdb is the afternoon soundcheck, not the show (owner, Dec 28: 2/22/74's
# "Estimated Prophet", two years before its debut, came from it)
SOUNDCHECK_FIRST = {"1974/02/22"}

def year_data(y):
    f = CACHE / f"{y}.yaml"
    if not f.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        f.write_bytes(urllib.request.urlopen(URL.format(y)).read())
    return yaml.safe_load(f.read_text()) or {}

songs, idx, shows = [], {}, []
for y in range(1965, 1996):
    for date, s in year_data(y).items():
        sets = [x for x in (s.get(":sets") or []) if x.get(":songs")]
        if str(date) in SOUNDCHECK_FIRST:  # gdshowsdb lists that night's soundcheck as its Set 1
            sets = sets[1:]
        if not sets:
            continue
        out = []
        for i, st in enumerate(sets):  # the same set labels as scripts/build_data.py
            label = "Encore" if len(sets) >= 2 and i == len(sets) - 1 and len(st[":songs"]) <= 3 else f"Set {i + 1}"
            codes = []
            for sg in st[":songs"]:
                n = sg[":name"]
                if n not in idx:
                    idx[n] = len(songs); songs.append(n)
                codes.append(idx[n] * 2 + (1 if sg.get(":segued") else 0))
            out.append([label, codes])
        state = s.get(":state") or ""
        shows.append([str(date).replace("/", "-"), s.get(":venue") or "", s.get(":city") or "",
                      "" if state == "Unknown" else state, out])
shows.sort(key=lambda x: x[0])
(ROOT / "public" / "data" / "setlists.json").write_text(json.dumps({"songs": songs, "shows": shows}, separators=(",", ":")))
print(len(shows), "shows,", len(songs), "songs")
