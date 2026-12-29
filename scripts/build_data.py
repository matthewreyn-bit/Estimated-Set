#!/usr/bin/env python3
"""Build Ghost Setlist data files from gdshowsdb setlists + Internet Archive recordings.

For each show in an era it:
  1. converts the gdshowsdb setlist (songs, set breaks, encore, segue marks),
  2. finds the show's recordings in the Internet Archive GratefulDead collection,
  3. tries them in order (soundboard first, then most-played audience tape),
  4. matches the recording's MP3 track titles to the setlist, in order,
  5. keeps the first recording that covers the setlist (or the best one).

Outputs public/data/era-<year>.json and data/match-report-<year>.md.
Network responses are cached in data/cache so re-runs are fast and offline.

Usage: python3 scripts/build_data.py 1977 1978
"""
import json, os, re, ssl, sys, time, difflib, urllib.request, urllib.parse
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "data" / "cache"
OUT = ROOT / "public" / "data"
CACHE.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)

GOOD_COVERAGE = 0.9   # accept the first recording that has audio for 90%+ of the setlist
MAX_CANDIDATES = 6    # recordings tried per show before settling for the best partial one
MAX_SEARCH = 20       # if none of those reaches GOOD_COVERAGE, keep looking this far down the list

# ---------------------------------------------------------------- network ---
_ctx = ssl.create_default_context()
for ca in (os.environ.get("SSL_CERT_FILE"), "/root/.ccr/ca-bundle.crt"):
    if ca and os.path.exists(ca):
        _ctx = ssl.create_default_context(cafile=ca)
        break


# Nights whose first set in gdshowsdb is the afternoon soundcheck, not the show (owner, Dec 28: 2/22/74's
# "Estimated Prophet", two years before its debut, came from it)
SOUNDCHECK_FIRST = {"1974/02/22"}

def fetch_json(url, cache_name):
    path = CACHE / cache_name
    if path.exists():
        return json.loads(path.read_text())
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "ghost-setlist-data-builder/1.0"})
            with urllib.request.urlopen(req, context=_ctx, timeout=60) as r:
                data = json.load(r)
            break
        except Exception as e:  # noqa: BLE001
            if attempt == 3:
                raise
            print(f"  retry {url}: {e}", file=sys.stderr)
            time.sleep(2 ** attempt)
    time.sleep(0.25)  # be polite to archive.org
    return data, path


def cached(url, cache_name, trim=lambda d: d):
    path = CACHE / cache_name
    if path.exists():
        return json.loads(path.read_text())
    data, path = fetch_json(url, cache_name)
    data = trim(data)
    path.write_text(json.dumps(data))
    return data


def search_recordings(date):
    q = f"collection:GratefulDead AND date:{date}"
    url = "https://archive.org/advancedsearch.php?" + urllib.parse.urlencode(
        [("q", q), ("fl[]", "identifier"), ("fl[]", "downloads"), ("fl[]", "source"),
         ("fl[]", "title"), ("fl[]", "taper"), ("fl[]", "transferer"), ("fl[]", "lineage"),
         ("fl[]", "avg_rating"), ("fl[]", "num_reviews"),
         ("rows", "100"), ("output", "json")])
    return cached(url, f"search3-{date}.json", lambda d: d["response"]["docs"])


def item_files(identifier):
    def trim(d):
        return [
            {k: f.get(k) for k in ("name", "title", "track", "length", "format")}
            for f in d.get("files", [])
            if f.get("format") == "VBR MP3"
        ]
    safe = re.sub(r"[^A-Za-z0-9._-]", "_", identifier)
    return cached(f"https://archive.org/metadata/{urllib.parse.quote(identifier)}", f"item-{safe}.json", trim)


# ------------------------------------------------------------ song names ---
NOISE = {
    "tuning", "crowd", "banter", "intro", "introduction", "applause", "set break", "setbreak",
    "encore break", "stage banter", "dead air", "announcements", "pa announcements", "noodling",
    "crowd noise", "stage announcements", "bobby banter", "tuning and banter", "outro", "bill graham",
    "announcer", "intro tuning", "stage talk", "encore", "end of set", "silence", "talk",
}

