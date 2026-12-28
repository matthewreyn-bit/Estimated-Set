"""How much listeners return to each night, for Wish Set's default pick (owner, Dec 21: the night already marked
should be a "best of" version, without calling it that).

The Archive keeps no per-song reviews, so a night's score is the play count of all its recordings together
(downloads, from the Archive's search API). Writes public/data/loved.json: {"1977-05-08": 123456, ...}.
Also listener ratings (owner, Dec 28: find highly rated nights that aren't heavily played): public/data/rated.json
{"1977-05-08": [4.8, 120], ...}, the night's average star rating over all its recordings (weighted by number of
reviews) and the number of reviews.
Run: python3 scripts/fetch_loved.py 1972 1973 1974 1975 1976 1977 1978 1979
"""
import json
import re
import sys
import urllib.parse
import urllib.request

OUT = 'public/data/loved.json'
RATED = 'public/data/rated.json'


def year_counts(year):
    q = urllib.parse.urlencode([('q', f'collection:GratefulDead AND year:{year}'), ('fl[]', 'identifier'),
                                ('fl[]', 'downloads'), ('fl[]', 'date'), ('fl[]', 'avg_rating'), ('fl[]', 'num_reviews'),
                                ('rows', '5000'), ('output', 'json')])
    with urllib.request.urlopen(f'https://archive.org/advancedsearch.php?{q}', timeout=120) as r:
        docs = json.load(r)['response']['docs']
    out = {}
    stars = {}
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
        n = int(d.get('num_reviews') or 0)
        if n and d.get('avg_rating'):
            s, k = stars.get(date, (0.0, 0))
            stars[date] = (s + float(d['avg_rating']) * n, k + n)
    return out, {k: [round(s / n, 2), n] for k, (s, n) in stars.items()}


def main(years):
    try:
        with open(OUT) as f:
            loved = json.load(f)
    except FileNotFoundError:
        loved = {}
    try:
        with open(RATED) as f:
            rated = json.load(f)
    except FileNotFoundError:
        rated = {}
    for y in years:
        c, st = year_counts(y)
        loved = {k: v for k, v in loved.items() if not k.startswith(str(y))}
        loved.update(c)
        rated = {k: v for k, v in rated.items() if not k.startswith(str(y))}
        rated.update(st)
        print(y, len(c), 'nights; most played:', sorted(c, key=c.get, reverse=True)[:3], '| rated:', len(st))
    with open(OUT, 'w') as f:
        json.dump(dict(sorted(loved.items())), f, separators=(',', ':'))
    with open(RATED, 'w') as f:
        json.dump(dict(sorted(rated.items())), f, separators=(',', ':'))


if __name__ == '__main__':
    main(sys.argv[1:])
