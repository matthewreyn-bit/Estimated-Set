"""How much listeners return to each night, for Wish Set's default pick (owner, Dec 21: the night already marked
should be a "best of" version, without calling it that).

The Archive keeps no per-song reviews, so a night's score is the play count of all its recordings together
(downloads, from the Archive's search API). Writes public/data/loved.json: {"1977-05-08": 123456, ...}.
Run: python3 scripts/fetch_loved.py 1972 1973 1974 1977 1978 1989 1990
"""
import json
import re
import sys
import urllib.parse
import urllib.request

OUT = 'public/data/loved.json'


def year_counts(year):
    q = urllib.parse.urlencode([('q', f'collection:GratefulDead AND year:{year}'), ('fl[]', 'identifier'),
                                ('fl[]', 'downloads'), ('fl[]', 'date'), ('rows', '5000'), ('output', 'json')])
    with urllib.request.urlopen(f'https://archive.org/advancedsearch.php?{q}', timeout=120) as r:
        docs = json.load(r)['response']['docs']
    out = {}
    for d in docs:
        date = (d.get('date') or '')[:10]
        if not re.fullmatch(r'\d{4}-\d\d-\d\d', date):
            m = re.search(r'(\d\d)-(\d\d)-(\d\d)', d['identifier'])
            if not m:
                continue
            date = f'19{m[1]}-{m[2]}-{m[3]}'
        if not date.startswith(str(year)):
            continue
        out[date] = out.get(date, 0) + int(d.get('downloads') or 0)
    return out


def main(years):
    try:
        with open(OUT) as f:
            loved = json.load(f)
    except FileNotFoundError:
        loved = {}
    for y in years:
        c = year_counts(y)
        loved = {k: v for k, v in loved.items() if not k.startswith(str(y))}
        loved.update(c)
        print(y, len(c), 'nights; most played:', sorted(c, key=c.get, reverse=True)[:3])
    with open(OUT, 'w') as f:
        json.dump(dict(sorted(loved.items())), f, separators=(',', ':'))


if __name__ == '__main__':
    main(sys.argv[1:])