# Track-title spellings that don't reduce to the gdshowsdb name by normalising alone.
ALIASES = {
    "playing": "Playing In The Band",
    "the mighty quinn": "Quinn The Eskimo",
    "mighty quinn": "Quinn The Eskimo",
    "man smart woman smarter": "Man Smart (Woman Smarter)",
    "man smart women smarter": "Man Smart (Woman Smarter)",
    "women are smarter": "Man Smart (Woman Smarter)",
    "man smart": "Man Smart (Woman Smarter)",
    "the stranger two souls in communion": "Two Souls In Communion",
    "the stranger": "Two Souls In Communion",
    "rockin pneumonia the boogie woogie flu": "Rockin' Pneumonia",
    "rockin pneumonia and the boogie woogie flu": "Rockin' Pneumonia",
    "pitb": "Playing In The Band",
    "playing reprise": "Playing In The Band",
    "playing in the band reprise": "Playing In The Band",
    "new minglewood blues": "Minglewood Blues",
    "all new minglewood blues": "Minglewood Blues",
    "scarlet": "Scarlet Begonias",
    "fire": "Fire On The Mountain",
    "fire on the mountain": "Fire On The Mountain",
    "gdtrfb": "Goin' Down The Road Feelin' Bad",
    "goin down the road": "Goin' Down The Road Feelin' Bad",
    "going down the road feeling bad": "Goin' Down The Road Feelin' Bad",
    "nfa": "Not Fade Away",
    "us blues": "U.S. Blues",
    "jbg": "Johnny B. Goode",
    "johnny b goode": "Johnny B. Goode",
    "samson": "Samson And Delilah",
    "estimated": "Estimated Prophet",
    "eyes": "Eyes Of The World",
    "franklins": "Franklin's Tower",
    "franklins tower": "Franklin's Tower",
    "slipknot": "Slipknot!",
    "help": "Help On The Way",
    "music never stopped": "The Music Never Stopped",
    "other one": "The Other One",
    "wheel": "The Wheel",
    "roses": "It Must Have Been The Roses",
    "it must have been the roses": "It Must Have Been The Roses",
    "dancing in the street": "Dancin' In The Streets",
    "dancing in the streets": "Dancin' In The Streets",
    "dancin in the street": "Dancin' In The Streets",
    "around and around": "Around And Around",
    "around around": "Around And Around",
    "saturday night": "One More Saturday Night",
    "st stephen": "Saint Stephen",
    "saint stephen": "Saint Stephen",
    "terrapin": "Terrapin Station",
    "terrapin station part 1": "Terrapin Station",
    "terrapin suite": "Terrapin Station",
    "terrapin flyer": "Terrapin Station",
    "sugar mags": "Sugar Magnolia",
    "sunshine daydream": "Sunshine Daydream",
    "drums": "Drums",
    "drumz": "Drums",
    "rhythm devils": "Drums",
    "space": "Space",
    "the other one jam": "The Other One",
    "minglewood": "Minglewood Blues",
    "good lovin": "Good Lovin'",
    "goodlovin": "Good Lovin'",
    "cold rain snow": "Cold Rain And Snow",
    "cold rain and snow": "Cold Rain And Snow",
    "me and my uncle": "Me And My Uncle",
    "me my uncle": "Me And My Uncle",
    "me and bobby mcgee": "Me And Bobby McGee",
    "bobby mcgee": "Me And Bobby McGee",
    "peggy o": "Peggy-O",
    "peggyo": "Peggy-O",
    "brown eyed women": "Brown Eyed Women",
    "bertha": "Bertha",
    "friend of the devil": "Friend Of The Devil",
    "dupree s diamond blues": "Dupree's Diamond Blues",
    "duprees diamond blues": "Duprees Diamond Blues",
    "promised land": "Promised Land",
    "the promised land": "Promised Land",
    "lazy lightnin": "Lazy Lightning",
    "lazy lightning": "Lazy Lightning",
    "big rr blues": "Big Railroad Blues",
    "big railroad blues": "Big Railroad Blues",
    "dire wolf": "Dire Wolf",
    "hes gone": "He's Gone",
    "truckin": "Truckin'",
    "truckin jam": "Truckin'",
    "not fade away": "Not Fade Away",
    "werewolves": "Werewolves Of London",
    "ship of fools": "Ship Of Fools",
    "stagger lee": "Stagger Lee",
    "stagger lee": "Stagger Lee",
    "shakedown": "Shakedown Street",
    "miracle": "I Need A Miracle",
    "i need a miracle": "I Need A Miracle",
    "jack a roe": "Jack-A-Roe",
    "jackaroe": "Jack-A-Roe",
    "casey jones": "Casey Jones",
    "we bid you goodnight": "And We Bid You Good Night",
    "and we bid you goodnight": "And We Bid You Good Night",
    "bid you goodnight": "And We Bid You Good Night",
    "mojo": "I Got My Mojo Workin'",
    "got my mojo working": "I Got My Mojo Workin'",
    "i got my mojo working": "I Got My Mojo Workin'",
    "stayin alive": "Stayin' Alive Jam",
    "stayin alive jam": "Stayin' Alive Jam",
    "mind left body": "Mind Left Body Jam",
    "mind left body jam": "Mind Left Body Jam",
    "nobodys fault": "Nobody's Fault But Mine",
    "nobodys fault but mine jam": "Nobody's Fault But Mine",
    "beat it on down the line": "Beat It On Down The Line",
    "biodtl": "Beat It On Down The Line",
    "if i had the world to give": "If I Had The World To Give",
    "from the heart of me": "From The Heart Of Me",
    "jam": "Jam",
    "heart of me": "From The Heart Of Me",
    "mississippi half step uptown toodeloo": "Mississippi Half Step",
    "mississippi half step uptown toodle loo": "Mississippi Half Step",
    "mississippi half step": "Mississippi Half Step",
    "half step": "Mississippi Half Step",
    "fennario": "Peggy-O",
    "pretty peggy o": "Peggy-O",
    "gdtrfb": "Goin' Down The Road Feelin' Bad",
    "goin down the road feelin bad": "Goin' Down The Road Feelin' Bad",
    "going down the road feelin bad": "Goin' Down The Road Feelin' Bad",
    "saint stephen": "Saint Stephen",
}
# Words that mark a track as not-a-song (tuning, repairs, filler from other shows...).
NOISE_WORDS = re.compile(r"\b(tun(e|ing)|tune up|repairs?|banter|crowd|funic\w*|finic\w*|take a step back|"
                         r"filler|radio|talk|announce\w*|applause|exercise|solo|bass|billy mickey and phil|bill graham)\b")


