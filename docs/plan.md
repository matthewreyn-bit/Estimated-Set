# Ghost Setlist: Phase 1 plan

## Data found

**Setlists: gdshowsdb (github.com/jefmsmit/gdshowsdb, YAML, open licence)**
- 1977: 60 shows. 1978: 81 shows. Every show has songs in order, set breaks and the encore as its own set.
- Every show has segue marks (`segued: true` means "> next song"). Not one show in either year is missing them.
- Venue, city and state are included, so each track can show its source.
- Example, Colgate 11/4/77:
  `Bertha > Good Lovin'` · Brown Eyed Women · … · `Playing In The Band > Eyes Of The World > Estimated Prophet > The Other One > Drums > Iko Iko > Stella Blue > Playing In The Band` · encore Johnny B. Goode
- Feasibility check of rules 3–4: of the multi-song segue runs, 78 of 152 (1977) and 157 of 244 (1978) were played in full on another night of the same year. The rest fall back to the longest run some other night played (rule 4), as the brief expects.
- Songs played only once in the era (they fall under rule 8 and use the template's own version): 7 in 1977 (for example Alhambra and China Cat Sunflower) and 9 in 1978 (for example Morning Dew and Comes A Time).

**Audio: Internet Archive, GratefulDead collection**
- Checked on 11/4/77: 11 recordings (4 soundboards, audience tapes and one matrix). The most-played soundboard (`gd77-11-04.sbd.unknown.2595.sbeok.shnf`, 148k downloads) has streamable MP3s with a song title on each track, and they match the gdshowsdb setlist in order.
- Problems seen right away: spelling (`Playin' In The Band` vs `Playing In The Band`, `Samson and Delilah`), `Tuning` tracks, and **filler from other shows** at the end of the recording (Sleigh Ride, Peggy-O, Cumberland Blues…). Matching has to follow the setlist in order and stop after the encore, or the app would play songs from the wrong night.
- The plan is a build-time script that, for each of the 141 dates:
  1. finds all recordings (advancedsearch, `collection:GratefulDead AND date:…`),
  2. picks a soundboard first, then the most-downloaded audience recording,
  3. reads the item's track list and maps each track title to a standard song name (see below),
  4. writes `audio-index.json` with date → identifier → [song, file, track #, duration].

## Song-name matching (the risky part)
- One alias table maps variants to the standard name: strips `->`, `>`, `(1)`, disc/track prefixes, case and punctuation, and adds nicknames (Scarlet → Scarlet Begonias, PITB → Playing In The Band, GDTRFB, etc.).
- Tracks with two songs (`Help On The Way > Slipknot!`) map to an ordered list. The player plays that file once for both songs.
- The track list is checked against the gdshowsdb setlist for that night. Any night where they disagree goes in a mismatch report, and we fix it by hand before it is used. That keeps wrong songs out.

## The app (Phase 1)
- A static web app with no server, for phone browsers (vanilla JS + Vite). It ships `setlists-1977.json`, `setlists-1978.json` and `audio-index.json`.
- Audio streams in the browser straight from `archive.org/download/<id>/<file>` with an HTML5 `<audio>` element. The app only streams and offers no downloads.
- A `buildGhostShow(templateDate, era, rng)` module follows section 3 exactly, rules 1–8, with unit tests for each rule (segue runs, longest-run fallback, avoiding the previous night, Drums from the same night as the song before, reprise sandwiches, labelled template fallback).
- Screens: **Tonight** (template, preview, Play, Reshuffle, Mystery switch, era, Surprise me), **Now playing** (source line, "segue kept" note, controls, full setlist where you tap a song to jump), **Mystery** (hidden template, guesses, Reveal, automatic reveal at the encore).
- Look: #1F4FA3 / #0F1D3D / #D42A2A / white, with Righteous and Inter fonts. No band logos or marks.

## Done when
A full rebuilt show plays from start to finish with correct songs and sources, checked against the mismatch report for every night used.

## Needed from you
1. ~~Allow archive.org~~ (done).
2. The existing prototype and design mockups. The brief says to start from them, but they weren't attached.
