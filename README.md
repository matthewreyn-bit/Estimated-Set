# Estimated Setlist

Same show. Different nights. Phase 1 of the build brief: a phone-friendly web app that rebuilds a real
1977 or 1978 setlist with every song taken from a different night of that year. The songs stream from the
Internet Archive.

**Try it:** https://matthewreyn-bit.github.io/Estimated-Set/ · **Picking up the work?** Read [`CLAUDE.md`](CLAUDE.md).

![Tonight](docs/screenshots/1-tonight.png)

## Run it

```bash
npm install
npm run dev        # http://localhost:5173, and on your phone at the Network address it prints
```

```bash
npm test           # song-picking rules + every 1977/1978 show rebuilt and checked
npm run build      # static site in dist/; upload it to any static host (GitHub Pages, Netlify…)
```

## How it's put together

| Part | File |
| --- | --- |
| Song-picking rules 1–8 (brief section 3) | `src/engine.js` |
| Tests, one or more per rule, plus all real shows | `test/engine.test.js` |
| Screens: Tonight, Now playing, Mystery, Shows, Saved | `src/main.js`, `src/style.css` |
| Player (two decks, crossfades) and seamless streaming | `src/player.js`, `src/mse.js` |
| Setlists + matched recordings | `public/data/era-1977.json`, `era-1978.json` |
| Data builder | `scripts/build_data.py` |
| What matched and what didn't, show by show | `data/match-report-1977.md`, `-1978.md` |

### Data

- **Setlists** come from [gdshowsdb](https://github.com/jefmsmit/gdshowsdb) (MIT licence): 60 shows from 1977 and 81 from 1978, with segue marks.
- **Recordings:** for each night, the builder tries soundboards first (Charlie Miller's transfers, then most played), then matrix mixes, then audience tapes (best rated). It keeps the first recording whose MP3 track list covers at least 90% of the setlist.
- **Best sound (on by default):** songs come from soundboard nights; an audience tape is used only when no soundboard night has the song.
- **Playback:** song openings load in the background for fast skips; crossfades between nights and tape levels are evened out through Web Audio where the browser allows.
- **Matching track names** (the risky part): titles are cleaned up ("Playin' In The Band >", "Scarlet", "E: U.S. Blues"…) and matched through an alias table. Then they are lined up against that night's setlist in order. Tuning tracks, stories and filler from other shows are ignored. A song split across a tape flip is played as one. Drums or Space that the setlist leaves out stays attached to the song before it.
- **Result:** 98% of setlist songs have audio (1210/1233 in 1977, 1546/1584 in 1978). Only 11/11/78 (a TV studio appearance) has no usable recording, so it can't be chosen and its songs are never picked.
- **Rebuild the data:** `npm run data`. It needs `pip install pyyaml` and network access to archive.org. Responses are cached in `data/cache/`.

### Decisions made where the brief was open

- A night counts for rule 3 if it played the songs back to back in one set. Nights that played them as a real segue are preferred.
- A song is only taken from a night where it has its own track. If "Help On The Way > Slipknot!" is one file, that night can't supply Help On The Way alone.
- The app opens in Mystery mode, with sources hidden. "Lift the curtain" reveals the show.
- Mystery mode hides the template's name. It also hides the dates of "own" versions, which would give the answer away.
- The 1972–74, 1989–90 and "Any era" chips from the mockup are shown but marked *soon*.
- Where each song came from is hidden by default, to keep the illusion of one show. A "Show sources" button on Tonight and Now playing (or a switch in the About screen) shows them again.
- Playback is seamless: songs that follow each other on the same tape (segues) are streamed as one continuous track, with the MP3 padding cut using each file's LAME header (`src/mse.js`). A change of night gets a 2-second crossfade (a straight gapless cut on iPhone and iPad). If a browser can't stream that way, the app falls back to two alternating players.
- The opening song starts loading as soon as a show appears, so Play starts right away. A spinner shows while a song loads from the Internet Archive.
- With sources on, each song shows its venue and city, and Now playing links to that night's full recording on the Internet Archive.
- Saved rebuilds are kept in the browser (localStorage) on that device.

## Not affiliated

Estimated Setlist is an independent fan project. It uses no band logos or artwork, and it only streams, never downloads.