def norm(title):
    s = (title or "").lower()
    s = s.replace("\u2019", "'").replace("\u2018", "'").replace("&", " and ")
    s = re.sub(r"^\s*(encore|e)\s*:\s*", " ", s)
    s = re.sub(r"[\(\[\{][^\)\]\}]*[\)\]\}]", " ", s)          # (1), [incomplete], {cut}
    s = re.sub(r"^\s*(d\d+)?t?\d+[\s.:\-)]+", " ", s)            # 01. / d1t01 - / 1-
    s = re.sub(r"\b(reprise|incomplete|partial|cut|fade in|fade out|fades?|tape flip|w/.*|part \d)\b", " ", s)
    s = s.replace("playin'", "playing").replace("playin ", "playing ").replace("dancin'", "dancin")
    s = s.replace("'", "")
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    if s.endswith(" jam") and s not in ALIASES:
        pass
    return s


SPLIT = re.compile(r"\s*(?:-+>|>+|\u2192|/|\+)\s*")


WRS_PRE, WRS_ONE, WRS_LIG = "Weather Report Suite Prelude", "Weather Report Suite Part 1", "Let It Grow"
ALIASES.update({"wrs prelude": WRS_PRE, "wrs part 1": WRS_ONE, "weather report prelude": WRS_PRE,
                "weather report suite part one": WRS_ONE, "weather report suite part #1": WRS_ONE,
                "weather report suite part": WRS_ONE})


# Titles checked in the 1972-74 reports that must never fill a gap by position (another song or a jam).
NOT_BY_POSITION = {"run for the roses", "god is gonna understand", "nobodys jam", "//nobodys jam"}


class Namer:
    def __init__(self, canon_names):
        self.canon = {}
        self.names = set(canon_names)
        # a "<song> Reprise" setlist name normalises like the song itself: the song keeps the plain key
        for n in sorted(canon_names, key=lambda n: "reprise" in n.lower()):
            k = norm(n)
            self.canon.setdefault(k, n)
            if k.startswith("the "):
                self.canon.setdefault(k[4:], n)
        for k, v in ALIASES.items():
            if v in canon_names or v in ("Drums", "Space", "Jam"):
                self.canon.setdefault(k, v)
        self.fuzzy_used = {}

    def one(self, piece):
        k = norm(piece)
        if not k:
            return None
        if k in self.canon:
            hit = self.canon[k]
            if "reprise" in piece.lower() and f"{hit} Reprise" in self.names:
                return f"{hit} Reprise"
            return hit
        if k in NOISE or NOISE_WORDS.search(k) or any(k.startswith(n + " ") and k[len(n):].strip() in NOISE for n in NOISE):
            return "NOISE"
        if k in self.canon:
            return self.canon[k]
        if k.endswith(" jam") and k[:-4] in self.canon:
            return self.canon[k[:-4]]
        m = difflib.get_close_matches(k, list(self.canon), n=1, cutoff=0.86)
        if m:
            self.fuzzy_used[piece] = self.canon[m[0]]
            return self.canon[m[0]]
        return None

    def track(self, title):
        """Map a track title to a list of standard song names, ['NOISE'], or None (unknown)."""
        if not title:
            return None
        # "Weather Report Suite" on its own is a track holding the Prelude and Part 1 (often Let It Grow too)
        raw = title.lower()
        if "weather report" in raw or re.search(r"\bwrs\b", raw):
            pre, one = "prelude" in raw, "part" in raw
            names = ([WRS_PRE] if pre else []) + ([WRS_ONE] if one else []) + ([WRS_LIG] if "let it grow" in raw else [])
            return names if (pre or one) else [WRS_PRE, WRS_ONE]
        whole = self.one(title)
        parts = [p for p in SPLIT.split(title) if p.strip()]
        # "And We Bid You Good Night > more from Bill Graham.": a song followed by talk is the song, not noise
        if whole == "NOISE" and len(parts) > 1:
            names = [n for n in (self.one(p) for p in parts) if n != "NOISE"]
            if names and all(names):
                return names
        if whole:
            return [whole]
        if len(parts) > 1:
            names = [self.one(p) for p in parts]
            names = [n for n in names if n != "NOISE"]
            if names and all(names):
                return names
        return None


# -------------------------------------------------------------- setlists ---
def load_shows(year):
    data = yaml.safe_load((ROOT / "data" / f"{year}.yaml").read_text())
    shows = []
    for date, s in data.items():
        sets = [x for x in s[":sets"] if x.get(":songs")]
        if str(date) in SOUNDCHECK_FIRST:  # gdshowsdb lists that night's soundcheck as its Set 1
            sets = sets[1:]
        out_sets = []
        for i, st in enumerate(sets):
            is_encore = len(sets) >= 2 and i == len(sets) - 1 and len(st[":songs"]) <= 3
            label = "Encore" if is_encore else f"Set {i + 1}"
            out_sets.append({"label": label, "songs": [
                {"name": sg[":name"], "segue": bool(sg[":segued"])} for sg in st[":songs"]]})
        shows.append({
            "date": str(date).replace("/", "-"),
            "venue": s.get(":venue"), "city": s.get(":city"), "state": s.get(":state"),
            "sets": out_sets,
        })
    shows.sort(key=lambda x: x["date"])
    return shows


def flat_songs(show):
    return [sg["name"] for st in show["sets"] for sg in st["songs"]]


# ----------------------------------------------------- recording choice ---
def is_soundboard(doc):
    ident = doc["identifier"].lower()
    src = " ".join(doc.get("source") if isinstance(doc.get("source"), list) else [doc.get("source") or ""]).lower()
    if "mtx" in ident or "matrix" in ident or "matrix" in src:
        return False
    return "sbd" in ident or "soundboard" in src or re.search(r"\bsbd\b", src) is not None


def _text(doc, *fields):
    out = []
    for f in fields:
        v = doc.get(f)
        out += v if isinstance(v, list) else [v or ""]
    return " ".join(str(x) for x in out).lower()


def rec_kind(doc):
    """'sbd' (soundboard), 'mtx' (matrix: soundboard mixed with audience) or 'aud' (audience)."""
    ident = doc["identifier"].lower()
    src = _text(doc, "source", "lineage")
    if re.search(r"mtx|matrix|sbd-aud|aud-sbd|sbd\+aud|aud\+sbd", ident) or "matrix" in src:
        return "mtx"
    tokens = set(re.split(r"[.\-_ ]+", ident))
    if "aud" in tokens and "sbd" not in tokens:
        return "aud"   # the identifier says audience, whatever the notes claim
    if "composite" in src and "audience" in src and ("soundboard" in src or "sbd" in src):
        return "mtx"
    return "sbd" if is_soundboard(doc) else "aud"


def is_miller(doc):
    """Charlie Miller's transfers (identifier or credits mention him)."""
    return "miller" in doc["identifier"].lower() or "charlie miller" in _text(doc, "source", "lineage", "taper", "transferer")


KIND_ORDER = {"sbd": 0, "mtx": 1, "aud": 2}


def is_betty(doc):
    """Betty Cantor-Jackson's soundboards and matrices (owner, Dec 29: "these sound amazing"): only where the identifier,
    taper, source or lineage names her, so the app never claims one it can't back up ("not Betty" notes don't count)."""
    t = " ".join([doc["identifier"].lower(), _text(doc, "taper", "source", "lineage")])
    return bool(re.search(r"betty|cantor", t)) and not re.search(r"not (a )?betty|non-?betty", t)


def top_tier(doc):
    """Betty and Charlie Miller transfers, as equals (owner, Dec 29: Miller often worked from Betty's reels)."""
    return is_betty(doc) or is_miller(doc)


def listener_score(doc):
    """Listener stars, pulled toward 4.0 when there are few reviews: a tie or too few reviews keeps the Miller."""
    r, n = float(doc.get("avg_rating") or 0), int(doc.get("num_reviews") or 0)
    return (4.0 * 5 + r * n) / (5 + n)


def sound_rank(doc):
    """0 Betty/Miller soundboard, 1 other soundboard or a Betty/Miller matrix, 2 other matrix, 3 audience."""
    k = rec_kind(doc)
    if k == "aud":
        return 3
    return (0 if k == "sbd" else 1) + (0 if top_tier(doc) else 1)


def grade(doc, kind):
    """Sound quality tier for the app: 'sbd' (soundboard or matrix), 'aud' (an audience tape
    listeners rate well) or 'rough' (other audience tapes). Listener ratings on the Archive
    are the only quality signal available without hearing the tape."""
    if kind != "aud":
        return "sbd"
    rating = float(doc.get("avg_rating") or 0)
    reviews = int(doc.get("num_reviews") or 0)
    return "aud" if (rating >= 4.0 and reviews >= 2) or is_miller(doc) else "rough"


def aud_score(doc):
    """Rank audience tapes: ratings (pulled toward 3.5 when there are few reviews), then plays."""
    r, n = float(doc.get("avg_rating") or 0), int(doc.get("num_reviews") or 0)
    return (3.5 * 3 + r * n) / (3 + n)


def candidates(date):
    """Recordings in preference order (owner, Dec 29): Betty boards first, then Miller soundboards, the better rated by
    listeners first; then other soundboards and Betty/Miller matrices; other matrices; audience
    tapes last, best rated first. Then the most played."""
    docs = search_recordings(date)
    docs = [d for d in docs if d["identifier"].lower().startswith(("gd", "gratefuldead"))] or docs
    def key(d):
        rank = sound_rank(d)
        if rank == 3:  # audience tapes as before: Miller's transfers first, then the best rated
            return (rank, not is_miller(d), round(-aud_score(d), 1), -(d.get("downloads") or 0))
        # Betty a bit above Miller (owner, Dec 29: "even or a bit more"; then "add the 27 Betty board nights"): her labelled
        # boards first, then by listener score; a night keeps a Miller only where no Betty board covers its songs
        quality = -round(listener_score(d), 2) if top_tier(d) else 0
        return (rank, not is_betty(d), quality, not is_miller(d), -(d.get("downloads") or 0))
    return sorted(docs, key=key)


def track_no(f):
    t = str(f.get("track") or "")
    m = re.match(r"\d+", t)
    return int(m.group()) if m else None


def parse_len(v):
    if v is None:
        return None
    v = str(v)
    if ":" in v:
        p = [float(x) for x in v.split(":")]
        return round(p[0] * 60 + p[1]) if len(p) == 2 else round(p[0] * 3600 + p[1] * 60 + p[2])
    try:
        return round(float(v))
    except ValueError:
        return None


TAIL_PIECES = {"Drums", "Space", "Jam", "Sunshine Daydream"}


def match_recording(setlist, files, namer):
    """Align MP3 tracks to the setlist in order (best monotonic alignment).

    Returns (tracks, covered_positions, notes). Each track is
    {"f": [file, ...], "len": seconds, "pos": [setlist positions]}; a song split over a
    tape flip ('Drums //', '// Drums') becomes one track with two files.
    """
    files = sorted(files, key=lambda f: f["name"])
    items, notes, intro = [], [], []
    for f in files:
        title = f.get("title") or ""
        if re.search(r"\bfiller\b", title, re.I):
            break  # bonus material from other shows follows
        names = namer.track(title)
        if names is None:
            notes.append(f"unknown track `{f['name']}` titled {title!r}")
            # kept as a blank: it can still fill a single gap between two matched songs (below)
            items.append({"files": [f], "names": [], "opts": [], "title": title, "blank": True})
            continue
        if names == ["NOISE"]:
            if not items:
                intro.append(f)  # tuning, crowd or an introduction before the first song: the start of the show
            continue
        # continuation of the previous song across a tape flip
        if items and items[-1]["names"] and len(names) == 1 and items[-1]["names"][-1] == names[0] and (
                title.strip().startswith("//") or items[-1]["title"].rstrip(" >-").endswith("//")):
            items[-1]["files"].append(f)
            continue
        opts = [names]
        trimmed = [n for n in names if n not in ("Drums", "Space")]
        if trimmed and trimmed != names:
            opts.append(trimmed)  # setlists often leave out a Drums/Space that the tape includes
        if names == [WRS_PRE, WRS_ONE]:
            # the whole suite in one track: with Let It Grow inside it, or a setlist that names only part of it
            opts += [[WRS_PRE, WRS_ONE, WRS_LIG], [WRS_ONE, WRS_LIG], [WRS_ONE], [WRS_PRE]]
        items.append({"files": [f], "names": names, "opts": opts, "title": title})

    n, m = len(items), len(setlist)
    best = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n - 1, -1, -1):
        for j in range(m - 1, -1, -1):
            v = max(best[i + 1][j], best[i][j + 1])
            for o in items[i]["opts"]:
                if setlist[j:j + len(o)] == o:
                    v = max(v, len(o) + best[i + 1][j + len(o)])
            best[i][j] = v
    tracks, covered, i, j = [], set(), 0, 0
    last_used = -2
    while i < n and j < m:
        done = False
        for o in items[i]["opts"]:
            if setlist[j:j + len(o)] == o and best[i][j] == len(o) + best[i + 1][j + len(o)]:
                fs = items[i]["files"]
                lens = [parse_len(f.get("length")) for f in fs]
                tracks.append({"f": [f["name"] for f in fs],
                               "len": sum(lens) if all(lens) else None,
                               "pos": list(range(j, j + len(o))), "_item": i})
                covered.update(range(j, j + len(o)))
                last_used = i
                i, j, done = i + 1, j + len(o), True
                break
        if done:
            continue
        if best[i][j] == best[i + 1][j]:
            if last_used == i - 1 and items[i]["names"] and set(items[i]["names"]) <= TAIL_PIECES:
                # an unlisted jam (or Sunshine Daydream) right after a song: keep it with that song
                tracks[-1]["f"] += [f["name"] for f in items[i]["files"]]
                tracks[-1]["len"] = None if tracks[-1]["len"] is None else (
                    tracks[-1]["len"] + sum(parse_len(f.get("length")) or 0 for f in items[i]["files"]))
                tracks[-1]["extra"] = tracks[-1].get("extra", []) + items[i]["names"]
                last_used = i
                i += 1
                continue
            if not items[i].get("blank"):
                notes.append(f"track `{items[i]['files'][0]['name']}` ({items[i]['title']!r}) not used")
            i += 1
        else:
            j += 1
    # A mislabelled track ('tmp', './-') sitting exactly where one song is missing, between the
    # songs just before and after it, is that song.
    by_item = {t["_item"]: k for k, t in enumerate(tracks)}
    for b, it in enumerate(items):
        if not it.get("blank") or (b - 1) not in by_item or (b + 1) not in by_item:
            continue
        if norm(it["title"]).strip(" >-/") in NOT_BY_POSITION:
            continue  # a different song (or a jam) that the setlist doesn't name: never stand it in for another
        prev, nxt = tracks[by_item[b - 1]], tracks[by_item[b + 1]]
        gap = prev["pos"][-1] + 1
        if nxt["pos"][0] == gap + 1 and gap not in covered and not prev.get("extra"):
            lens = [parse_len(f.get("length")) for f in it["files"]]
            tracks.append({"f": [f["name"] for f in it["files"]], "len": sum(lens) if all(lens) else None,
                           "pos": [gap], "_item": b})
            covered.add(gap)
            notes.append(f"track `{it['files'][0]['name']}` ({it['title']!r}) taken as {setlist[gap]}, by position")
    tracks.sort(key=lambda t: t["pos"][0])
    for t in tracks:
        t.pop("_item", None)
    missing = [setlist[k] for k in range(m) if k not in covered]
    if missing:
        notes.append("no audio for: " + ", ".join(missing))
    # the tape's own opening (crowd, tuning, an announcement), kept only when the show's first song follows it
    lead = []
    if tracks and tracks[0]["pos"][0] == 0 and all(parse_len(f.get("length")) for f in intro):
        lead = [{"f": f["name"], "len": parse_len(f.get("length"))} for f in intro]
    return tracks, covered, notes, lead


def second_tape(show, rec, sbd):
    """Two-tape nights (owner, Dec 23): `rec`, the night's chosen recording, is an audience tape and `sbd` = (doc, tracks)
    a soundboard holding part of the night. Each stretch the soundboard has whole takes its tracks (tagged with their own
    id, kind and grade), the rest stays on the audience tape. A stretch is a segue run (never split between tapes: owner,
    "never break segues"), widened so that no track of either tape crosses its edges. Returns the songs moved."""
    sets = [sg["segue"] and i < len(st["songs"]) - 1 for st in show["sets"] for i, sg in enumerate(st["songs"])]
    n = len(sets)
    joined = list(sets)
    doc, tracks = sbd
    for t in rec["tracks"] + tracks:
        for a, b in zip(sorted(t["pos"]), sorted(t["pos"])[1:]):
            for q in range(a, b):
                joined[q] = True
    units, start = [], 0
    for p in range(n):
        if not joined[p]:
            units.append((start, p))
            start = p + 1
    at = {p: t for t in tracks for p in t["pos"]}
    kind = rec_kind(doc)
    moved, keep, add = [], [], []
    for a, b in units:
        span = set(range(a, b + 1))
        if not all(p in at and set(at[p]["pos"]) <= span for p in span):
            continue
        moved += sorted(span)
        for t in {id(at[p]): at[p] for p in span}.values():
            add.append({**t, "id": doc["identifier"], "kind": kind, "grade": "sbd"})
    if not moved:
        return []
    rec["tracks"] = sorted([t for t in rec["tracks"] if not set(t["pos"]) & set(moved)] + add, key=lambda t: t["pos"][0])
    return moved


def best_soundboard(show, namer):
    """The soundboard (or matrix) recording of a night that has audio for the most songs, as (doc, tracks), or None."""
    setlist = flat_songs(show)
    best = None
    for doc in candidates(show["date"]):
        if rec_kind(doc) not in ("sbd", "mtx"):
            continue
        tracks, covered, _, _ = match_recording(setlist, item_files(doc["identifier"]), namer)
        if covered and (best is None or len(covered) > best[2]):
            best = (doc, tracks, len(covered))
    return best and best[:2]


def build_year(year):
    shows = load_shows(year)
    canon = sorted({n for s in shows for n in flat_songs(s)})
    namer = Namer(set(canon))
    report = [f"# Match report {year}", ""]
    for show in shows:
        setlist = flat_songs(show)
        best = None
        tried = []
        for n, doc in enumerate(candidates(show["date"])[:MAX_SEARCH]):
            if n >= MAX_CANDIDATES and best and best["coverage"] >= 0.75:
                break
            files = item_files(doc["identifier"])
            tracks, covered, notes, intro = match_recording(setlist, files, namer)
            cov = len(covered) / len(setlist)
            tried.append((doc["identifier"], cov))
            kind = rec_kind(doc)
            cand = {"id": doc["identifier"], "sbd": kind == "sbd", "kind": kind, "miller": is_miller(doc), "betty": is_betty(doc),
                    "grade": grade(doc, kind), "tracks": tracks, "coverage": cov, "notes": notes, "intro": intro}
            if best is None or cov > best["coverage"] + 1e-9:
                best = cand
            if cov >= GOOD_COVERAGE:
                best = cand
                break
        line = f"## {show['date']} {show['venue']}, {show['city']}"
        report.append(line)
        if best is None or best["coverage"] == 0:
            report.append("**No usable recording.** Tried: " + ", ".join(f"{i} ({c:.0%})" for i, c in tried))
            show["rec"] = None
        else:
            report.append(f"Using `{best['id']}` ({best['kind'].upper()}{', Miller' if best['miller'] else ''}, quality: {best['grade']}), "
                          f"audio for {best['coverage']:.0%} of {len(setlist)} songs")
            report += [f"- {n}" for n in best["notes"]]
            show["rec"] = {"id": best["id"], "sbd": best["sbd"], "kind": best["kind"], "miller": best["miller"],
                           "betty": best["betty"], "grade": best["grade"],
                           "tracks": best["tracks"]}
            if best["intro"]:
                show["rec"]["intro"] = best["intro"]
                report.append("- opening before the first song: " + ", ".join(f"`{x['f']}` ({x['len']:.0f} s)" for x in best["intro"]))
            if best["grade"] != "sbd":
                sb = best_soundboard(show, namer)
                moved = sb and second_tape(show, show["rec"], sb)
                if moved:
                    report.append(f"- soundboard `{sb[0]['identifier']}` for {len(moved)} songs: "
                                  + ", ".join(setlist[p] for p in moved))
        report.append("")
        print(f"{show['date']}: {best['id'] if best else '-'} {best['coverage'] if best else 0:.0%}", file=sys.stderr)
    if namer.fuzzy_used:
        report.append("## Fuzzy name matches (check these)")
        report += [f"- {k!r} → {v}" for k, v in sorted(namer.fuzzy_used.items())]
    (ROOT / "data" / f"match-report-{year}.md").write_text("\n".join(report) + "\n")
    (OUT / f"era-{year}.json").write_text(json.dumps({"era": year, "shows": shows}, separators=(",", ":")))
    full = sum(1 for s in shows if s["rec"] and all(
        any(i in t["pos"] for t in s["rec"]["tracks"]) for i in range(len(flat_songs(s)))))
    print(f"{year}: {len(shows)} shows, {sum(1 for s in shows if s['rec'])} with audio, {full} complete")


if __name__ == "__main__":
    for y in sys.argv[1:] or ["1977", "1978"]:
        build_year(y)
