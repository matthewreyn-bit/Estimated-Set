# Estimated Setlist: start here

A phone-friendly web app that plays a real Grateful Dead setlist (1972–74, 1977, 1978 or 1989–90) in order, with every
song taken from a different night of the same year. Audio streams from the Internet Archive.

- **Live site:** https://matthewreyn-bit.github.io/Estimated-Set/
- **Product brief:** `docs/brief.md`. Section 3 (song-picking rules) must be followed exactly.
- **Original Phase 1 plan and data findings:** `docs/plan.md`
- **The person you're working with** owns the product: they approve the direction and test on their phone.
  They are not a developer. Explain in plain words, keep them in the decision seat, and give them clear
  click-by-click steps whenever they have to do something on GitHub.

## Where things stand (updated 2026-12-21)

**Phase 1 is done and deployed.** Next is **Phase 2: polish and test** (see the brief, section 7).

Done:
- Setlists for 1977 (60 shows) and 1978 (81 shows) with segues, from gdshowsdb.
- Each night matched to one Internet Archive recording: soundboard first (Charlie Miller's transfers, then most played), then matrix, then audience (Miller, then best rated). A mislabelled track ('tmp') sitting exactly where one song is missing is used for that song.
  98% of setlist songs have audio. Only 11/11/78 has none.
- Rules 1–8 in `src/engine.js`, with tests (`npm test`, 22 passing).
- Screens: Tonight, Now playing, Mystery mode, Shows (choose a show), Saved, and the About sheet.
- **Song sources are hidden by default** (the owner's request, so the show feels like one night). The
  "Show sources" button (Tonight card and the Now playing setlist header) or the switch in the About (gear) screen turns them back on: dates, venues, the
  "Segue kept" notes and the "rebuilt from N nights" counts. It is stored per device in localStorage.
  Testers need it on to report wrong songs.
- **Defaults:** Mystery mode on ("Lift the curtain" reveals the show), sources hidden, Best sound on, Enhanced playback on
  everywhere, iPhones included (owner, Dec 20; it had been off on Apple's engine). A phone where someone moved the
  switch keeps its own choice (`estimated-setlist:enhanced`).
- **Best sound** (owner's request, a deliberate addition to rules 3 and 5): each recording has a `grade`
  (`sbd` = soundboard or matrix, `aud` = audience tape rated 4+ by listeners or a Miller transfer, `rough`).
  The engine picks at random among nights of the best grade that has the song, so audience tapes are used only
  when no soundboard night has it (about 2–3% of songs instead of 11–18%). Switch in the About screen.
- **Playback quality** (`src/prefetch.js`): the first ~384 KB of every song in the queue is fetched in the
  background (2 at a time) so skips start from memory; a 256 KB sample from 45% into each tape's first
  song is decoded to measure its level. When streaming works, both decks go through Web Audio: one gain does
  the 2 s crossfade (this is what makes crossfades work on iPhone) and one evens out tape levels (±6 dB,
  75% of the difference, never past the peak). If the Web Audio route plays silence for 3 s, the player
  drops it and remembers that for the device (`estimated-setlist:no-webaudio` in localStorage).
  **Media Source streaming does not work on iPhone Safari** (owner's log, Dec 18: data appended, "buffered
  0 s" after 10 s), so `useMse` is off on Apple's engine: iPhones always play plain elements, and segues
  there join with a straight cut 0.06 s early. Enhanced playback on iPhone now means plain elements loaded
  with CORS (`crossOrigin`) and routed through Web Audio (crossfades + levels); awaiting the owner's test.
  Earlier: **on the owner's iPhone enhanced playback stopped songs from playing at all** (Dec 18, cause not pinned down: either
  streaming single songs through ManagedMediaSource or the Web Audio route). So "Enhanced playback" (all of
  the above) is now off by default on Apple's engine (`appleWebKit()` in player.js) and on elsewhere; there
  iPhones play exactly as before (plain playback, streaming only for segue runs, straight cuts between
  nights). A switch in the About screen overrides it per device. A 10 s watchdog falls back from a stalled
  stream to plain playback, and the About screen has a copyable playback log: ask the owner for it.
- **Keep segues together** (owner's choice, Dec 19, a deliberate change to rule 4): when no other night
  played a whole segue run (e.g. Playing in the Band > The Wheel, only on 2/26/77), the run comes whole from
  the original night (`templateRun` in engine.js, labelled "Segue kept"). Cost: about 27% of songs come from
  the original night (up to 56–70% in a few shows) instead of under 1%; broken segues drop from 26–38% to
  about 4%. Switch in the About screen (`estimated-setlist:keep-segues`), on by default.
- **False 'ended' on iPhone** (owner's log, Dec 19): right after a hand-over, the new song can report
  'ended' at 0.0 of 0.0 s. `onEnded` treats an end in the first 5 s as false unless the track is known to be
  1–15 s long: it carries on if the length is known, otherwise loads the song afresh once (`reload`,
  `retried`), and moves on if it happens again (never loops). A plain song that doesn't start in 10 s also
  gets one fresh load, then is skipped. Lengths under 1 s are ignored (`bound`). If iPhone pauses the song
  within 2 s of the app going to the background, the player tries to carry on; app switches are logged.
- **Track trims** (owner's request: tracks often run on with tuning/crowd and the first bars of the next
  song): `scripts/analyze_trims.py` decodes the first 45 s and last 150 s of every track and labels each
  0.5 s as music / applause / quiet (loudness vs the part's 90th percentile, plus spectral flatness). It
  writes `public/data/trims-YYYY.json` (`in`: tuning to skip at the start, `cut`: seconds to drop before
  the end) and `data/trim-report-YYYY.md` (a bar per part for review). It needs the Archive's audio hosts,
  so it runs in GitHub Actions (`.github/workflows/trims.yml`, run by hand; results go to the `trims`
  branch, then get merged). The player applies them only where the show changes nights (`inFor`/`cutFor`
  in player.js), never inside a run from one tape. Tests: `python3 test/test_trims.py` (synthetic audio).
  **Results merged Dec 19** (run of the `trims` workflow): 1977 has 719 suggested cuts (median 31 s) and 224
  skips (median 11 s); 1978 has 895 cuts (median 41 s) and 190 skips. Some cuts are 2+ minutes, likely soft
  song endings mistaken for leftover tape, so `main.js` only uses skips up to 20 s and cuts up to 60 s
  (`MAX_TRIM_IN`, `MAX_TRIM_CUT`). Owner, Dec 19: 5/5/77 Peggy-O ends ~8:20 of 10:15 with the next song starting on the same track, which the first rule refused (too much music after the gap). Added the next-song rule (`LONG_GAP`, `END_SLACK`) and a `gap` field; the app now skips up to 45 s and takes a cut over 60 s when `gap` >= 20 s. Re-run merged Dec 19: 1977 745 cuts (715 used), 1978 912 (875 used); Peggy-O 5/5/77 now cut 133.5 s (gap 39.5 s).
- **One audio element on iPhone plain playback** (owner's log, Dec 19: Peggy-O > Looks Like Rain skipped). Every
  song started from a preloaded second element ('ready 4') reported 'ended' at 0.0 of 0.0 s, and its reload
  stalled; every song loaded fresh ('ready 0') played. So with Enhanced off on Apple (`oneDeck()` in player.js)
  nothing is preloaded into the standby deck: the next song loads into the same element at the cut or the end.
  Cost: a load gap (0.2-5 s seen) between songs, segues included. A reload now adds `?retry=` to the URL so the
  phone asks the Archive afresh. The same holds with Enhanced on (owner's test, Dec 19: the preloaded element
  false-ended there too, then the page crashed 30 s later; cause of the crash unknown), so `oneDeck()` is
  every Apple non-MSE case.
- **Bridging song changes on iPhone** (`src/bridge.js`, Enhanced playback on; owner's choice, Dec 19): ~90 s
  before a change, the next song's opening (30 s from where it starts) is fetched and decoded into memory.
  At the change it plays through Web Audio (2 s blend between nights, sample-scheduled join on the same tape)
  while the one element loads the rest muted, 2.5 s ahead. The element is lined up with the bridge by
  cross-correlating what each plays (`locate`, two 32768-sample analysers), nudged with playbackRate
  (`catchUp`, 0.5-2x, muted), then takes over with a 0.4 s blend. Log lines: "opening ready in memory",
  "next song: blend, from memory", "handed over from memory (lined up: -2452 > 9 > 0 ms)". If the element
  isn't playing when the opening runs out, the song loads plainly from that point. Tested in Chromium with
  an iPhone user agent; awaiting the owner's iPhone test. Enhanced is on by default everywhere since Dec 20.
- **Tapping a song in the setlist** (owner, Dec 19: "huge lags"): only the next song's opening was in memory, so a
  tapped song further on waited 2-9 s for the Archive. With Enhanced on, iPhones now also keep the first ~15 s
  (384 KB) of every song in the queue (prefetch.js, `opening: useMse || oneDeck()`), and `jumpFromMemory` decodes
  the tapped song's opening and blends to it at once ("tapped song's opening decoded from memory in N ms"), then the
  element takes over as with a bridge. Tested with a 2.5 s fake Archive delay: 0.1 s to start. With Enhanced off
  there is still a load wait.
  Owner's log, Dec 19 (4th, from before that fix): after leaving the app the page often reloaded on return, even
  mid-song (iPhone ending the page in the background?), and decoded openings were 51 s for a 30 s bridge. Now
  `decodeOpening` keeps at most 32 s (20 s for a tapped song), and the log marks a normal close ("page closed",
  pagehide) so the next load can say "(the last page was ended by the phone, not closed...)".
  Owner's log, Dec 19 (5th): taps started from memory in ~55 ms, but every hand-over was "not lined up in time"
  (stall > -2531 > stall > 1298 > stall > 1431): each playbackRate change made the element stall, and the 1.2 s blend
  of two copies 1-2.5 s apart sounded like "replays the same section 2-3 times". `align` no longer touches the speed:
  an element ahead is paused for exactly that long (pick-up time learned as `comp`), one behind jumps 1.2 s past
  the bridge first; it waits 0.8 s after each move (analyser window). Unaligned hand-overs switch in 0.15 s.
  Tested (Chromium): -2429 > hold > -37 > hold > -14 ms. The mini player says "??/??/?? · the mystery night", not "?".
  Owner's log, Dec 19 (6th): still "not lined up in time" (-531 > hold 491 > -777 > hold 737 > 635: each pause landed
  the element 0.5-1.4 s off), plus a garbled start when the rest of a song wasn't ready. **So there is no hand-over any
  more (Dec 20): with Enhanced on, iPhone songs play from memory start to finish.** While a song plays, the next ~25 s
  of its file are fetched (Range requests, 640 KB, each overlapping the last by 128 KB), decoded, located in the end of
  the previous piece by matching the sound (`join` in player.js, `locate`), and joined on the same sample with a 10 ms
  blend. The audio element only loops a second of silence, muted (`keepAlive`), so the phone still treats the page as
  playing (lock screen, background). Same-tape songs still join exactly at the end (no blend); nights blend 2 s.
  Log lines: "the rest of the song is streaming into memory (joined on the same sample, match 1.00)"; if a piece fails,
  the song loads plainly when memory runs out. Pausing, seeking or a resumed show still play plainly from the element
  (a load wait) until the next song change. Tested in Chromium (iPhone user agent, fake MP3 tapes, output recorded and
  followed through the source files): 70 s across two joins with no repeat or skip; 5 night changes; a same-tape join
  exact to the sample.
  **First song from memory too** (Dec 20, overnight check asked by the owner): Play (or a first tap on a song) used to
  wait 2-9 s for the Archive even though that song's opening was already in memory (`jumpFromMemory` refused while
  nothing had played). Now the first song starts from memory too: the silent keep-alive starts inside the tap (so the
  phone lets the element play), the audio engine is awaited, then the opening blends in ("first song's opening decoded
  from memory in 70 ms"). `tick` lets `bridgeTick` run while `cur` is still -1 (it sets the current song). Falls back
  to a plain load when the opening isn't in memory yet (Play the instant the app opens). Tested (iPhone user agent,
  fake live tapes, 3-4 s fake Archive delay, every song file a unique sound followed sample by sample through the
  output): Play after 10 s starts in 0.25 s (was 4.5 s); night changes blend about 1 s with no gap; a same-tape change
  joins exactly; a song tapped mid-show starts from memory in 70 ms; pause and resume carry on at the same spot (resume
  still loads plainly, 0.1-1.1 s); no jumps or repeats in any run.
  A song from the original night (kind `own`) is labelled "tonight · date", not "· own" (owner, Dec 19; "tonight" first since Dec 21 so the date lines up with the other rows, and "reprise · date" likewise).
- **Pick up where you left off** (owner's request, Dec 19): the song and second playing are saved every 5 s,
  on song change and when the app goes to the background (`estimated-setlist:position`, tied to the show's
  template + seed). Tapping the song you're on in a setlist (paused, or the saved one) carries on instead of
  restarting it (owner, Dec 19). On reopening the same show, that song shows as current and Play carries on 2 s before
  that point (`state.resume`, `player.play(i, f, at)`), opening on Now playing. Cleared at the end of the show or on a new show.
- **The whole original night** (owner's request, Dec 19: "a listening companion... make it easy to get to the
  original shows upon discovery"; meant to complement Relisten, not copy it). No extra button (owner: no clutter):
  when the show isn't a mystery, the date + venue are links (`.night-link`, dotted underline + ›): the Tonight card
  title and the Now playing header open the template's whole night at the same setlist position; the song's own
  "from <date> · venue" line (sources shown) opens that song's night at that song, tagged. The Shows tab has an
  "Original" button per show. `originalShow()` in
  engine.js builds a show-shaped object (`original: true`, every song 'own' from its tape, in order), so the
  player treats it as one recording (no trims inside, segues/joins as recorded). The mix you came from is kept in
  `state.mix` (with your place) and "Back to your mix" returns to it; the song you came from is tagged "The version
  you heard in your mix" (`state.fromPos`). "Rebuild" turns the night into a mix. Small links to Relisten and the
  Archive appear only in this mode. The Relisten link opens relisten.net/embed/grateful-dead/YYYY/MM/DD, the show's
  player page: with Relisten's iPhone app installed, a plain relisten.net link opened the app on its home screen, not the
  show (owner, Dec 21, even with the app closed), and its link rules leave /embed/ to the browser (see the site's
  apple-app-site-association). A forwarding page tried first (`public/relisten.html`) did nothing inside the full-screen
  app; it now only offers the link and a way back, for older copies. sw.js only answers navigations to the app's page. Mystery: hearing a non-mystery night keeps the mystery; hearing the mystery
  night itself reveals it. On iPhone with Enhanced off, songs of a whole night still have a load gap between them;
  with Enhanced on they are bridged (joins). Owner, Dec 19: the blend Peggy-O > Looks Like Rain was clean on
  iPhone, but a change inside a whole night sounded abrupt (no log sent). Changes since: one level per stretch of
  the same recording (`runStart`/`levelOf`: per-song levels made the volume jump between tracks of one tape), the
  next song's opening is fetched 3 s into each song (not only in the last 90 s, so a seek near the end still finds
  it ready), joins switch with 10 ms ramps, and the whole-night screen always shows date, venue and city.
  The owner's rule: songs that follow each other on one recording get no transition at all.
  Owner's log, Dec 19 (2nd): (a) a bridge handed over 1.25 s out of step (trace -198 > ? > 137 > ? > 1251): the
  element stalled while being lined up. `align` now measures only while the element really plays, needs two
  readings within 12 ms, keeps trying while the opening lasts, and blends 1.2 s if it never lines up.
  (b) A resumed song didn't start in 10 s twice, so it was skipped; the plain watchdog now waits 15 s.
  (c) "Web Audio route silent: dropped" was a false alarm (silence timer carried across songs): reset per load,
  only counts real playback, never remembered on Apple. (d) "Hear the whole night" now opens the night at the same
  song: if it is playing, `player.adopt()` swaps in the night's setlist and the element just keeps playing (same
  file); paused, it starts at the same second; "Back to your mix" does the same in reverse.
- **Waiting on the Archive** (owner's request, Dec 19): while a song loads, Now playing shows a line of
  between-tunes stage patter (`BANTER` in main.js, rotating every 5 s, fades in after 0.6 s so quick loads don't
  flash) over "Waiting on the Internet Archive to send the tape"; the mini player says "Waiting on the Internet
  Archive…". The lines are written for the app in the spirit of the band's banter, not attributed quotes (the
  first, "We're trying to get everything exactly perfect…", is the owner's favourite). Keep it that way: no
  invented quotes credited to band members.
- **Owner's 3rd test, Dec 19:** the log showed a "Web Audio route silent: dropped" from the old code had been
  stored on the phone, so every later session played plainly (no bridging: Peggy-O > Cassidy cut roughly after
  a 5 s load, gaps inside whole nights). On Apple the stored flag is now ignored and cleared. Skips: Next (or
  tapping the next song) starts it from memory when its opening is ready (`skipFromMemory`, 0.3 s blend) instead
  of waiting 2-9 s for the Archive. Whole night: a gold band on Now playing ("The original night · one tape,
  start to finish") with a visible "Back to the mystery show" / "Back to your Estimated Setlist" button (the old
  dark button was invisible on the blue). The owner asked that the word "mix" not appear in the app. Banter: 7
  lines, a new one every 15 s, the "exactly perfect" line first each day.
- **Opening animation** (owner's design, Dec 19; `src/opening.js`): the icon's scene (written by
  `scripts/make_icon.py` as `src/opening-scene.svg`, without the venue names), the shafts reach out from the door,
  song titles (the 30 most played of 1977-78, in Limelight like the icon's venue names; owner's pick over Shrikhand) stream back to back along every shaft at the icon's angles, speeding
  up and growing as they fly out (exponential distance, size with distance, each title spaced by its measured
  length, so they never touch), then a dawn of the icon's pinks and peaches rises from just above the horizon and turns white (owner, Dec 19), and the app fades in (~4.6 s). A tap skips it,
  Reduce Motion gets a short fade, and it is skipped after the app's own reloads (update, Enhanced switch:
  `estimated-setlist:skip-opening` in sessionStorage). The app loads underneath meanwhile. Owner, Dec 19: it "starts and
  then crashes into the setlist page": the update check reloaded an old saved copy mid-animation (and skipped the
  opening after). Then the opening held a still first frame for the check (up to 1.5 s); owner: "pauses too long on the
  static image... seems like 2 different opening graphics". Now it starts at once (styles inline, so nothing shows
  before the stylesheet), `playOpening()` returns a promise that resolves at full white, and an update found on
  opening reloads then (the new page skips the opening).
  Owner, Dec 19: "it goes white, then the still image, then the animation": the blank page (white) and then the
  stylesheet's sky showed before the code ran. `index.html` now has an inline navy background and a `#pre` cover
  (the opening's first colour), removed when the opening starts (or by main.js when it's skipped); it hides itself
  after 8 s if the code never runs. Owner then: "it should just start from the static image and then animate":
  vite.config.js (`opening-still`) puts the scene into `#pre` (shafts lit at 0.6, no titles), so the still is the
  first paint; `playOpening` takes that very svg over (no fade-in, shafts already out) and the titles start at 0.75 s.
  Any white before that is Safari's empty tab while the page itself downloads.
  Owner, later: still "starts with white and then jarringly goes to the animation... could the app title be on
  black while the animation loads". Now the first paint is "Estimated Setlist" in Limelight on black (`#pre` in
  index.html; vite.config.js `opening-title` embeds the Limelight woff2 as base64, `order: 'pre'`, so it needs no
  download), and playOpening keeps the title on top while the scene fades in under it (0.7 s, shafts already lit).
  The scene is no longer in the page itself. The title then stays alone on black 1.2 s more (`TITLE_HOLD`, owner).
  Owner, Dec 21: "the title still jumps on the black page". Two causes found and fixed: (1) the first frame laid the title out
  in a stand-in font (180 px wide, then 248 px in Limelight); the title is now hidden until `document.fonts.load` says
  Limelight is ready (`html.font-ok`, 800 ms fallback). (2) From the Home Screen the phone settles the full-screen app's
  height at launch, and a title centred on the page's height moves with it; there (`html.app`: `navigator.standalone` or
  display-mode standalone) the title is fixed at the screen's own centre (`--pre-mid` = half of screen height) and
  opening.js leaves it there. Tested: one position from first paint through the opening, with the page height changed
  800 > 844 px mid-title.
  The title then fades in (owner, same day; a CSS animation with `backwards` fill, so the opening's own inline fade-out
  isn't slowed). First 0.7 s at once: the owner didn't see it (likely hidden by the launch flash from the Home Screen), so
  now 1.2 s starting 0.35 s after the page shows; `TITLE_HOLD` 2.6 s (it stays fully lit about 1 s), and the black fades
  slowly into the scene as the title fades out (`T_SCENE` 0.7 > 1.8 s; owner: "make the black fade into the animation").
- **Opens without waiting for the internet** (owner, Dec 19): `public/sw.js`, a service worker registered in main.js
  (not in dev). It keeps the app's own files only (never the Archive's audio): the page from the kept copy at once
  and refreshed in the background (with the new build's /assets/ fetched too, so it opens offline next time);
  /assets/ cache-first; data/*.json from the copy, refreshed; version.json always from the network. The update
  reload (`?v=<build>`) takes the page from the network first, and only then are old builds' files let go (never
  while an older page may still need them: a first version broke exactly so in testing). Tested: opens offline in
  ~0.1 s; an old kept copy finds the new build and reloads into it. If something about updates ever looks stuck,
  bump `CACHE` in sw.js. Year data is asked for with `?v=<build>` (loadEra): when the kept copy came from another build,
  sw.js takes it from the network first and drops the old copy, so a data fix lands on the first open after an update
  (owner, Dec 21: a fixed song stayed struck out until a second open).
- **Show card as a tape box label** (owner's pick, Dec 19, of card catalog / concert ticket / tape box label;
  replaced the tape strips): `.card.label` in style.css, double red and blue rules, a navy "RECORDING · REEL 1 OF
  3 · 7½ IPS · STEREO" strip, typewritten eyebrow and place (Courier Prime, OFL, `--type`), dotted lines.
  The Now playing setlist panel matches it (`.sheet.label`, "TAPE LOG · SIDE A" strip). (Dec 20, later: the strips are gone from the tape log, see below.) The card's buttons (Lift the curtain,
  Play / Back to the show, Reshuffle, Show sources) are typewritten too (owner's pick over Josefin); they share a row
  when they fit and stack full width on narrower phones.
  Now playing matches (owner, Dec 19): the header ("Playing a mystery show" / "1977 · can you name it?" or the night link), the red Mystery pill and "SET 2 · SONG 14 OF 22" are typewritten too.
  The header is one banner line ("Playing a mystery show · 1977 · can you name it?") that always scrolls as a ticker
  (owner, Dec 19: "instead of 2 lines, can that scroll", then "not animated" when it fit on a wide phone; `.tick.always`,
  `tickers()` in main.js, timed from the page clock so re-renders don't restart it; none with Reduce Motion).
  **One lettering system** (owner, Dec 19: "check for other typeface inconsistencies"): Limelight for page titles
  (incl. the Mystery page), Josefin Sans for song and show names, the typewriter for every button, label and small
  detail (tabs, chips, guesses, set labels, times, dates in Shows, mini player line), Inter for sentences. The
  Mystery page setlist is the tape log (`.card.label.log`), its fine print is white bold typewriter (was too light
  on the sunset); the About (gear) sheet is the liner notes (`.sheet-modal.label`, double rules). Owner's pick C, Dec 21: its strip is the
  show card's plain navy rays (no words), the onion-arch lattice is behind it too, the title "About Estimated Setlist" is
  Limelight on one line with the ✕ (23 px; 20 px up to 389 px wide, 17 px up to 340: at 375 px 23 px pushed the ✕ under it, Dec 21), and all the rest is typewritten (fine print smaller and grey). It opens with an introduction (two paragraphs in Josefin, centred navy, `.intro`) set off by a dotted rule with a red diamond (`.intro-rule`; owner's pick B, Dec 21); the sections below are "Foretell the night" (no "Prophecy not guaranteed" since Dec 21) and "Why Estimated?", then the same dotted rule with the red diamond before the settings (owner, Dec 21). The sheet fills the screen on the same paper, with nothing of the page behind it (owner, Dec 21).
  With sources shown in a mystery, songs from the mystery night read a red "?" in the dates column (was "??/??/??"),
  with a key "? = the mystery night" above the dates on Now playing and the Mystery page (`srcKey()`; owner, Dec 19). The
  "Tap a song to play it" hint was removed (tapping a song is standard in music apps).
  Taglines (Tonight, Shows, Saved), the Reshuffle and Mystery mode notes, the "Waiting on the Internet Archive" line
  and the song's "from …" line are in the strip's typeface, Josefin Sans 600 in normal capitals (owner's pick B, Dec 19).
  The opening waits up to 0.6 s for the titles' typeface before measuring them (spacing depends on it).
- **Encore curtain** (owner's design, Dec 20; `src/curtain.js`, `.cw-*` in style.css): when the mystery is revealed
  (automatically at the encore, or by "Lift the curtain"), a red velvet curtain with a gold fringe reads "Encore" (or
  "Curtain up"), rises over an Art Deco wallpaper made from the icon (gold piping on the app's blues), flashes to white,
  then shows the night's date, venue and city in Limelight gold on a stepped-corner card, with the guess verdict. The
  music keeps playing; the button ("Back to the encore" / "Back to the music") closes it. A tap skips to the card;
  Reduce Motion goes straight to it. Replaced the old encore toast.
  The velvet has a very fine gold damask pressed in (owner, Dec 21: "very subtle... conform to the billows", must still
  read as a red curtain; then "more linear and more vertical... wrap better around the folds"): `damaskUrl()` in curtain.js, a 56x72 px
  tile (made denser on request): eight fine vertical pinstripes per fold, a tall narrow double-lined diamond trellis, a tall slim stepped flame (one inside another, on a
  short base) in each diamond, and a small long diamond where the trellis lines cross, all drawn in
  the cloth's flat coordinates and laid onto each 56 px fold with x = 28 (1 - cos(pi u)), so it squeezes into the dark
  valleys and spreads on the lit crest; `.cw-velvet::after` at 0.42 opacity with a mask that fades it out in the valleys.
  Wallpaper redone (owner, Dec 21). First a lattice of gold fire circles over pressed fans and arches (built, then
  replaced the same day: "more elegant, less gold... the blue background and the sky's colours... a more linear version
  of the flame"). Now version 1 of three linear mockups, after a black-and-pink Art Deco picture the owner sent: a fan
  arcade in fine 1 px lines on the blue sky (`arcade()`, 60x90 tile): rows of half-circle fans with rays, a stepped
  straight-line flame standing in each (`linearFlame`), a V of lines under each fan narrowing to the next row's fan,
  every other row shifted half a fan; every fan drawn in the 8 neighbouring tiles too so nothing is cut at the seams.
  Lines shade pale pink > salmon > mauve > blue-grey (`cw-dusk`, repeats per row). The light drifting up after the
  curtain (`.cw-sweep`) is unchanged (owner likes it). The night's card keeps its gold colour; its date and venue are in Poiret One (OFL,
  `@fontsource/poiret-one`, latin 400 only; owner, Dec 21: Limelight was "too fat and thick", picked of Poiret One / Italiana /
  thin Josefin), loaded ahead 3 s after start (`document.fonts.load` in main.js) so the reveal never shows a stand-in. `tile()` (the old icon
  tile) stays only for `reliefUrl`.
  **A right guess** (owner's pick B of three, Dec 21): the card turns gold with fine rays pressed in from its centre (like
  the original night band), navy embossed date and venue, a red "YOU GOT IT!", and a burst of wide gold rays flares out
  behind it over the wallpaper as the card appears (`win` in playCurtain, `.cw-card.win`, `.cw-burst`), then turns slowly
  (owner, Dec 21: one turn per 80 s, CSS `rotate`, none with Reduce Motion). The burst is a fixed 1800 px square so it
  reaches as far on a full-size iPhone as in the picked mockup (sized by vmax it filled the whole screen). A wrong guess or no
  guess keeps the navy card.
  **Bottom band** (owner, Dec 21): on the night's card (right guess or not), two gold lines over a blue band at the bottom
  of the screen mirror the valance at the top (`.cw-floor`, safe area included); it fades in with the card, so the rising
  curtain has only the top band.
- **Relief wallpaper on every blue background** (owner, Dec 20): the sky gradient had been hidden since the opening's
  inline black on html/body (negative z-index layers paint under a body background); now the page colour is on html
  and body is transparent (style.css). Over the sky, on every screen, one psychedelic picture made from the encore wallpaper's elements (`src/psych.js`,
  `psychUrl()`, `--relief`, `body::after`, sized to cover, anchored at the bottom): stepped flame outlines rippling out
  from the open door ring after ring, shafts of light swirling out from it, the water warping below. Not a repeating
  tile (owner: "a more psychedelic pattern that is NOT based on a tessellation"). Relief only: shadow + faint lit edge,
  every line the same strength, no fade (owner: "darker, no fade within the pattern"). Tried and rejected on the way:
  an Art Nouveau pattern ("I don't like the flowery pattern") and the wallpaper tile repeated at 132, 56 and 36 px.
  The gold "original night" band has straight rays of light fanning up from below the title, pressed into the gold
  (a repeating conic gradient in style.css; owner: "more linear", citing the "Get Shown the Light" box set, whose
  artwork couldn't be viewed here, so it follows the title's idea, not the artwork); title in typewriter capitals like the set labels (owner, Dec 20; was Limelight 26 px), centred,
  "one tape, start to finish" beneath.
- **Psychedelic mode** (owner's design, Dec 20, mockup 7; `src/trip.js`, `#trip` / `#come-down` in style.css): a secret,
  three quick taps (within 0.7 s) on the song title on Now playing. A circle opens from the door onto a colour-shifting
  sky, mirrored Art Nouveau stems in relief rising bottom to top (their curled tips unfurl and curl again, each on its
  own clock), soft rounded arches flowing out of the rounded door, and a flame layer that adds one stepped outline per
  beat up to 11, then takes one away per beat back down. Everything pulses to the beat: low-frequency energy from
  `player.analyser` (an AnalyserNode on what reaches the speakers, only while the Web Audio route runs), else 120 bpm
  while playing. The scrolling banner (`.np-of`) hides, the song title gets a dark glow, the tape log border glows.
  "✕ Come down" (always shown while it's on, above the mini player when that shows) or the same three taps shrink it
  back into the door. Never remembered: reopening gives the normal look. Reduce Motion: a still version.
- **1972–74** (owner, Dec 20: "both grouped eras", 1972–74 first; "same year as the setlist"): `ERAS` entries can
  have `years`; the group chip only chooses the year (`pickYear`, weighted by nights with a recording), and every
  show is built from its own year's nights exactly like 1977. `state.eraKey` is always a single year; `groupOf`,
  `yearsOf`, `eraLabel()` (mystery texts say "1972–74", not the year), `showByDate`. Mystery guesses are drawn from
  all years of the group so the dates don't give the year away. Decoy guesses are never nights the show's songs come from (owner, Dec 21: with
  sources shown those dates were listed, so a decoy among them could be crossed off; it happened in 35-77% of shows). The Shows tab lists all three years together.
  Data: 1972 86 shows (94% of songs with audio), 1973 72 (92%), 1974 40 (96%); every show has a recording.
  build_data.py learned the Weather Report Suite (one track usually holds the Prelude and Part 1, sometimes Let It
  Grow: `WRS_*`, extra alignment options) and `NOT_BY_POSITION` (titles that must never fill a gap by position:
  Run For The Roses, God Is Gonna Understand, Nobody's Jam). Trims merged Dec 20 (trims workflow run for 1972 1973
  1974): 1972 339 skips (median 9.5 s) and 1369 cuts (median 30.5 s, 1331 used); 1973 270 / 1087 (1050 used); 1974
  136 / 688 (668 used). 1989–90 have no trims yet.
- **1989–90** (same day, same way): 1989 73 shows (98% of songs with audio), 1990 74 (97%). The matcher now keeps
  "<song> Reprise" setlist names apart from the song (Playing In The Band vs its Reprise had swallowed 25 PITBs),
  plus aliases for The Mighty Quinn and Man Smart, Woman Smarter. Long segue runs mean about 40% of songs come from
  the original night with "Keep segues together" on (vs 27% for 1977).
- **Changing nights like a live tape** (owner, Dec 20: Peggy-O > Jack Straw was smooth "but Jack Straw faded in after
  the song had started... more like a studio album rather than a tape from a live show"; wants "a bit of crowd noise
  between"). player.js `PRE`, `RING_MORE`, `OUT_FADE`, `preroll`, `inDur`, `outDur`: where the analysis found where
  the music starts (`trimIn`), the new song starts 3 s earlier still (about 4 s of crowd before the first note) and
  fades in over that crowd, done 1 s before the first note, so the first note is at full volume; where nothing is
  known it starts at full volume (50 ms ramp). The old song keeps 3 s more applause (within the analysed gap,
  `trimGap`) and fades out over 3 s under the new one. Both the element path (`fading.din/dout`) and the iPhone
  memory path (`startBridge(..., din)`). Tested with fake live tapes (crowd 6 s, tonal music 20 s, applause 8 s,
  trims served, service workers blocked in Playwright or they bypass page.route): every change reads applause about
  2.5 s, crowd about 3.5 s, first note at 0.84-1.3 of normal level, on both paths. Same-tape joins are unchanged.
- **Song + talk track labels** (owner, Dec 21: "And We Bid You Good Night" was struck out on 12/31/78): its track is
  labelled "And We Bid You Good Night > more from Bill Graham.", and "Bill Graham" (now in `NOISE_WORDS`) made the whole
  label noise. `Namer.track` now splits a label that reads as noise and keeps its song parts. Rebuilt every year: only
  three shows changed, all for the better: 12/31/78 now 100% (the song plays), 9/26/72 gains Johnny B. Goode ("26 Miles
  Tuning > Johnny B. Goode"), 10/29/77 Saint Stephen carries the tape's "Drums/Bass" after it (as an extra Drums).
- **The show starts like a real tape** (owner, Dec 21: "never jumping into the song right away, like a studio album"):
  the first song comes from a night where it also opened the show, when one did (`openers` in engine.js, a deliberate
  addition to rules 3 and 5: 80-93% of shows now), and plays from the start of its own track (crowd and tuning from the
  same tape), or from 12 s before the first note where the trims analysis found it (`FIRST_PRE`, `inFor`/`preroll` for
  unit 0 in player.js), with a soft fade in. Tried and dropped the same day: playing up to 90 s of the tape's separate
  opening tracks first (owner: too much, and the crowd must come from the same track as the song, not stitched on).
  The data still lists those tracks (`rec.intro`, [{f, len}], build_data.py, in the match reports).
  **Tape tuning** (owner, Dec 21: "Yes add tape tuning"): when the first song is its tape's first song, the tape has its
  tuning on a track of its own and the song's track has under 5 s before the first note, the show starts on the last 15 s
  of that tuning track and runs straight into the song (`withTuning` in main.js prepends the file to queue entry 0 with
  `introAt`/`introLen`; not for Same song shows). player.js: the segment is `tail`, `inFor(0)` = `introAt`, a 2.5 s fade
  in, the level comes from the song's file (`levelUrl`). prefetch.js `fetchTail` keeps the file's last 640 KB (suffix
  Range) under `<url>#tail`; Content-Range isn't readable across sites, so `decodeOpening(..., tail)` places it at the
  file's length (from the data) less what decodes, from the first whole frame. Tested with fake tapes (5/3/77, 82 s
  tuning track, and 5/1/77, 16 s): iPhone path from memory ("decoded from memory... (16 s)", then "next song: join, from
  memory", match 1.00), plain first load, and desktop streaming: no silence over 0.15 s. Only where files join with no break
  (`player.joinsFiles`: streaming, or iPhone with Enhanced on); elsewhere (Enhanced off on iPhone: one element, a load
  gap) the show starts on the song as before. Owner, Dec 21: "the priority is always seamless transitions and as close to
  0 drops as possible".
  The trims analysis labels tuning as music, so it can't measure tuning.
  Owner, Dec 21: "make sure first song always starts with crowd noise and tuning". Found: on tapes whose tuning is its own
  track (`rec.intro`), the first song's track almost never has a lead-in (1 of 15 per year with a measured one). `openers`
  now also ranks the opener nights: 5 s or more before the first note per the trims (`era.trims`, main.js loads them) >
  no separate tuning track > tuning split off; and with no opener night, nights with a measured lead-in first. Measured
  over 5 seeds of every show: a measured lead-in went from 16-50% of shows to 67-90%; split-off tuning is 1-5%. Test in
  engine.test.js. Playback checked the same day with fake live tapes (8 s crowd, music, applause, trims served), 150-200 s
  recorded each: iPhone path and desktop path, a mystery show and an original night: first sound after 0.1 s (mystery,
  from memory) or 0.7-1.2 s (an original night tapped on Shows loads plainly), 8 s of crowd before the first note, every
  change from memory (blend between nights, same-sample join on one tape), no silence over 0.15 s anywhere.
- **About 10 s of crowd and tuning between songs** (owner, Dec 21: "some of the gaps are like 30 seconds... say ~10
  seconds", unless it's the original night's own tape): the first analysis labelled tuning as music, so long tuning stayed.
  `.github/workflows/features.yml` (run by hand) records a sound fingerprint per track (32-band loudness every 0.5 s, first
  90 s / last 150 s, plus the separate tuning tracks) to branches `features-YEAR` (artifacts can't be downloaded from a
  cloud session). `scripts/find_tuning.py` (numpy + scikit-learn, run locally after fetching those files into `features/`,
  gitignored) trains a logistic regression on the tuning tracks vs the middles of songs (about 90% right per half second
  on unseen tapes), finds where 10 s of the band playing starts/ends, walks back/forward over soft openings/endings, and
  rewrites `trims-YEAR.json` (keeping old values where it finds nothing). 1972-78: 380-800 starts per year now skip tuning
  (median 6.5-12 s), most track ends found. Player: `MAX_TRIM_IN` 45 > 85, `PRE` 3 > 6 (crowd before the new song's first
  note), `FIRST_PRE` 12 > 10, tape tuning start 15 > 10 s. A song starting well into its file is fetched from there
  (`midStart`/`fetchAt` in prefetch.js, `#at` openings; prepareBridge uses a Range), so it still starts from memory.
  Tested with fake tapes with 40 s of crowd before each song: first song 10 s of crowd, each change ~8 s, all from memory,
  no silence, iPhone and desktop paths. Original nights (one tape) still play exactly as recorded. Not verifiable here by
  ear: a soft song opening may rarely be clipped; ask the owner to report any.
- **Owner's log, Dec 21:** a piece of a song fetched mid-file "didn't decode (null)" on iPhone and the song fell back
  to a plain load (a drop). Pieces now start at the first whole MP3 frame (`fromFrame`: a frame counts only when the
  next two follow where its length says), and a piece that still fails is fetched again from 16 KB earlier (twice)
  before giving up. A song that ends before a tick starts the next one from memory (the phone slows timers in the
  background: the next song loaded plainly, 2.4 s of silence) now starts it from memory in `onEnded`.
  The Update ready button hides while music plays (`body.music-on`): tapping it reloads the page, which stops the music.
  The log's "ended by the phone" lines were mostly false: "app in the background" is often written just after "page
  closed", and the check only looked at the last line (now the last three). An Update ready tap is logged ("Update ready
  tapped: refreshing to..."), and the same update isn't offered again in that session (a stale page right after a
  deploy could otherwise loop). Owner, Dec 21: the app restarted from the title 2-3 times in a row, always with no music.
- **Portrait only** (owner, Dec 21): manifest `"orientation":
  "portrait"` (Android). iPhones can't lock a web app's orientation, so a phone turned sideways (landscape, height up to
  520 px) gets a cover (`#turn` in index.html, style.css): the encore wallpaper's fans in black and greys (`fanGreyUrl()`
  in curtain.js, `--fan-grey`), a black stepped-corner card with silver double rules, "Turn your phone upright" in silver
  Poiret One, under it "and take a step back" (owner, Dec 29, pick D: softer, reads as one sentence; was "(In other words...
  take a step back!)", too harsh; an old stage call, deliberately not credited to anyone), "The music keeps playing". The music carries on underneath.
- Era buttons in time order (owner): one per year since Dec 21 (1972, 1973, 1974, 1975–76 when ready, 1977, 1978); 1989–90 and Any era hidden.
  The "Any era · soon" button is hidden too (owner, Dec 20: `hidden: true` in `ERAS`).
  **1989–90 is off the app for now** (owner, Dec 20, after hearing it has no trims yet): `ready: false, hidden: true`
  in `ERAS`, so no button; the data and tests stay. A phone that last played 1989 opens on 1977. To bring it back:
  run the trims workflow for 1989 1990, merge, then set `ready: true` and drop `hidden`.
- **No white page before the opening** (owner, Dec 20: "the white page before the graphic loads is really
  distracting"): the built page's stylesheet link was render-blocking, so Safari painted nothing (white) until the
  CSS downloaded, and every deploy has a new CSS file. vite.config.js `stylesheet-not-blocking` loads it as
  `media="print"` and switches it on at load; the title on black (#pre, inline styles) paints at once. The
  opening's three CSS rules are inline in index.html; `cssReady()` (opening.js) holds the reveal of the app (opening
  end, or the skip path) until the stylesheet is in. The app's own reloads (update) set `html.skip` from an inline
  head script, so their cover is white (what the opening ended on) and fades off once styled. Tested with the CSS
  held back 3 s: title at 0.3 s, opening normal, app styled when shown.
  Owner, after: "still seeing white on my phone". Two more causes, both on the update path (after every deploy):
  sw.js answered the `?v=` update reload only after downloading every new asset one after another (white tab all that
  time); now the page is handed over at once and its files are kept in `waitUntil` (`keepFiles`). And the update
  reload came at the end of the opening (white): now, found while the title is still alone on black (within 1 s of the
  opening starting, `TITLE_ONLY_MS`, the usual case), it reloads at once and the new page plays the opening from the
  same black title; only a late find waits for the white and skips the opening. Tested (Chromium, service worker on,
  slow assets): black from 0 to 2.3 s through the reload, then the opening; no blank white.
  Owner, then: from the link in Safari there's no white, but from the Home Screen icon there is ("none of the other
  apps on my phone have this"): the icon opens as a web app, whose launch screen is white unless the page names a
  launch picture for that exact screen. `scripts/make_splash.cjs` renders the title on black for 14 iPhone screen
  sizes into `public/splash/` and prints the `apple-touch-startup-image` links in index.html; status bar
  `black-translucent`; manifest background black. Needs deleting and re-adding the icon to take effect.
  Owner: still a white flash, shorter ("more jarring"). Added `apple-mobile-web-app-capable` (the icon already opened
  full screen, per their screenshots; launch pictures may need it) and `color-scheme: dark` in index.html (meta + inline
  html rule), so the web view is painted black, not white, before the page draws; style.css sets `color-scheme: light`
  back on html, so the app looks as before. An update found after the title phase no longer reloads at all (it was a
  white cover): the service worker has already kept the new version for the next open.
  Owner: now only a white flash before the black title (the launch screen itself). Manifest `display` set to
  `standalone` (it opened full screen already) so the launch screen can use `background_color` #000. Note: since late
  updates no longer reload, the first open after a deploy can still be the old version; open twice to test.
  Still white from the icon, never from the link: iOS seems to ignore the launch settings for web apps. **Owner's
  choice (option B): keep full screen, accept the brief launch flash.** (Option A, Safari with no flash, was pushed and
  reverted.) Android/Chrome: `standalone` installs as an app with a splash from the manifest (black background + icon).
  Owner, after re-adding: a split-second Safari address bar after the flash. That was the update reload (a deploy had
  just gone out); a reload in a full-screen web app shows the bar. Opened from the icon (`navigator.standalone` /
  `display-mode: standalone`), the app never reloads for an update now: the next open gets it (open twice to test).
  But from the icon the iPhone usually resumes the page it kept in the background, so an update could take days to
  arrive (owner: a fix "still" missing). Now a found update (from the icon, found late, or while music plays) shows
  an "Update ready · tap to refresh" button (`updateButton`, `#update-ready`; at the top, safe area + 30 px: at + 10 px the
  owner found it blurred under the iPhone's status bar, Dec 20; they preferred the top to the bottom; since Dec 21 a navy pill
  with white typewriter "UPDATE READY" over "tap to refresh", like Done comparing (owner's pick B: gold is kept for special tapes and
  moments; it was the gold band before)); a tap reloads skipping the
  opening and keeps your place. The check also runs whenever the app comes back to the screen. The About sheet shows
  "Version of <date, time>" (from `__BUILD__`) so we can tell which version the owner has.
- **Blue bar at launch** (owner, Dec 20: opened from the new icon, a blue bar popped up at the bottom over the black
  title, then went): likely the phone tinting a bar with `theme-color` (navy). index.html now says black (`#theme`) and
  main.js switches it to the navy 0.6 s after the opening ends (or once styled when it's skipped). Owner: still there. Second likely cause: the page colour (html, `--deep` blue) shows at any edge the page doesn't cover
  yet while the phone settles the full-screen app; it now stays black until the app shows (`html:not(.shown)` in
  index.html, class added with the theme switch). Owner, after deleting and re-adding the icon: gone (that test had the
  black theme colour; the black page colour went out a minute later as extra cover).
- **Tape log without strips** (owner, Dec 20: "not sure the retro tape log banners fit in any more"; after mockups of
  blue ray banners, picked plain red set labels, and dropped "The setlist" heading as redundant): no navy strip on top
  of the Now playing setlist or the Mystery page's tape log, no "Side B" strip; each set's name ("Set 1", "Set 2",
  "Encore") is centred red typewriter capitals, letter-spaced (Josefin first, then the typewriter to match the buttons and About page), over a dotted blue line (end of style.css). The show card's
  navy strip lost its "RECORDING · REEL 1 OF 3" words later the same day (owner): now fine rays like the original night
  band, smaller (owner's pick A, navy, over a brighter blue).
  On Now playing the first set's name shares the top row with Show sources (left / right), the dotted line runs under
  both, and the mystery key ("? = the mystery night") sits just under it on the right, over the dates (owner's pick B:
  the button had covered the key, and the top had too much room). `setlistGroups(rowFn, { skipFirstLabel })`. Set 2 and
  the encore line up on the left too (owner), and so do the Mystery page's.
  The show card (Tonight) does the same (owner, Dec 20: "Lift the curtain" should sit where Show sources does): a
  "Set 1" row with the dotted line, collapsed or expanded, and on its right "Lift the curtain" in a mystery (Show sources
  then stays by the "+ N more" link) or Show sources once revealed (`.card-head`, `tonightView`). Lift the curtain there is a red outline on white (owner's pick C
  of navy, red, red outline, plain outline).
  The mystery key ("? = the mystery night", sources shown) sits just under that row on the right on all three: show
  card, Now playing and the Mystery page (which also got the Set 1 row; its key used to sit above Set 1). Owner, Dec 20.
- **Onion-arch lattice on the white labels** (owner's pick A of five, Dec 20: "a very subtle, dense geometric art nouveau
  pattern... very small, very subtle"): `.card.label, .sheet.label` in style.css, a 12x16 px tile of interlocking ogee
  arches with a dot in each, navy at 11% alpha, 0.6 px lines. Show card, Mystery page tape log and Now playing setlist;
  not the About sheet.
- **Carved flames in the opening** (owner, Dec 20: the opening "looking flat"; after a first set of embossed patterns
  felt cluttered, picked G of the subtler set): `CARVING` in make_icon.py (opening scene only, not the icon), two soft
  contour lines inside the outer flame (scaled 0.86, 0.72 from the door's foot) and one inside the inner flame (0.82),
  each a faint shadow below and lit edge above, clipped to its flame and kept out of the doorway. Not reflected in the water.
- **Door as a glowing frame** (owner, Dec 20, mockup version 2): the door and knob are gone; the gold frame holds a round
  glow, white in the middle to pink at the edges (`doorglow` in make_icon.py, icon and opening). In the opening the
  titles are drawn over the scene and come out of the doorway: they start at the glow's centre (y 630) and fade in as
  they pass the frame (opacity from r 55 to 135 in opening.js), instead of appearing from behind the door.
- **Opening framing on tall screens** (owner, Dec 21: the picture was "cropped on the left and right... a lot closer than
  before", since the icon opens full screen and the square scene zoomed to the taller height): opening.js `fit()` shows at
  least `VIEW_W` (640) of the scene's 1024 width, with all the extra height going to the sky (bottom stays at the sea's
  1024). make_icon.py extends the opening scene (not the icon): navy beyond the square, more stars overhead, the sky clip
  for shafts and titles reaching up. On a tall screen the dawn grows taller so it still warms the top. Title and white unchanged.
- **Heart beside the song title** on Now playing (owner's pick A of three, Dec 21: heart and gear were crowded, stacked in
  the top-right corner): `.np-title-row`, `.np-heart` (salmon filled when saved); the gear stays alone top right.
  **The heart saves the song, "Save show" saves the show** (owner, Dec 21: the heart beside a song saving the whole show was
  confusing). Songs: `state.savedSongs` (`ghost-setlist:saved-songs`: date, srcPos, name, venue, place, mystery, template,
  seed); toast "Saved X · the version from <date>" (date only with sources shown or in a whole night; "from the mystery
  night" for an own song in a mystery). Tapping a saved song plays its whole night from that song (`playOriginal`).
  Shows: "Save show" on the show card next to Reshuffle (`.save-show`, reads "Saved" when on). The Saved tab has Shows and
  Songs lists. A mystery saved before it's revealed reads "Mystery show · 1977 / not yet revealed", and a song from the
  mystery night "the mystery night · not yet revealed", until revealed (`revealSaved`/`revealSongs`, from `reveal()`,
  hearing its whole night, or opening that saved song); a show saved knowing the night opens revealed.
- **Same song, 3 nights** (owner, Dec 21; Saved tab only, wording C of three): each hearted song has a "Same song,
  3 nights" button that opens a tape-log card ("<song> across <year>"): the hearted version plus two other nights of
  that year where the song has its own track, best sound tier first, one from the earliest third of the year and one
  from the latest (`versionNights` in engine.js). Tap a night to start there, "Play all three" plays them in a row,
  "New nights" picks again (picks kept in memory per song, not stored). It plays like a whole night (`versionsShow`:
  `original: true, versions: true`, `isVersions()`): gold band "Same song, 3 nights", "Back to…" returns to your show,
  each setlist row shows its night, no Rebuild or Save show. A mystery song's own night reads "The mystery night / not
  yet revealed" on the card; playing it reveals it. Relisten/Archive links now follow the song playing (`src.date`).
  A song in a segue run comes with its whole run (owner, Dec 21: Scarlet > Fire, Help > Slip > Franklin's): `segueRun` in
  engine.js (Drums and Space end a run), the other nights must play the same run back to back with segues; the setlist
  groups each night under its date. Gold banners (original night, 3 nights, Update ready) are in Josefin, the
  song-title lettering (owner, Dec 21); the Back button stays typewritten.
- **Across the years** (owner, Dec 21: built, then taken out the same day, "clutters the screen too much"; the switch is
  gone from the card, `yearNights` and the code paths for `versionsSpan === 'years'` remain): the Same song card had a switch, "In 1977" / "Across the
  years": the hearted version plus one night from each of three other years (`yearNights` in engine.js, best sound,
  same segue run), "Play all four", band "Same song, across the years". A run only some years played gives fewer nights
  (a note says so: e.g. Estimated Prophet > Eyes, 6/8/77, only 1978 has it).
- **Typing in search boxes** (owner, Dec 21: the iPhone number keyboard took one digit, then went back to letters):
  every keystroke redrew the whole page, box included. Now only the results under the box are redrawn (`refreshPart`;
  `.show-list` on Shows and Songs, `.w-found` on Wish Set).
- **No zoom from search boxes** (owner, Dec 21: after picking songs, Now playing was too big): iPhones zoom the page in
  when typing in a box under 16 px and keep the zoom; `.search` is 16 px (was 14-15), and `go()` blurs a focused input.
- **What next, after comparing** (owner's design, Dec 21; replaced a straight jump back to the show, built minutes before):
  a Same song show (3 nights or Your picks) that ends opens a card styled like the turn-your-phone cover (`afterView`,
  `#overlay.after`, `.after-card`): "That's all three." with Back to <your show> (set · song · where you left off,
  `backToMix({ play: true })`), Three new nights (saved song: `g.saved`, `savedIndex`) or Pick other nights (Your picks:
  `g.picks`, opens that song in the Songs tab), Hear these three again, Find another song. The gold band's (and Tonight
  card's) button reads "Done comparing" while comparing (`backButton()`), and opens the same card any time as "Done
  comparing?" with Keep listening on top; the music plays on underneath (owner: it was hard to get back to the show).
  Reworked the same day (owner's order, Claude's recommended layout): two groups. "Keep comparing": Keep listening (mid
  only), Pick other nights (saved song: three new nights; Your picks: back to that song's list), Find another song. "Or go
  to a show": Back to <your show> (highlighted), One of these complete shows (the compared nights as one-tap dates,
  `.after-date`, each the complete original night from its start via `playOriginal(date, year, 0, pos)`, the compared
  song tagged; the mystery night reads "?" and reveals it), Pick a new original show (opens the Shows tab on that year).
  "Hear these three again" and "A new show" were tried and dropped.
  Streamlined the same day (owner: "complicated"; picked layout B of three): Back to <your show> (red, main), "The complete
  shows" (one row per compared night: date, short venue = first part of the name + city, state, "play ›"; the mystery night
  reads "?" / "The mystery night · reveals it"), "Or start something new": Compare another song (Songs tab), and a Keep
  listening link (mid only). Pick other nights, Create a new mystery show and Pick a new original show left the card (their
  actions `after-new`, `after-other`, `after-mystery`, `after-shows` stay in main.js, unused). Style: the show card's tape
  label (white lattice, red and blue rules, navy ray strip, typewriter buttons) over the app blurred (owner's pick over the
  black-and-white Art Deco, which read like the turn-your-phone cover, a gold card and a navy-and-gold one).
  **Complete shows from the pages** (owner, Dec 21): while comparing, the Now playing source line (date · venue) opens that
  night's complete show (`after-night`), and each night in the setlists (Tonight card, Now playing) ends with a red
  "Complete show of <date> ›" link (`.night-full`, `setlistGroups`; the Tonight card lists every row for 3 or fewer).
  The Tonight card's red button reads "Now playing" while comparing (it only opens that page; "Back to the show" confused
  the owner next to Done comparing), and Done comparing is centred under it.
- **Versions start from memory** (owner, Dec 21: "a gap" with the versions): measured with fake tapes (crowd, music,
  applause, trims) on an iPhone setup, changes between versions blend from memory with no silence, like a normal show;
  the gap was the start: Play all three loaded the first version from the Archive (2-9 s). The card now fetches each
  version's opening ahead (`warmOpenings` in prefetch.js, `warm`/`trackUrl` in main.js; picked nights in the Songs tab
  too), so Play starts in ~0.3 s ("first song's opening decoded from memory"). Still a cut from the song playing, not a blend.
- **Fans behind the title page**: added Dec 21 (the turn cover's grey fans, `.pre-fans`), then taken off the same day (owner:
  red, white and blue should be the main theme; the Art Deco fans made the first screen Deco). The title page is plain
  "Estimated Setlist" in Limelight on black again (black keeps the launch flash short). Also offered and declined: a thin
  red-and-blue double line under the title.
- **Songs tab** (owner, Dec 21, mockup approved; between Shows and Saved, magnifier icon): search titles (empty search
  lists the 25 most played), tap a title for every night it has its own track (`songVersions` in engine.js), year chips,
  tap rows to pick (up to 10), "Play N back to back" (`playPicks`, band "Your picks"; single songs, segues not added).
  These "Same song" shows can mix years: `state.era` is then all ready years merged (`loadAll`, `era: 'mix'`;
  `plainEra()` puts one year back before building a show; boot reloads all years for a stored mix show). Their wording
  comes from `vTitle`/`vSub`/`vNights`/`vSpan` in main.js.
- **Same-tape joins skip MP3 silence** (owner, Dec 21: gaps in the original night though one source): `quietEdge` in
  player.js measures near-digital silence (|x| < 3e-4, at most 80 ms) at the end of the old track and the start of the
  next, and the memory join skips both (log: "same-tape join: N ms of MP3 silence skipped"). Chromium's decoder already
  trims MP3 delay/padding (measured: 0 ms), so this only acts where a decoder doesn't. Other gaps would be fallbacks to
  plain loads ("loading it" lines in the log): ask the owner for the log after a gap.
- **Hung downloads** (owner's log, Dec 21: a song playing from memory waited minutes on one Range request, ran out and
  reloaded with 3-12 s of silence, twice in 15 min): each piece now gets 10 s (+5 s per retry) before it is asked for
  again (`PIECE_WAIT`, AbortController, log "a piece of the song was slow to download... asking again"), and gives up only
  when under 4 s of music is left; `AHEAD` 25 > 45 s. A next song's opening gets 20 s and is asked again up to 3 times
  (`retryOpening`). Tested with a fake Archive that never answers one piece: asked again at 10 s, joined, no gap.
  The same log's plain loads at song ends and page restarts came from versions before Dec 21's fixes (Update taps).
- **Simpler show card** (owner, Dec 21, "very cluttered"; pick B of two, over showing the whole setlist): no Show sources
  button on the Tonight card (it stays on the Now playing setlist and in About), no fine print under Reshuffle, and the red
  button shows only before the show starts ("Play this show"); while a show plays the player bar at the bottom opens Now
  playing, so "Back to the show" (which did only that) is gone. Still three songs and "+ N more". While comparing and
  playing, the empty button row is hidden (`.card-actions[hidden]`).
  Revised the same day (owner): while a show plays the card lists the whole setlist (no "+ N more"); Lift the curtain sits
  beside the title (`.title-row`, the dotted line under both; the title wraps under 380 px); Show sources is back on the Set 1
  row; the "? = the mystery night" key sits at the bottom of the setlist, on the left above "+ N more" (`.card-key`; owner, Dec 21). Lift the curtain and Show sources are
  the same size (138 x 32 px, text centred) and end at the dotted line's edge (measured at 375/390/430 px).
- **Owner, Dec 21:** "the reshuffle button on the mystery show doesn't have the explanation": the note under the buttons is
  back ("Reshuffle keeps this setlist and picks new nights for every song."; "Rebuild plays..." on an original night).
  "New nights" on the Saved tab's Same song card "doesn't work": it ran, but often picked the same nights (always, when a
  song had under 6 nights of the best sound). `versionNights(..., avoid)` now takes the nights just shown and picks others
  first; test in engine.test.js.
- **Lift the curtain moved and asks first** (owner, Dec 21, approved and published): the button sits at
  the bottom of the setlist on the "+ N more songs" / "Show less" line (beside the title it was tapped by accident), and opens
  a half sheet "Lift the curtain now?" (`liftView`, overlay 'lift', `.lift-sheet`: show card paper, red and blue rules on four
  sides) saying the curtain rises on its own at the encore; "Lift the curtain now" (`reveal-now`) or "Not yet" / tap outside.
- **Wish Set** (owner's design, Dec 21; approved and published): the coin right of the year chips on
  Shows (`src/coin.js`, relief in the sky's blue, WISH SET on the rim; 14 px clear of 1978, owner) opens `wishView` (view 'wish', no tab). Year chips
  combine (none = all years); "Add a song": typing a title lists its nights in those years, a date, venue or city after it
  narrows them ("Morning Dew 5/8/77", `wishParse`); "Add <date>" offers the night listeners play most (`loved.json`: the
  Archive's play counts for all of a night's tapes, `scripts/fetch_loved.py`, soundboard weighted first), "Choose one for
  me" leaves it to the app (best sound in the years picked, a new night each play). Marking another night swaps it. Stored
  in `estimated-setlist:wish`. Plays as a Same song show (`versions: true, wish: true`, built by `playWish` through
  `startVersions(..., make)`): songs blend between nights from memory; two songs in a row from one night that segued there
  join as the tape does. A song comes with the songs it segued with that night (owner, Dec 21: Help > Slip > Franklin's,
  Scarlet > Fire; `wishRun`, `segueRun` + `cleanAudio`, Drums/Space end a run; owner chose whole runs, e.g. Scarlet > Fire > Good Lovin', over stopping after the pair), shown on each night's row. Band button "Edit Wish Set", and "Back to the mystery show" / "Back to your Estimated Setlist" when you came from a show (owner, Dec 21; `backToShowButton`, also on the Tonight card, which keeps its buttons while a Wish Set plays); no "what next" card at the end. Shows tagline (owner's pick 2):
  "Tap a night to rebuild it, or the coin to build your Wish Set".
- **Reorder the Wish Set** (owner's pick A of two, Dec 21, over up/down arrows): each song has a dotted handle (⠿) on its
  left; press and drag (pointer events on `.w-grip`, `touch-action: none`): the song lifts (white, blue border, shadow),
  the others slide to make room, a red line shows where it lands, and the page scrolls when the finger nears the top or
  the tab bar. Dropping it saves the order as shown with the song moved, as "My order" (was "As I added them"; an
  arranged order becomes My order). A segue run is one row, so it moves whole. Tested with mouse and touch (iPhone 13).
- **Sets in My order** (owner, Dec 21: "create set 1 and set 2 and put the set break where they like"; then "the user's
  order should be the default despite any real average"): the list has a red dashed "Set break" bar and an "Encore" bar,
  dragged with the same handle as the songs (`myOrder()`, `w.split`, each song's `part` 1/2/3 in `estimated-setlist:wish`;
  the first bar after a drop is the set break). The listener's order is the default: one set, the bars waiting at the
  bottom ("drag up to start set 2", "drag up for an encore") until dragged; after that a song keeps its set, a new one goes
  to the end of set 2, a swapped night keeps its set. Hint: "Your order, your night. Drag ⠿ to move songs, the set break or
  the encore." The four "Arrange my set" buttons are gone from the page (`arrangeBlock` unused; an older set in an arranged
  order turns into My order with those sets, `lineUp`). Under Play, a blue link "How would the boys have played it? ›"
  (`boysBlock`, owner's simplest mockup) opens one line from the real shows (`SET_SIZE`, `setTip()`: "About 10 songs a set
  in 1977, then an encore or two before everybody hit the lot."; several years: "10 to 13 songs a set, ...") and one
  button, "Line it up for me" (`boysLineUp`: the real night that played at least half the songs, else where each song
  usually went in the one year picked or across the years), then a line "Lined up the way the boys might have · Undo"
  (`state.wishUndo`, until the next edit). Plays with Set 1 / Set 2 / Encore labels. Song counts are a suggestion only.
  Tested in Chromium (iPhone size): bar drags, add, the link, Line it up, Undo, labels in the show.
  Then (owner, Dec 21: "simplify... hide them", tappable text, no button): the bars are hidden until "Want a set break and
  encore? ›" under Play is tapped (`setsLink`, `state.setsOpen`; "Hide the set break and encore ⌃" closes them); once the
  set has a break or encore they stay, and the text reads "Take out the set break and encore" (back to one set, order as
  shown). With no break the show is labelled "Your Miracle Set", not "Set 1". Hint without bars: "Drag ⠿ to move a song."
  "Add a song" (label, search box, matches) sits above Play, between the list and Play (owner, Dec 21).
- **Play any song from the Miracle Set page** (owner, Dec 21, mockup approved): each song has a ▶ (`wish-play-at`); the
  song playing is pink with "Now playing" and red sound bars (`wishNow`); "Change night ›" shows under each song (tapping
  the song still opens its nights, as before); hint "Tap ▶ to play a song now; the set carries on from there." While the
  set plays, ▶ jumps to that song like a tap on Now playing (blend from memory, measured 0.00 s of silence), then
  `liveWish` lines the songs after it up with the page; otherwise `playWish(k)` starts the set at that song. The page
  stays put (`startVersions(..., { startItem, stay })`). wishList/ghost items carry `wishK` (the Miracle Set row).
- **Update ready didn't always update** (owner, Dec 21: "I have to close the app"): GitHub Pages keeps the plain page
  for up to 10 minutes after a deploy, and sw.js fetched the update reload as './' (dropping `?v=<build>`), so it could
  get the old page back; then the same update was never offered again that session. Now sw.js fetches the page by its
  `?v=` address (kept under './'), and the same update is offered again after 2 minutes (`updated-to` holds
  `build|time`). Checked with the service worker on: the update reload asks the website for `/?v=<build>`.
- **A server that stops answering** (owner's log, Dec 21, "stuttering, pausing"): pieces of a song hung 4 times (10-15 s
  each), the song fell back to a plain load that stalled 15 s, and twice a fresh request (`?retry=`) then played within
  1 s. Cause: the Archive keeps each file on more than one server; `resolved` kept the first one, so every retry went to
  the server that had stopped answering. Now (player.js `fresh()`): every retry forgets that server and asks archive.org
  afresh; pieces wait 6 s (was 10, +3 s per retry); a next song's opening waits 12 s (was 20) and retries after 2 s (was 5);
  a plain load with nothing at all after 6 s is asked again at once (was 15 s); and a plain song that freezes mid-song
  for 5 s is loaded afresh from the same second (`frozen()`, at most once per 30 s per song). Tested with a fake Archive
  that stops answering (only fresh requests answered): memory path, a hung piece re-asked at 6 s, no silence; plain
  path, a freeze at 42.8 s picked up 0.7 s after the 5 s wait.
- **Long tuning at a song's end, and more of the next tape's crowd** (owner, Dec 21: Cassidy 5/7/77 ran ~3 min of tuning
  into Saint Stephen 5/8/77, which started with almost none of its own crowd). Cassidy had no end trim: its last ~150 s are
  all tuning, so find_tuning saw no band at all in what it measures. `find_tuning.py` now cuts such an end when none of the
  last 150 s sounds like the band and nothing in it is loud for half of any 3 s (`all_tuning`, `loud_spots`; not for
  Drums/Space/jams, `free_form`), but never leaves a song shorter than the length a quarter of its tracks over 1972-78 are
  shorter than, less 10 s (`usual_lengths`, `USUAL_SLACK`: a quiet song like And We Bid You Good Night reads as tuning), and
  never cuts less than before. Also starts made of tuning only. 62 new ends, 76 bigger, 21 new starts; Cassidy 5/7/77 cut
  126 s. Player: the old song keeps 1 s of applause beyond the analysis' 2 s (`RING_MORE` 3 > 1), the new one starts 9 s
  before its first note (`PRE` 6 > 9) and fades in over 1.5 s (was up to 2.5), so most of the ~9-10 s between songs is the
  new tape's own crowd and tuning. Tested with fake tapes, iPhone and desktop paths: 9-10 s between songs, no silence.
  The same log: a retry for a piece of a song got the whole file back (200, not 206), and the song dropped to a plain load
  ("no range support"). Now the body is dropped and the storage server it came from is asked (if it redirected), else the
  Archive is asked afresh twice more before giving up. Tested with a fake retry answering the whole file: joined, no gap.
- **Shuffle replaced the Songs tab** (owner, Dec 21, mockup approved; tabs: Tonight, Playing, Shows, Shuffle, Saved). One
  tap and it plays without end: a real night's running order, every song (segue runs whole) from another night near it in
  time, best sound first, the next tape's own crowd at each change. "Through the years" (1972 > 1978 or 1978 > 1972) moves
  a clock through the nights in date order, a few nights per song (about 120 songs, ~8 hours, per trip), with the running
  orders taken from the same stretch; at the end it turns around. "Or stay in one year" uses one year button's nights. No
  Drums, Rhythm Devils, Space (or Tuning) in Shuffle (owner): a run is split around them, its songs kept. engine.js
  `shuffleOrder` (test in engine.test.js); main.js `shuffleView`/`shuffleStart`/`shuffleCard` (song, heart, big date,
  venue, city, tape type, "Hear this whole night ›", progress, controls, a years line with the clock's place and
  direction, "in the running order of …", "Change direction or year"), `startShuffle` (through `startVersions` like the
  Miracle Set: `versions` + `shuffle`, the show you came from kept in `state.mix`), `extendShuffle` (3 songs before the end
  of what's lined up, the next running order is added under the playing song with `player.adopt`, retried each second
  while it can't swap; after an ended last song it carries straight on). The first running order is picked 6 s after the
  app opens and when the Shuffle page shows (`prepShuffle`), and its first song's opening is fetched from where it will
  start (`warmOpenings` takes `{ url, at }` now), so Start plays from memory. Playing shows the same card; Tonight shows
  "Shuffle is playing" with Open Shuffle and Back to your Estimated Setlist; no player bar under the Shuffle card (owner).
  Mode stored in `estimated-setlist:shuffle`. Never says "golden era" (owner: keep the 70s theme light). Tested with fake
  tapes (iPhone path): Start to sound 0.28 s from memory, 10 s of crowd first, every change a blend from memory with ~9 s of
  crowd, no silence; skipping 24 songs lined up the next running order (13 > 29 songs) with no gap; 1978 > 1972 counts
  down; desktop path: no silence. The owner asked for name ideas (Shuffle is a working name).
- **Less overlap between pages** (owner, Dec 21, Claude's recommendations): the Songs tab is gone (Miracle Set picks nights
  of a song, Saved compares versions; its code stays unused; a stored 'songs' view opens Shuffle; "Compare another song"
  goes to Saved); "Reshuffle" is now "New nights" (refresh icon; Rebuild too), so it isn't confused with Shuffle; one year
  button per year everywhere (`yearButtons()`: Tonight, Shows, Miracle Set, Shuffle; the 1972–74 group is gone; a group
  button like 1975–76 turns both years on); the Tonight card shows three songs while a show plays (the whole setlist is on
  Now playing); a hearted song on Saved has "+ Add to Miracle Set" (or "In your Miracle Set ✓", `heartToWish`).
- **1975–76 is on the site** (Dec 21): trims workflow results merged (1975 4 shows, 1976 41; 1979 too, still off), then
  `find_tuning.py 1975 1976 1979` (now trained on every year's fingerprints whichever years it rewrites; `song_in` skips
  a track with nothing measured, which crashed 1979): 1976 329 starts skip tuning (median 9 s) and 601 ends found, about
  as complete as 1977; 1979 443 / 848. Engine tests cover 1975, 1976 and 1979 shows. Played a 1976 show with fake tapes
  (iPhone path): first sound 0.19 s from memory, 9-10 s of crowd at each change, every change a blend from memory, no
  silence. Owner's rule (Dec 21): crowd and tuning between songs never too long, and never a hard gap.
- **Set break and encore, simplified** (owner, Dec 21: "too cluttered"; mockup approved): under Play one link, "Set break
  and encore ›" (`setsLink`; "How would the boys have played it?" and "Want a set break and encore?" are gone, `boysBlock`
  unused), opening a small sheet (`shapeView`, overlay 'shape', ✕ or a tap outside closes it): one line (the year's set size,
  `setTip`, or for a short set "6 songs so far. A 1977 night ran about 20.", `nightSize`, `SET_SIZE` + 1 encore) and at
  most three buttons: Line it up like the boys (`boysLineUp`), Fill out the night for me (short sets only, `shortNight`:
  under the night's size less 2; `fillNight` adds "Choose one for me" songs from the years picked, drawn by how often they
  were played, no Drums/Space/Jam/Tuning/reprises, none already in the set or its runs, up to the night's size; at the end,
  i.e. set 2 when there are sets), I'll place them myself (shows the bars). After Line it up or Fill out: "Lined up like the
  boys · Undo" / "Added N songs · Undo" (`wishUndoWhat`). The bars are thin red lines with their names (no counts, no
  dashed boxes); hint "Drag the red lines up into place." then "Drag ⠿ to move songs or the red lines.". Tested (iPhone
  size): fill 6 > 20 and Undo, line up and Undo, place myself and drag, the long-set sheet without Fill, ✕ and tap outside.
- **One button on each gold band** (owner, Dec 21): back to where you came from only: Miracle Set "Edit Miracle Set", the
  original night "Back to your Estimated Setlist" or (from a Miracle Set song) "Back to your Miracle Set", Same song
  "Done comparing".
- **A Miracle Set song's original night** (owner, Dec 21): each song on the Miracle Set page has "Original night ›" as a link
  of its own under it (`.w-links`), apart from the song (tap: change its night) and its ▶, so a tap meant to play never
  opens a night ("Change night ›" was taken off: too many options); "Original night" (`wish-whole`) shows for a song with a night (picked, or the one "Choose one for me" gave it while the
  set plays: `wishNight`) and opens that night at that song. While the set plays, the Now playing and Tonight setlists also
  end each song's night with "Complete show of <date> ›" (`.night-full`, opening at that song). The original night's band
  then reads "Back to your Miracle Set" (`wish-back`: the set again from the song that was playing, chosen nights kept;
  `state.wishBack`, `keepWishBack`), its only button. Tested: ▶ and setlist taps stay in the set; the
  links open the right night at the right song; back returns to the song that was on.
- **Banter says it's the Archive** (owner, Dec 21): new lines in `BANTER` (main.js), each making plain the wait is the
  Archive's, not the app's ("We're trying to get it exactly right…" first each day, then e.g. "Hang on, folks, the
  Archive's still sending the tape…"); written for the app, never attributed to anyone. The line is as big as the song title
  (see "Waiting message, one rule" below for where and when it shows now). It shows only while play is on and the audio element is waiting on the Archive (a plain load or a stall);
  never while playing from memory or when paused by the listener. The mini player says "Waiting on the Internet Archive…".
- **Waiting message, one rule** (owner, Dec 21: on the Miracle Set the line "filled the whole screen for a sec"; no message
  seen on another stall): it shows only after 3 s of waiting with play on (`WAIT_SHOW`; owner, Dec 21: 2.5 s still flashed on
  quick pauses; `waiting()` in main.js; a quicker load shows only the play button's spinner), stays up at least 4 s once
  shown so it can be read (`WAIT_HOLD`, owner: 2.5 s was short; at once if the listener pauses), then goes. `estimatedSetlist.setLoading(v)` drives it in tests. Where: a Miracle Set on Playing gets a black
  band over its gold band (the turn-your-phone cover's grey fans, silver double rules, Poiret One; `.wait-band`, sits over the
  page so nothing moves, taps pass through) (owner: "only the miracle screen has the special one"); everywhere else the words
  sit on the paper in red, as on the On Tour card the owner liked (`.wait-note`): the On Tour card, the Tonight card while a
  show plays, and the top of the setlist on Playing. The mini player line follows the same rule. Small line: "Waiting on the
  Internet Archive".
- **Silent stand-in never played as a song** (owner's log, Dec 21: "song 10 ended at 1.0 of 1.0 s", twice): while a song plays
  from memory the audio element holds 1 s of looping silence (`keepAlive`); after a pause, Play restarted that silence as the
  song, which "ended" after a second. player.js: `onSilence(deck)`; a resume on it loads the song from where the memory
  playback was (`lastMem`, set in `cancelBridge`), playSeg and adopt never treat it as the song, and its 'ended' loads the song.
- **A show that ends goes On Tour** (owner, Dec 21): an Estimated Setlist or a Miracle Set that reaches its end starts On Tour
  at once (`endOfShow` → `startShuffle`, from memory; tested: started the same second the last song ended), toast "That's the
  show. On the road now: On Tour." Original nights and Same song keep their endings.
- Miracle Set songs' links read "Complete show <date> ›" (no "of", owner, Dec 21); other shows keep "Complete show of".
- **On the road** (owner's design, Dec 21, mockups A-D approved): the moving On Tour icon (`src/road.js` `roadIcon(px)`, CSS
  `.road*`): the tab icon's road to the half sun in the app's red, solid ink with a few small chunks worn out (an SVG filter:
  slight edge wobble + a noise mask with a high threshold; owner: not pixelated or diffuse), the dashed centre line rolling
  toward you (dashes spaced x1.6 from the horizon, the group scaled 1 > 1.6 so each lands on the next), the rays lighting in
  turn like marquee bulbs; still with Reduce Motion. Label "On Tour" only (not "Now playing · On Tour", owner).
  A: when a show ends and the tour starts, the "On the road" card (`roadView`, overlay 'road', the after card's paper):
  the icon, "Your Miracle Set is over." / "That's the show." + "The tour rolls on from here.", the song, Keep rolling, Back to
  your Estimated Setlist (where you left off, or from the top for the show that just ended); closes by itself after 9 s.
  B: Playing while On Tour: the icon, "On Tour", song, night and controls only (`shuffleCard(true)`). C: the On Tour tab
  while it plays: "The tour so far" (years line, heading, running order), a row with the song (opens Playing) and its own
  play button, Change direction or year. D: **Tonight keeps your Estimated Setlist** (owner, Dec 21: after a Miracle Set
  ended, Tonight only led back to the Miracle Set): while On Tour, a Miracle Set, an original night or Same song plays
  (`tonightAway`), a strip on top shows it (tap: Playing; its own play button; the mini player is hidden there) and under it
  the Estimated Setlist you came from (`state.mix`) or a new one dealt without stopping the music (`tonightShow`), with Play
  this show (`tonight-play` = backToMix with play) and Surprise me (`tonight-new`). `tonightShuffle` is gone.
  Owner, Dec 21: that card had lost the year buttons, Mystery mode, New nights, Save show and the notes, and sat tight on
  Surprise me. Now `tonightAway` renders `tonightView()` itself for the mix (`onMix(fn)` stands state.mix in for the show
  playing) and renames its actions: play-show > tonight-play, reshuffle > mix-reshuffle, save > mix-save, surprise >
  tonight-new, era > mix-era, reveal > mix-reveal (the lift sheet, then `liftMix` reveals the mix); song rows aren't
  tappable there. `newMix({ year, same })` deals a new one / new nights without touching the music. A play note
  (`.play-hint`) sits over the New nights note.
- **On Tour split, song by song** (owner's design, Dec 21, mockups approved; replaces B and C above): while the tour plays,
  the On Tour tab is its controls (`shuffleStart(true)`): "The tour so far" (`tourHead()`: years line, heading, running
  order), Through the years, Or stay in one year (the tour's own mode lit), "Tap a direction or a year to change the tour; the
  song playing finishes first.", Back to your Estimated Setlist; the mini player shows there now. A tap retunes the tour
  (`retuneShuffle(mode)`: keeps the songs up to the one on now, lines up a new running order from the night playing (through
  the years) or a random night of the year, and swaps it in under the playing song with `swapShuffle`, shared with
  `extendShuffle`; toast "After this song the tour heads toward 1978." / "stays in 1977."). "Change direction or year" and
  `state.shuffleSetup` are no longer used. Playing on tour keeps its card and adds `tourSongs()`: "Song by song" (the last 10,
  "Show N earlier songs", `state.tourAll`), the song on now in pink, each with "Whole night ›" (`after-night`), and one "Up
  next" in grey. Tested with fake tapes (iPhone path): the song on kept playing through the change, the next songs came from
  1977, a skip 25 s later blended from memory with no silence (a skip 1 s after the change waited on the Archive, as any skip
  right after a song starts can).
  The direction arrow on the years line is a bold red SVG arrow, 34 px (owner, Dec 21: the → was too small).
- **On Tour follows real tours** (owner, Dec 21: "base it on actual spring, fall, summer tours... indicate which tour"):
  `tourOf(date)` names a night's tour: Winter (Jan-Feb), Spring (Mar to Jun 15), Summer (to Aug), Fall (Sep to Dec 25),
  New Year's run (Dec 26-31), Europe '72 / '74 (no state, not Canada), Egypt '78 (Cairo); Canada rides with the season.
  `tourList(mode)` keeps tours with 3+ recorded nights. The clock (`shufClock`) now counts tours: each running order is one
  night of the tour it's on, every song from another night of that tour (`shuffleOrder(tour.nights, 0, 0, ...)`), then the
  next tour (through the years, turning at the ends) or the year's next tour. Shown as "Spring 1977 tour" on the On Tour page
  (`.sh-tour`, with "The running order of 5/8/77, Barton Hall · heading toward 1978"), "On Tour · Spring 1977" on Playing,
  and a label where each tour starts in Song by song (`.tl-set`). A retune goes to the tour after (or before) the one
  playing, or the year's first tour.
  The On Tour page shows the song on now and its night again, small (`.sh-now` row: road icon, song, date · venue, city, its
  own play button; tap opens Playing), under the tour's name; the mini player is hidden there again (owner, Dec 21).
- **Save this tour** (owner, Dec 21): on Playing while On Tour, above Song by song (`save-tour`, the Save show button's
  look; "Tour saved" when it holds every song so far, tapping again removes it; saving later adds the songs since, same
  `seed`). `estimated-setlist:saved-tours`: { seed, meta, items, savedAt }. The Saved tab has a Tours list between Shows and
  Songs ("Spring 1977 tour" or "Spring 1977 → Fall 1977", N songs from N nights); a tap plays it from the start
  (`playSavedTour`, `shuffleMaker`), then it rolls on with the tour after the last one saved. Tagline "Shows, tours and
  songs you kept".
- **Fonts checked** (owner, Dec 21, thought the setlists' lettering had changed): the Tonight card of the 6:02 am build and the
  live one render the same fonts and sizes (Josefin song names, typewriter labels). The On Tour card's grey typewriter lines
  (city, "Heading toward…") are the app's typewriter in its regular weight, as since On Tour was built.
- **On Tour card's progress bar** (owner, Dec 21: invisible, white on the white card): `.sh-card .progress` is red for the
  played part on a light grey track, with a red dot.
- **Roses, not hearts** (owner, Dec 21): the save buttons (song title on Playing and the On Tour card, Save show) use
  `icon('rose')`, and `roseFill` when saved (each ring lightly filled). Words say "saved", not "hearted". `heart`/`heartFill`
  stay in icons.js unused; class names like `np-heart` are unchanged.
- **Missing songs: one red line** (owner, Dec 21, picked option D of four mockups): songs no tape has (`kind: 'none'`), back to
  back in one set, show in `setlistGroups` as one `missingRun(i)` row: red typewriter "8 songs missing from the tape" (tapes,
  plural, outside an original night) with their names in small grey under it, instead of grey crossed-out rows. Not tappable.
  The Tonight card's first-three preview still uses plain rows. 11/17/78: all 7 Archive tapes lack those 8 songs, so it's real.
- **Add a song, cleaner** (owner, Dec 21, mockup approved: "very cluttered" with the player bar, the box, the set and the
  list): while a search box has focus (`body.typing`) the mini player and tabs are hidden. The Miracle Set's results have no
  box: the song and its count, two quick rows (`.w-q`: ★ "The most played night" with date · venue, ? "Choose one for me"),
  "Or pick the night", then one line a night (date, short venue, + or "in set"; a segue run under the venue), the first 7
  and "Show all N nights" (`state.wishAllNights`, reset on typing; `refreshPart` so the box keeps focus).
- **Fill it out and line it up** (owner's pick A, Dec 21: a short set should be filled when lined up like the boys): for a
  short set (`shortNight`) the Set break and encore sheet's main button is "Fill it out and line it up" (`shape-fill-boys`:
  `fillNight` then `boysLineUp`, one Undo back to the songs before; line "Added N songs, lined up like the boys · Undo"),
  then "Just line up my N songs" (`shape-boys`) and "I'll place them myself". "Fill out the night for me" is gone from the
  sheet (its `shape-fill` action stays). A full-size set keeps "Line it up like the boys". Tested: 6 > 20 songs in sets, Undo.
- **No saving complete original nights** (owner's decision, Dec 21: "keep our focus"): Saved keeps only what this app makes
  (Estimated Setlists, Miracle Sets, tours, the versions of songs you found). A complete night is reached through a saved
  song or kept in Relisten. Don't add a Save show for original nights.
- **Your last tour** (owner, Dec 21: "save a played tour once a full show was played with the original venue and date it
  was based on. save for 1 day"): at every song change On Tour, `rememberTour` keeps the tour so far
  (`estimated-setlist:last-tour`: seed, meta from `tourMeta`, items, at) once at least one running order has played
  through. For 24 h (`LAST_TOUR_KEEP`) the On Tour page, when no tour plays, opens with a "Your last tour" card
  (`lastTourCard`): the tours it went through, "N songs from N nights, in the running orders of:" and one row per real night
  (date · venue, its tour; the last "partway"), Pick up where you left off (`last-tour-play`: from the song it was on, then
  rolls on). Tested with an injected tour: card, pick up, hidden while touring, gone after 25 h. Its Save this tour button
  was taken off the same day (owner: clean up redundancies): one Save this tour, on Playing while touring.
- **Line it up always reachable** (owner, Dec 22: "what happened to... line it up like the boys?"): once a set had a set
  break, the link under Play read "Take out the set break and encore" and the sheet (Line it up, Fill it out) couldn't be
  opened. Now "Set break and encore ›" always opens it (from 1 song); the sheet's last button is Take out the set break and
  encore (`shape-off`) when there are sets, Hide the set break and encore (`shape-hide`) while placing them, else I'll place
  them myself. An empty set shows "Build a night for me ›" (`shape-fill-boys`: a night's worth of songs from the years
  picked, lined up like the boys, Undo). China Cat Sunflower in 1977: one night (12/29/77, its return after 10/20/74; next
  2/3/79), which the app shows; checked against gdshowsdb and fan setlists.
- **Complete show link sits with its song** (owner, Dec 22: in a Miracle Set setlist the "Complete show <date> ›" link
  floated between the last song and the Encore label): the song's dividing line now runs under its link
  (`.song:has(+ .night-full)`, `.night-full` full width, right-aligned).
- **On Tour on Playing** (owner, Dec 22): under "On Tour · <tour>" the real night whose running order plays, "Running order of
  12/31/78 · Winterland" (`.sh-based`); the song title sits lower and centred on the rose (`.sh-title-row`).
- **No song twice in a Miracle Set** (found Dec 22 testing Build a night): "Choose one for me" songs took nights whose segue
  run brought in another song of the set (NFA and Black Peter each came with 10/6/77's NFA > Black Peter > NFA). `wishList`
  now picks nights whose run brings in no other song of the set or one already heard (else none already heard), skips a
  song already heard, and drops a song from a run when another row already played it. A night's own reprise (NFA > GDTRFB >
  NFA) stays. Checked: 12 built nights (1972, 1977), no song played by two rows.
- **Darker lines between songs** (owner, Dec 22: too faint): setlist rows, Complete show links, On Tour's song by song and the
  Miracle Set list use #aab1be (was #e3e6ec / #c9ced8), dotted on the white labels (end of style.css).
- **The Miracle Set never picks songs for you** (owner, Dec 22: "it seems weird to have it pick all the songs... just like the
  estimated set but without the mystery"): "Build a night for me" and "Fill it out and line it up" are gone (`fillNight`,
  `nightSize`, `shortNight`, `shape-fill-boys` removed). The Set break and encore sheet: the year's set size, Line it up like
  the boys, then Take out / Hide / I'll place them myself. No link on an empty set.
- **No Save show for an original night** (owner, Dec 22): the Tonight card could still offer Save show for a complete night
  loaded but not playing; it's hidden there and `toggleSave` refuses one.
- **Guessing helps** (owner, Dec 22: guessing was "too difficult because of the similarity of the songs played"; owner
  picked these): on the Mystery card, one wrong choice crossed off at each set break (`stepHelps`, two at most, never your
  current pick; "Set break: it wasn't …. One more goes at the end of Set 2."); two tap-for-a-clue cards, the setlist's
  rarest song in its year(s) (`rareClue`, Drums/Space/Jam skipped) and how much the night is played on the Archive
  (`lovedClue`: top 10, top quarter, solid, lesser-known); a first wrong guess says Close (≤ 2 weeks) / Warm (same tour
  or ≤ 2 months) / Cold and gives one more try (`hotCold`; the missed choice greys out). Kept on `ghost.helps` (lasts
  through a rebuild of the same night). A right second try: "You got it on the second try!". The owner turned down: the
  city on choices (already there) and decoys from other tours (needs a photographic memory).
  Clue icons (owner's pick A, Dec 22): a star (rare song, `icon('star')`) and the rose (how loved) on 50 px round gold
  medallions with rays from the centre like a right guess; guess buttons' borders brighter (#8fa8e0, 2 px). The clue,
  hot-or-cold and Ticket Stub "Sound check" sentences are Inter (the lettering rule: sentences in Inter). A missed first guess (owner's pick A,
  Dec 22; grey wasn't right): red outline, faded text, a red "✕ Not this one" tag. A choice crossed off at a set break (owner's pick 2):
  faded, faint border, a blue "Set break · out" tag (no strikethrough, no stripes).
- **Tidbit on the reveal** (owner, Dec 22: after the show is revealed, "an interesting tidbit... about the set list and
  band, not Archive stats"): the curtain's card (navy and gold) and the Mystery page's answer show one fact from the night's
  setlist under the verdict (`nightTidbit` in main.js, `tidbit` in playCurtain, `.cw-why`, sentence in Inter). Best first:
  the only time they ever played a song; the first time (", and they opened the show with it"; more than four: "… and two
  more"); "Their first X in over N years"; a song played once / up to five times that year; the year's only show to open or
  end with a song; its place in a run of nights at one hall; else "They opened with X and closed with Y" (about 1 in 4
  nights). From setlists.json (preloaded when a mystery is dealt), else the year's shows. Never a false fact: gdshowsdb has
  slips (an Estimated Prophet on 2/22/74), so a performance with no other within a year gets no first/long-break fact, and
  "first ever" needs the earliest listing of all (2/26/77 names only Terrapin). Test hook: `estimatedSetlist.tidbitFor(date)`.
- **Welcome card on the very first open** (owner, Dec 22, mockup approved): after the opening turns white, a first-time
  phone sees "Welcome" on the About sheet's paper: the vision statement (`VISION`, shared with the About sheet), "Step
  through the door.", the dotted rule with the red diamond, a red Go to the show button and "More about the app any time
  under the gear" (`welcomeView`, overlay 'welcome', `#overlay.settings.welcome`). Go to the show raises a dawn from
  the button (white with the opening's peach and pink edge, 1.3 s, `#white-fade`; a plain white fade was invisible over the
  white card, owner, Dec 22), shows Tonight and lifts the white (0.9 s); nothing plays until then. Shown once per phone
  (`estimated-setlist:welcomed-3`, set on the tap; bumped from `welcomed` twice on Dec 22 so the owner and friends see it once
  more: bump the number to show it to everyone again). Tests must set that key in their init script, or the card covers the app.
- **Reveal verdicts** (owner, Dec 22, picks B and 3; `verdictText` in main.js, curtain card and Mystery answer): first try
  one of five lines in the owner's order, the next at each win ("Prophetic!", "Called it!", "Estimated
  perfectly!", "Second sight!", "The prophecy holds!", "You're a savant!"; always "You're a savant!" after the rare-song clue was opened; `CHEERS`, counter
  `estimated-setlist:cheer-n`, the line kept on `ghost.helps.cheer`); second try "Found it on the second try." (no "!"); a miss
  by closeness: within two weeks "So close. Same tour, just a few nights off.", same tour or within two months "Right tour,
  wrong night.", further one of five nods to song titles in the owner's order, the next each time ("Wrong door, but the music's still good.",
  "Missed that one, but the music never stopped.", "Way off. Must have been the roses.", "Not this night. Keep on truckin'.",
  "Off course, but goin' down the road feeling fine."; `FAR_MISSES`, `estimated-setlist:far-n`, kept on `helps.far`; titles
  only, never lyrics), then "You guessed <date venue>.". No guess: blank.
- **"Setlist from", not "running order"** (owner, Dec 22): On Tour says "The setlist from 2/23/74, Winterland · 1974 tours"
  (was "The running order of … · staying in 1974"), Playing "Setlist from <date> · <venue>", the last-tour card "following the
  setlists from:", the tagline "Real setlists, songs from any night." Kept: About's "an Estimated Setlist already waiting: a
  real show's running order" (setlist twice would be redundant) and the toast "the tour stays in 1974". Code comments keep
  "running order".
- **Clues anyone can use** (owner, Dec 22: the rare-song and Archive-plays clues needed a savant; replaces `rareClue`/`lovedClue`,
  removed): star medallion "What kind of night was it?" = the run of nights at that hall ("The second night of a three-night run
  at the same hall.", "A one-night stand: their only show in that town all year.", "A single night at that hall, not part of a
  run."); rose medallion "Where on the road?" = the tour ("This one's from the Spring 1977 tour.") or, when that rules out no
  choice, the part of the country ("A show out West / in the Midwest / down South / back East / up in Canada / overseas").
  `clueFacts` gives each kind's wordings from exact to vague (run: "The second night of a three-night run…" > "Part of a
  three-night run…" > "Part of a run of nights…"); `pickClue` takes the one ruling out the fewest wrong choices (at least
  one; on a tie the vaguer wording, owner: vague to exact) while leaving at least one standing, counting set-break crossings, a missed guess and the other clue if open (owner,
  Dec 22: exact run + tour named 6/8/77 outright); else one ruling out none; else "You're down to the last two, and this clue
  would give it away. Trust your gut!" (`GIVEAWAY`). Text fixed on opening (`helps.clues`). Checked over 360 random games:
  never only the answer left. Test hook: `estimatedSetlist.clues()`. Day of the week was tried and dropped (owner: doesn't help). Runs say "a four-night run", not "in a
  row" (Winterland 1977 had a night off); the Tidbit too.
- **Opening's dawn a little slower** (owner, Dec 22): the pinks and peaches rise to white over 1.6 s (was 1.1; `T_WHITE`,
  `T_HOLD`, `T_APP` in opening.js), the whole opening about 0.5 s longer. Same colours as the welcome card's dawn and the coin's.
- **Where a song was played** (owner, Dec 23: Help on the Way and Bird Song weren't choices in 1978; right, neither was played
  then): a Miracle Set search with no song in the years picked says "No Bird Song in 1978. Catch it in 1972 or 1973." (owner: informal)
  (`elsewhereNote`, up to three songs, year-button words: 1975–76); a song in none of our years keeps "No song by that name".
- **Two-tape nights** (owner, Dec 23: "reduce audience recordings as much as possible", never break segues, no songs lost):
  42 nights in 1972-78 have only an audience tape as their full recording; 24 have no soundboard at all, 15 have a partial
  one (usually one set). On those 15 the soundboard's tracks sit in the same `rec.tracks` with their own `id`, `kind`,
  `grade: 'sbd'` (build_data.py `second_tape`/`best_soundboard`; `scripts/second_tapes.py YEAR...` adds them to the data
  without a rebuild). Only whole stretches move: a segue run, widened so no track of either tape crosses its edge. Engine:
  `tapeOf(show, ti)`, `soundGrade(show, p)` (per song), `cleanAudio` refuses a run over both tapes, `playQueue` names each
  entry's tape (`id`, urls) and joins songs only on the same tape (else a change: trims + blend, like a change of night).
  main.js: `tapeKind` (soundboard/audience per song), `twoTapes` ("two tapes, start to finish" on the original night band),
  tape tuning and borrowed lead-in only from the song's own tape. Songs on audience tapes: 1976 5.4 > 4.4%, 1977 5.0 > 3.9%,
  1978 6.9 > 4.9% (5 seeds of every show); 0 segues split. Analysis for the new tapes: trims workflow with years
  "1972 1976 1977 1978 --second-tapes" (analyze_trims only those tapes, merged into the year's file), features workflow for
  those years, then `find_tuning.py 1972 1976 1977 1978 --second-tapes` (rewrites only those tapes' values). Tested with
  fake tapes (iPhone path, 9/28/77 whole night): same-tape join exact, audience > soundboard blended from memory, no silence.
- **Shadows under the opening's song titles** (owner, Dec 23: "really flat... shadows that also radiate"; then "keep some
  space between letters and shadows, not as raised"; mockup 4 approved): each title has one dark copy behind it (`shade`
  group before `#op-titles`, `f.sh`), a parallel twin set across its shaft on the side away from the middle (owner's pick A, Dec 23, over an echo along the shaft), offset (0.12 em by the door widening to 0.6 em far out: owner, "further apart toward the edges") and 0.6 of that down, at half the
  title's opacity, so a gap shows and it grows with distance. A raised-letter version (side + cast) was declined.
- **One waiting message everywhere** (owner, Dec 23: the Miracle Set doesn't need a special one): the Miracle Set's black band
  (`.wait-band`) is gone from Playing; it shows the red words at the top of the setlist like every other show. CSS kept, unused.
- **Tape levels from the data** (owner, Dec 23: consistent levels "without overcooking"): `scripts/tape_levels.py` measures
  each whole tape's loud parts (90th percentile of half-second loudness over its tracks' fingerprinted song bodies) into
  `public/data/levels.json`; prefetch.js `setTapeLevels`/`gainForTape` bring each tape 75% of the way to the middle of all
  tapes (±6 dB, a boost never lifts loud parts above -14 dBFS), one level per stretch of tape as before; tapes in the data
  are no longer sampled from the Archive (fewer requests); others still are. Typical tapes move ±2 dB; spread 10-90% 5.3 >
  1.3 dB. No EQ. Rerun the script after a features workflow (it merges into the file).
- **Miracle Set set links** (owner's pick 5, Dec 23: "Set break and encore" wasn't clear): under Play two links side by side,
  "Place set break and encore myself" (left; then "Hide set break and encore", or "Take out set break and encore" once sets exist (owner, Dec 23)) and "Line it up
  like the boys" (right; no arrows, owner: the type is tappable); no sheet in between (`shapeView` unused).
- **"Set it up like a real show"** (owner's pick 5, Dec 23, after "Order it like they played it"; replaces "Line it up like the
  boys" on the Miracle Set link, the unused sheet and the Undo line "Set up like a real show · Undo"). Same action (`shape-boys`, `boysLineUp`).
- **Quiet tails cut** (owner, Dec 23: crowd and tuning never too long): songs whose end wasn't found and whose last measured
  150 s hold almost no band and are nearly all quiet (tuning, talk) lose that stretch (`find_tuning.py --quiet-tails`,
  `quiet_tail`/`add_quiet_tails`: only adds cuts, never leaves a song under its usual length less 10 s; gap = the quiet
  stretch, so the player takes cuts over 60 s). 43 tracks over 1972-79 (most cut 148 s). Other ends not found were checked:
  mostly under 13 s of crowd after a soft ending, or the band to the very end of the file (nothing to cut).
- **Save a Miracle Set with the rose** (owner, Dec 23: "make it like the red rose saves other places"): a red rose right of
  the set's title (`wish-save`, `toggleWishSave`; `.w-rose`), filled when saved, toast "Saved your Miracle Set" / "Taken out
  of Saved". `estimated-setlist:saved-wishes` [{ id, set: { years, items, split }, savedAt }]; the set on the page keeps its
  copy's `savedId`, an edit shows the rose empty until tapped again (updates that copy); Clear starts a new copy. Saved has a
  "Miracle Sets" list between Estimated Setlists and Ticket Stubs ("Miracle Set · 1977", N songs · set break and encore ·
  saved date); a tap opens it on the Miracle Set page (`openSavedWish`), first keeping the set there in Saved if it isn't
  ("Your other set is in Saved too"). The song count moved from the title to the set's label, "12 songs" ("No songs yet" when empty; owner took out "Your set") so the title stays on one
  line (owner). Toasts are centred (owner).
- **Welcome card, shorter** (owner, Dec 23): its own text (`WELCOME`): the vision and the About introduction combined in three
  paragraphs (no "Somewhere between the songs…" sentence, owner, Dec 23), ending "There's always another tape to find, another door to open: the way they actually played it, or the way
  you imagined they did." No "Step through the door." on it (owner: kept for the About sheet, for more weight). The About
  sheet is unchanged (`VISION`). Shown once more to everyone: `estimated-setlist:welcomed-6` (bumped again Dec 23 so the owner sees the trimmed card; test scripts must set this key).
- **Shafts grow out of the door** (owner, Dec 23: the rays "should grow out of the door as well, not be there from the
  start"): in the opening the shafts start at nothing and grow from the door (scale and light) over 0.2-1.3 s of the scene
  (`T_BEAMS`, `beams` in opening.js), while the scene fades in; their reflection follows. Titles still leave at 0.75 s.
- **One light to white everywhere** (owner, Dec 23: "I like the miracle fade to white best"): `src/rise.js` holds the coin's
  glow (white heart, peach and pink edge; `GLOW_STOPS`, grows 1.3 s with `riseEase`, page changes at 1.35 s, white lifts from
  1.6 s over 0.8 s). The opening's end is now that glow growing from the door (replaces the horizon dawn: `T_WHITE`/`T_HOLD`/
  `T_APP` follow the rise timings; `#op-dawn` stays in the scene unused) and Go to the show on the Welcome card uses
  `riseToWhite` from the screen's centre (was a quicker dawn from the button). coinwave.js keeps its own copy (the original).
- **A Ticket Stub night rolls into On Tour** (owner, Dec 23) like an Estimated Setlist or a Miracle Set (`endOfShow`,
  `stubNight`; card "Your night is over.").
- **Opening a saved Miracle Set while one plays** (owner's report, Dec 23: Playing showed Set 1, Set 2, then Set 1, Set 2,
  Encore): `openSavedWish` loaded the new set into the page, and `liveWish` took that as an edit to the set playing (songs heard,
  then the whole new set). Now the set playing is marked `detached` when another set is opened or the page is cleared; it plays
  on as it was, and `liveWish` leaves it alone. Live edits to the set that's playing work as before.
- About, "In good company" (owner's pick 1, Dec 23): adds "Follow a song back to its original show, and that night is a tap
  away on Relisten and the Archive." (true: the complete night shows "Also on Relisten ↗ · Internet Archive ↗").
- **Update ready reloads onto black** (owner, Dec 23: "the white flash at the beginning is really pronounced now"): the cover
  for the app's own reloads (`html.skip #pre` in index.html; Update ready, the Enhanced switch) was white, the colour the
  opening used to end on; it's black now, like the launch, and fades off once the app is styled. The iPhone's own launch
  flash from the Home Screen icon (before any of the page) is unchanged and out of the app's reach (iOS 27.2.1, iPhone 16 Pro).
  A fresh Test icon flashed white too. Owner, Dec 23: "leave it" (offered and declined: skipping the service worker for the
  first screen as an experiment).
- About introduction (owner, Dec 23): "There's always another tape to find, another door to open: whether…" (tape first, as
  on the Welcome card; was door, then tape).
- **Psychedelic mode redone** (owner's design, Dec 23; mockups of each piece approved, then combined; replaces the Art
  Nouveau stems, flames, arches and water of Dec 20 below): `src/trip.js`. Behind the page the encore curtain's fan arcade
  (`arcade`, `FAN_W`/`FAN_H` now exported from curtain.js) drifts up one row every 4 s, in blues and greens: sky green at the
  top to blue at the bottom, each row's lines blue at the top to pale mint at the bottom (the curtain's pink-to-blue the other
  way). Over it six of the Miracle Set coin without lettering or stars, in warm colours (dark red centre to peach rim), radius
  25-95, each fading in at a spot away from the others, sending 8 ripples out dark red to pale peach, fading out after 6-10 s
  and coming back elsewhere; they pulse with the beat as before. Opens as a circle from the screen's middle. **Come down** is
  tappable words in Limelight (owner's pick over the typewriter and Poiret One), white with an orange glow, centred under the
  Playing controls (`.come-down` in main.js's Playing view, shown by `body.trip`, fading in at 1.5 s; was the fixed
  "✕ Come down" pill, which over the white setlist couldn't be read), and once it's on one tap on the song title does the same
  (after 1 s, so the triple tap's end doesn't undo it; owner, Dec 23: keep Come down so anyone who wanders in can get out).
  Both come down with the app's light to white rising from what was tapped (`riseToWhite`, `stopTrip(true)` under the white).
  Reduce Motion: still coins, no drift. The tape log glow and the title shadow stay.
  The big play/pause button turns to the light to white while it's on (owner's pick 2 of five, Dec 23: white centre to
  peach and pink edge, soft glow, dark red symbol; `body.trip .ctl.big`); red again after.
  The gold bands (Miracle Set, original night, Same song) become the warm coin with their rays (owner's pick 2, Dec 23):
  dark (deep red to orange, cream words, peach button) where coins sit behind, light (white to peach, dark red words, dark
  red button) over the fans (`bandTone` in trip.js samples a 12x4 grid of the band against the coins' faces five times a
  second, `.tb-light` under 15% covered, dark over 30%; the light layer fades over the dark one, never see-through). The
  menu bar is the warm coin too, rays fanning down from its top edge, a peach line (owner's pick 1). Band and bar drift in
  colour together: `--trip-hue` on <html>, a turn of hue every 40 s, set by trip.js (a CSS animation restarted with each
  redraw). The setlist on Playing is pastel paper, peach, butter, mint and lavender drifting across it (40 s), navy words,
  red set labels, a pink and mint frame (owner's pick 5; replaces the Dec 20 glowing border).
- **Where saved songs go** (owner, Dec 23: "Make a Miracle Set from my N songs" on Saved added them to a set they had saved
  the way they liked it): when the Miracle Set already has songs, a half sheet on the lift sheet's paper (`heartsView`,
  overlay 'hearts', `.hearts-opt`) asks "Your N saved songs / Where should they go?" with two matching buttons: "Add to the
  set that's playing" (a Miracle Set playing, not detached) or "Add to my Miracle Set", detail "Miracle Set · 1977 · 12
  songs · added at the end" (`hearts-add` = `wishFromHearts`); "Make a new Miracle Set", "Your other sets stay in Saved,
  just as they are" (`hearts-new` = `heartsNew`: the page's set goes into Saved first if it isn't, a playing set is
  detached and plays on, a fresh set with the saved songs, coin on its first Play). No Not now button (owner); a tap
  outside closes it. An empty set gets the songs at once.
- **"Same song, 3 nights" is a text link** (owner's pick 2 of four, Dec 23: the white pill was too intrusive): on Saved it sits
  on the line under each song, after "+ Add to Miracle Set" and a dot (`.versions-link`, `.sub-dot`), and reads "Close 3
  nights" while the card is open. A song from a mystery night not yet revealed shows only that link.
- **Saved songs into a Miracle Set, fixed** (owner, Dec 23): (1) "+ Add to Miracle Set" under one saved song opens the same
  sheet (`state.heartsOne`: "<song> / Where should it go?"; Make a new Miracle Set starts a set with that song only). (2) A
  saved Miracle Set keeps itself saved: `saveWish` copies every change to its entry in Saved (the rose stays filled; before,
  the copy waited for the rose, so an added song "didn't actually save"). (3) Undo: `toast(msg, ms, undo)` shows an Undo
  link for 6 s after any add (`wishAdd`, saved songs, a new set) or take-out (`wish-remove`); it puts back the whole set as
  it was (`wishSnap`, action `toast-undo`). (5) A saved song already in the set (any night, or in a segue run there:
  `wishDupOf`) opens "<song> is already in your Miracle Set" (`dupView`, overlay 'dup'): Swap in <date> / Keep the one you
  have. "Make a Miracle Set from my N songs" says "· N already in your set". Taking a song out of a set never takes it out of
  the saved songs (separate lists).
- **Rose on a set already in Saved** (owner, Dec 23: the rose sat empty on their only set, which was in Saved, from before
  saved sets kept themselves saved; tapping it updated that copy without a duplicate): `toggleWishSave` now says "Already in
  Saved · updated with your changes" (its copy differed) or "Already in Saved" (an identical set already saved under another
  copy: the page's set takes that copy, no duplicate), in the usual message box; "Saved your Miracle Set" only for a new one.
  Also on opening the app, a saved set whose copy in Saved differs (changed before Dec 23's keep-itself-saved) catches the
  copy up (block after `state` in main.js), so the rose shows filled.
- **Saved page order** (owner, Dec 23): Estimated Setlists, Miracle Sets, Tours, Songs, then Ticket Stubs last (not fully working yet).
- **Saved page tidied** (owner's picks 1, 2B and 4, Dec 23; `savedSections`, `delSaved` in main.js): (1) every ✕ on Saved
  takes the item out with "<name> taken out of Saved · Undo" (`toast(..., undo)` takes a function too); (2B) empty
  sections aren't shown, and one line at the bottom names the rest ("Tours and stubs you save will show up here too.",
  `.saved-hint`; nothing saved at all: "Nothing saved yet. …"); (4) a section over 5 items shows 5 and "Show all N songs"
  (`.saved-more`, `state.savedAll`, for this visit).
- **A Miracle Set never turns into an Estimated Setlist on opening** (owner's log, Dec 23: a paused Miracle Set, then six
  Update ready reloads with stalls, then an Estimated Setlist of 11/23/78 was on). On opening, a stored show that doesn't
  check out against the data was swapped for a new Estimated Setlist (`surprise()`); a Miracle Set, On Tour or Same song
  needs every year loaded (`era: 'mix'`), and one failed year on a poor connection made it fail (likely cause; not proven
  from the log, which has no line for it). Now boot asks for all years up to three times, a Miracle Set that still doesn't
  match is rebuilt from the Miracle Set page (log: "the Miracle Set was rebuilt on opening"), and any show dropped on opening
  is logged ("the show that was on couldn't be put back (…): a new Estimated Setlist"). Tested: year file failing twice,
  and a stored set that no longer matches: the Miracle Set stays.
- **Psychedelic mode from On Tour** (owner, Dec 23: three taps on the song on Playing did nothing while On Tour): the
  triple tap also listens on the On Tour card's title (`.sh-title`); the card turns to the setlist's pastel paper in trip mode
  and has its own Come down under the controls, in dark red with a white glow (the white words wouldn't show on the paper).
- **Ticket Stub: no choosing, random nights** (owner, Dec 26: the page's tagline "Your songs, from the nights you choose" was
  wrong there): while finding a show or on a stub, the page is its own (still inside the Miracle Set tab, no new tab): title
  "You were there", tagline "Your night, sent back in time." (owner, Dec 26; the same line under the ticket was taken off). Each song's night is random among the best sound in our
  years (was the most played night), dealt again each time the stub opens (`stubPickCache` cleared on stub-pick/open-stub;
  Play uses the same deal shown). Each song has "Original night ›" (`stub-whole`: that night complete, from that song).
  Its gold band still leads back to the Estimated Setlist, not the stub.
- **Tap a song to play it, everywhere** (owner, Dec 26: "consistent throughout"): Miracle Set rows play on a tap
  (`wish-play-at` on `.w-item-main`; the ▶ buttons and the "Tap ▶" hint are gone; changing a song's night moved to a
  "Change night ›" link beside "Original night ›"); Ticket Stub songs play the stub from that song (`stub-play` with
  `data-k`, `playStub(startItem)`); On Tour's Song by song rows jump to that song (`tour-jump`); the Mystery page's tape log
  rows are tappable like Playing's (no more `compact` there); on Tonight while something else plays, a tap plays your
  Estimated Setlist from that song (`mix-jump`, `backToMix({ at })`). Playing and the Tonight card already did.
- **Change night opens under the song** (owner, Dec 26): "Change night ›" on a Miracle Set song opens that song's nights
  right under it (`wish-change`, `state.wishChange`, `.w-change`, `wishResults(name)`), the link reading "Close ⌃"; picking a
  night (or Choose one for me) swaps it, closes the list and shows the set again (`wishAdd`; any change to the set closes it,
  `saveWish`). The search box at the bottom is only for adding songs now.
- **"Never mind" on Add a song** (owner's pick A of four, Dec 26: no way to close it): right of the "Add a song" label, in the
  Clear link's style, shown only while something is typed (`.w-nevermind`, toggled on input); empties the box and closes the
  results (`wish-nevermind`).
- Vision statement (owner, Dec 26): "...a different stage, a different vibe, and the band carries you through just like they
  always did." (was "and the same band carrying you through").
- **About: one tape** (owner, Dec 26, option 2 + ending A; the seamless-transitions sentence once on the reminder list):
  the introduction's second paragraph, "Between songs you hear the next night's own crowd and tuning, so it all feels like
  one tape. We're smoothing out the rough spots as we go." (owner's pick after "tuning" read twice; "exactly right" stays only in the waiting banter.)
- **Ticket stub wording like the old tickets** (owner's pick C, Dec 26, after a photo of a 1972 ticket; text only, no
  pattern, logo or band name): across the bottom of the stub "SEC  ROW  SEAT" over "GENERAL ADMISSION" in red typewriter,
  on the card's own paper (`.stub-ga`, `.stub-srs`, `.stub-adm`); the stub end reads "Admit one" (was "My ticket stub"), the
  top line "You were there"; only the top notch is cut now.
- **Naming Miracle Sets** (owner's pick C, Dec 26: two saved sets from 1977-78 couldn't be told apart): a saved set has
  `n` (its default name "My Night 1, 2, 3…", numbered when saved, kept when others are taken out; old ones numbered by
  save date on opening) and an optional `name`, set with ✎ (`nameWish`, the phone's own text box; left empty, back to My
  Night N): beside the title on the Miracle Set page (`wish-name`; an unsaved set is saved first) and on each row in Saved
  (`saved-wish-name`). Saved rows read the name over "1977, 1978 · 12 songs · opens with Bertha" (`wishName`). The rose
  says "Saved as My Night N"; the set playing takes the name too.
- **Clues and tidbits reworked** (owner, Dec 26): the clue cards are locked until a guess is made ("Make a guess first",
  `.clue.locked`; a tap says "Easy now, throw out a guess first." for 2.5 s, owner's pick D of the second set, Dec 27); hot-or-cold says only Warm ("you're in the right stretch of the year": same tour or within two months) or
  Cold, never days or weeks; the star clue is "What kind of night was it?": the room (`onCampus`/`outdoors`, from the venue's
  name, checked against every 1972-79 venue: "They played a college campus that night.", "An outdoor show, under the open
  sky.", "An indoor show.") or the season ("A spring show."); the run of nights is gone from the clues. A set break never
  crosses off the last wrong choice that still fits the open clues (a clue then a set break had left only the answer).
  With 4 choices and a guess first, clues often have no room (about 1 in 5 games says "You're down to the last few…").
  Tidbits: `tidbitFacts` gathers every true fact of many kinds (only/first/last time ever, back after years, first played
  back in, three sets, rare that year, a year's staple, only show to open/close with, favorite opener, longest setlist,
  longest stretch without a break, run of nights, times at that hall; reworked Dec 27, see below) and `nightTidbit` picks one at
  random, skipping the kinds of the last four reveals (`estimated-setlist:tidbit-kinds`), kept on `helps.tidbit`. Fixed a
  false fact on the way: "Their first Estimated Prophet in over three years" (2/26/77) came from the source's 2/22/74 slip.
- **Play this show above the setlist** (owner's pick A, Dec 26: with the setlist open the button was a few scrolls down):
  on the Tonight card it sits under the show's line, before Set 1 (`.card-play`); New nights and Save show stay at the bottom.
- **No "Lift the curtain now?" after a guess** (owner, Dec 26): on the Mystery page, once a guess is made, Lift the curtain
  reveals at once (`reveal-now`); with no guess there, and on the Tonight card, the half sheet still asks first.
- **Show sources on the Tonight card is a quiet text link** (owner's pick A, Dec 26: too bold beside the new Play): grey
  typewriter, dotted underline, the eye, no box (end of style.css); the Playing setlist keeps its button.
- **Every show's first song starts with crowd** (owner, Dec 26: a Miracle Set's first song started on the music; no log):
  the first-song lead-ins were only for Estimated Setlists (`withTuning` skipped versions shows, `withLeadIn` skipped entry 0).
  Now `firstSong` (main.js) for every kind of show: a song that opened its own night keeps its talk, banter and tuning up to
  45 s before the first note (`OPENER_PRE`, `firstPre` on the segment, player.js `inFor(0)`; `firstPreFor` for the early
  fetches); others 10 s as before; a track that starts on the music borrows ~10 s from the end of the track before it on the
  tape (`withLeadIn(e, { first: true })`), else the tape's tuning track (`withTuning`), else the last 10 s of the night's own
  tuning track. Measured over every 1977 song as a first song: none of those for 20% (was 26%), nearly all segue-ins (no crowd
  on the tape; a Miracle Set brings the song before with them) on tapes with no tuning track. Hook: `estimatedSetlist.firstSong`.
  Not checked by ear or with fake tapes this time; the tail pieces use the paths tested Dec 21.
- **Psychedelic mode on every card** (owner, Dec 26: "all cards should display the colors assigned, banners, buttons and
  bottom navigation bar"): the setlist's pastel paper on every white card (Tonight, Miracle Set, On Tour, About, after-comparing,
  lift sheet), their navy strips the warm coin (drifting hue), red buttons (Play, the Mystery pill, the mini player's button)
  the light to white, outline buttons and year buttons peach-on-white with dark red words, chosen ones warm dark red, the mini
  player the warm coin like the tab bar, the Mystery mode panel and toasts warm dark red (end of style.css).
- **Rays pressed into the red buttons** (owner, Dec 27, after a mockup; Claude's split, approved): every solid red button
  (`.btn-play`, `.pill-red`, `.after-opt.main`: Play this show, Play my Miracle Set, Go on tour, Lift the curtain (now), Go to
  the show, Keep rolling, Back to your show, the Mystery mode pill) has the original night band's rays fanning up from below;
  round play buttons (`.ctl.big`, `.mini-toggle`, `.sh-now .ctl`, `.np-strip .ctl`) rays from the centre (from below looked
  blotchy). Same red. Flat: outline buttons, red words, switches, lines, small icons, "Not this one", the stub's ticket.
  In psychedelic mode they take the menu bar's warm coin with its rays (owner, Dec 27; replaces the light to white of Dec 23/26),
  cream words, drifting in hue with the bar (end of style.css).
- **Moving the progress bar** (owner's log, Dec 27: dragging to the end of Dire Wolf skipped to Mexicali Blues, then on to
  Mama Tried and Peggy-O, songs 4 and 5 of that setlist, not Loser or Deal; and a drag "often starts the song over first"). Causes: the
  bar spanned the whole file, the leftover tape cut at its end included, so a drag near the end landed past the music and the
  song counted as over; and every step of a drag reloaded the song plainly from the Archive. Now the bar ends where the music
  ends (`time().d` = file length less `cutFor`), a seek never lands later than 6 s before that, the bar only shows the spot
  while the finger is on it and the song moves once on release (`scrubbing`, the `change` event in main.js), and while a
  song plays from memory a seek fetches that part of the file (`seekFromMemory`, `fetchPart` split out of `prepareBridge`,
  `startBridge(..., part)` with `from`) and blends to it in 0.25 s while the music carries on (log "moved to N s: blend,
  from memory"); it loads plainly only where that can't work (no header in memory, a lead-in piece, no answer in 6 s).
  Tested with fake tapes: iPhone path, drags to 2:00, back to 0:30 and to the end, all from memory, no silence, the next
  song blended in as usual; desktop path the same.
- **Ticket Stub date search while typing** (owner, Dec 27: typing "7" listed January shows, and dates only came once the
  date was whole): `stubFind` reads a date as it's typed: "7" or "7/" lists July shows of every year (first 80); "7/7" shows
  within 3 days either side of July 7 in every year (`GRACE`); "7/7/8" only the 1980s; "7/7/89" that night first ("This one")
  and the others within 3 days (nearest 3 if none). "7/89" (a number over 31 after the month) is still the whole month of
  that year, and "77" a year. Checked on the real setlists, keystroke by keystroke.
- **Waiting message on Playing in gold under the title** (owner's pick, Dec 27, after mockups: at the top of the setlist it
  could sit under the tab bar at the start of a show; a floating card above the tabs was declined, as it could still cover
  the setlist): `.np-wait` right after `.np-title-row`, gold (#f6d98b, the gold bands' colour) Josefin 22 px, the small line in
  darker gold typewriter capitals; same rule for when it shows (`waiting()`). The setlist sheet no longer has its own; the
  Tonight and On Tour cards keep the red words on their paper.
- **Tidbits never restate the setlist** (owner, Dec 27: "never the first and last song... info about the song, venue, tour,
  or era... always short"): `tidbitFacts` dropped opener and closer, the only show to open/close with, favorite opener, three
  sets, longest setlist and longest stretch without a break. Shorter wordings ("Their only He's Gone of 1976.", "They played
  Morning Dew just five times in 1977.", "Estimated Prophet was a 1977 staple: 51 of 60 shows.", staple only at half the
  year's shows or more). New, all counted from setlists.json: "The only time they ever played <venue>." (no other show's venue
  holds the name: Stanford was played at two halls), "Their first/last show of 1977.", "Their first show in five weeks." /
  "Their last show for three months." (gaps of 21+ days; not tour names, whose month bounds are approximate), Europe '72/'74
  and Egypt. Sunshine Daydream, reprises, jams, Drums and Space never count as rare or staple songs.
- About, "Why Estimated?" (owner's pick 4, Dec 27): "As a historical record it's lunacy, but as a rabbit hole, it's pretty
  fun." (was "as a social thing"). Kept in case the owner revises: as a way to dig in / as a deep dive (Claude's pick) / as a
  way to explore / as a trip through the tapes / as a way to get to know the music / as a listening adventure. Versions of "trip through the tapes" offered, also kept: a long, strange trip through the tapes / a trip through
  the vault / the archives / a ramble through the tapes / a way to wander the tapes / a road trip through the tapes.
- **Tester mode** (owner, Dec 27: a journal of transition problems was tedious): a switch in About (`estimated-setlist:tester`,
  off by default) shows a panel under the controls on Playing and the On Tour card (`testerPanel`): Sounded great (gold, so
  fixes don't break what works), No crowd/tuning on first song, Too much crowd/tuning, Crowd/tuning too quiet, Too loud /
  volume jump, Cut off / abrupt change, Gap or silence, Something else… (asks for a few words). Each tap writes a
  "★ TESTER <mark> · song N <name> at m:ss · last change: <the last change line>" line in the playback log (`testerMark`).
  Share log (`testerShare`) opens the iPhone share sheet with the marks first, then the whole log (copies it if sharing fails).
  No server: the owner pastes it into the chat. Reading a report: find the ★ lines, then the lines before them.
  Several at once (owner, Dec 27: "too abrupt and too loud"): taps light up (white) and are saved together 5 s after the last
  one (`TESTER_WAIT`, `tPick`, `testerCommit`) as one line, "★ TESTER Cut off / abrupt change + Too loud / volume jump · …",
  with the song and second of the first tap; a second tap on a lit one takes it out; Share log saves any waiting first.
  "Something else…" joins the same mark (its words added), so taps and a typed note go in one line. Owner, Dec 27: the
  phone's prompt() stopped the music (play had to be tapped again), so the words go in a box inside the panel
  (`.tester-note`, 16 px so the iPhone doesn't zoom): nothing saves while it has focus; Done/Enter or tapping away saves the
  mark 2.5 s later (`testerNoteDone`; see Dec 28 below). Added "Not enough crowd/tuning" (`few`, after Too much).
- **"Complete show" everywhere** (owner, Dec 27: "Original night ›" on Miracle Set songs was confusing; pick 1): every link to a
  song's full night reads "Complete show ›" (Miracle Set and Ticket Stub songs; On Tour card, was "Hear this whole night ›";
  On Tour's Song by song, was "Whole night ›"), the setlist links "Complete show <date> ›" (no "of" anywhere now), and where
  it lands says the same: gold band "The complete show", Tonight eyebrow, mini player, Tonight strip, "Playing the complete
  show · …", "Play the complete show", toasts. "Original night" stays only where it means the setlist's own night (Segue
  kept note, Keep segues together). The opening's reflected titles were mocked (A/B, then stronger A2/B2) and left out
  (owner, Dec 27: "leave it as is for now"); the prototype diff is not in the repo.
  Then (owner's pick A, Dec 27, wanting one line; a date made the links stack, briefly live): each Miracle Set song reads
  "Other versions ›   Full show ›" (was "Change night ›   Original night ›": "what night are we changing?"); the date and
  venue are on the line above. Ticket Stub songs "Full show ›" to match. Fits one line at 375 and 402 px (`.w-links` still
  wraps on a tinier screen). Mocked and declined: "Versions › Ithaca show ›" (venue if short, else city), "Swap › Full show
  5/8/77 ›", "Pick a different night ›". Elsewhere the links stay "Complete show ›" / "Complete show <date> ›".
- **Closing Other versions** (owner, Dec 27: once scrolled there was no way out, and a tap on another song played it; picks 1
  and 2, no new button): a tap anywhere off the open list only closes it (capture-phase click listener before the actions one;
  the tabs, mini player and toast still act, and close it too); the song's name at the top of the list is a button with a red
  ⌃ (`.nm-close`, `wishResults(name, closeK)`). "Close ⌃" under the song stays. Picking a night still swaps and closes.
  The Saved page's "Same song, 3 nights" card closes the same way (owner, Dec 27): a tap off the card only closes it, and
  its title ("Scarlet Begonias across 1977 ⌃", `.v-close`) closes it; "Close 3 nights" stays.
- **The ticket plays the real show** (owner, Dec 27, hint A, wording pick 1): tapping the Ticket Stub's ticket (`stub-real`,
  role=button) plays that night complete in the app when we have it (`stubOurs`: a year on the site with a recording), else
  opens it on Relisten. Grey hint under the ticket, clear of Play: "Tap the ticket to hear the real show" (+ " on Relisten ↗").
  The stub's Play reads "Play my night, rebuilt" (was "Play my night", which now could mean either). A complete show opened
  from a stub (the ticket or a song's Full show) has "Back to your stub" on its gold band (`state.stubBack`, `stub-back-to`;
  was back to the Estimated Setlist). Kept as a quiet side door so the stub stays the point, not Relisten's lane.
- About (owner's pick 3, Dec 27): the "lunacy" line left "Why Estimated?" (which now ends "...That's where it all began.")
  and opens the introduction's third paragraph: "It's not how the tapes were meant to be heard, we know. But as a rabbit hole,
  it's pretty fun. Think of it as a listening companion..." (a nod to the purist way of listening, right before the way back to
  the whole concert). Not on the Welcome card.
- **What next card closes like the others** (owner, Dec 27): at the end of a comparison the card still shows, and a tap
  outside it or 10 s with no tap (`afterTimer`, `AFTER_WAIT`, `afterOutside`) picks your show up where you left off, as
  the red Back to <your show> does; while comparing ("Done comparing?"), a tap outside just closes it and the music plays on.
- **Waiting lines** (owner, Dec 27): the first of each day is the owner's original "We're trying to get everything exactly
  perfect…" again (it fits in two lines like the "exactly right" version), the second of each day "This is what they call dead
  air…" (`LS_BANTER_DAY2`), which then joins the others drawn at random.
- **Ticket Stub tagline** (owner, Dec 27: "sent back in time" isn't true for a 1970s stub): "Your night, rebuilt song by
  song." on the stub page, the "You were there. Go again" link, and the playing show's subtitle ("<date> <venue>, rebuilt song
  by song").
- **Song notes on Playing** (owner's pick B, Dec 27: the white "Segue kept" pill looked like a button): the note's name
  (Segue kept, One track, Reprise, Drums, Own version) is a small gold letter-spaced label above its sentence (`.note-pill`).
- **Tonight tagline** (owner's pick, Dec 27: "Same show. Different nights." left "same as what?"): "One real setlist, rebuilt
  from shows across the same year." (true even for kept segues and songs from the setlist's own show; avoid "every song from a
  different show" and "other shows").
- **Owner's tester log, Dec 28** (5 "not enough crowd/tuning" marks, Jack Straw 11/18/78 "too loud" + "abrupt"): changes got
  7-9 s of crowd as designed; Dire Wolf 11/21/78 and Jack Straw 11/18/78 had almost none (tracks start on the music, nothing
  on the tape to borrow: about a quarter of tracks). Their levels were within ~0.5 dB after levelling, so "too loud" was the
  hard start. Fixes (owner approved): (1) longer crowd: `PRE` 9 > 12 (player.js), `LEAD_IN` 8 > 12, `LEAD_DRY` 11 > 14
  (main.js); fake-tape test: 12 s of the next tape's crowd at a borrowed change, no silence. (2) **Crowd before a song, after
  best sound** (a deliberate addition to rules 3 and 5): `hasCrowd`/`preferCrowd` in engine.js (track `in` >= 8 s, or a
  measured `lead` with crowd to borrow from the track before on the same tape, or a first track with the tape's tuning track),
  applied only among candidates of the same sound grade (single songs and the first song of a run in buildGhostShow, On Tour's
  `shuffleOrder` with `trims`, Miracle Set "Choose one for me" and Ticket Stub picks via `withCrowd` in main.js). Measured over
  3 seeds of every show: soundboard share unchanged in every year (e.g. 1977 98.9% before and after); song changes with crowd
  before the song 61-76% > 89-96%. Test in engine.test.js. Tester mode got "Poor sound quality" (`sound`), and every mark now
  names the tape ("· tape: 11/6/77 soundboard <id>", `testerTape`); "Something else…" sits full width.
- **Weighted picks** (owner, Dec 28; replaces the hard crowd filter of the same morning, which cut 5/8/77 from ~23 to ~7 songs
  per pass of the 1977 setlists): Best sound still filters first (never weighed). Among nights of that grade a night's chance
  is x3 with crowd before the song (`CROWD_W`, `hasCrowd`) and x1 to x1.5 by its rank in its year's Archive plays (`LOVED_BOOST`
  0.5, `lovedWeight`, loved.json; owner: "part of the idea is to expose listeners to new shows", so Barton Hall must not be
  too heavily played). `pickWeight`, `rng.weighted` in engine.js (single songs, runs, On Tour's `shuffleOrder` with `loved`);
  main.js `weighNights` (Miracle Set "Choose one for me", Ticket Stub); `era.loved` set in loadEra and the mixed era. Measured
  (3 seeds of every show): soundboard share unchanged in every year; crowd before the song 79-88% of night changes (61-76%
  with no weighting); the most-played quarter of nights 27-35% of songs (26-34% before); 1977: 5/8/77 ~22 songs per pass,
  average night 13, most used 5/11/77 27. Audience-only favourites (12/16/78, 6/17/72) still rarely play: Best sound.
  Test in engine.test.js (`picks weigh crowd… never over better sound`).
- **More variety** (owner, Dec 28: fans know Barton Hall and spring '77 by heart; picks 1, 2 and 3; replaces the loved boost
  above): `pickWeight` in engine.js, after Best sound as before: crowd x3; the most played quarter of a year's nights x0.7
  (`FAMOUS_W`, `lovedRank`); a night heard in the last ~3 shows x0.3 (`REST_W`; main.js `heardNights`, `noteHeard` in
  onTrack, LS `estimated-setlist:heard-nights`, last 40 distinct nights, shared by every era as `era.recent`); each tour a
  fairer share, sqrt(average tour size / its size) capped at x1.3 (`tourWeights`, `TOUR_W_MAX`, `era.tourW`; uncapped, tiny
  tours like a New Year's run rose to 2-3x an average night). `shuffleOrder` takes `weigh` (the era). Measured over 300 shows
  in a row as one listener hears them: soundboard unchanged; crowd 81-87% of changes; the famous quarter 25% of songs (was
  27-30%); spring '77 49% of 1977 songs (was 56%; 55% of the nights); nights repeated from the show before 2.0 / 2.4 / 1.1 per
  show for 1977 / 1972 / 1978 (was 2.6 / 4.5 / 1.6); 5/8/77 about an average night (1.0x); no night over ~2x average.
- **Tiers of great shows** (owner, Dec 28: Barton-like nights exist in every year; keep the mix but include the other great
  shows; replaces `FAMOUS_W` above): `nightTier` in engine.js, by year: the 3 most played nights on the Archive (8/27/72
  Veneta, 6/10/73 RFK, 2/15/73 Madison, 6/23/74 Miami, 5/8/77 Barton Hall, 1/22/78 Eugene...) x0.7 (`OVERPLAYED_W`); the rest
  of the most played quarter x1.2 (`GREAT_W`); hidden gems, other nights rated in the year's top quarter by listeners with 5+
  reviews (1977: 5/11, 5/18, 5/19, 5/21, 6/8) x1.2 (`GEM_W`). `scripts/fetch_loved.py` now also writes
  `public/data/rated.json` ({date: [stars, reviews]}, weighted over a night's tapes) and was run for 1972-79 (1975, 1976
  and 1979 had no play counts before). main.js `loadRated`, `era.rated`. Over 300 shows in a row: soundboard unchanged,
  crowd 79-86%, the overplayed three 2-10% of songs, great 25-30%, gems 10-17%, 5/8/77 0.8x an average night, no night over
  ~2x. Tests: night tiers, picks weigh (engine.test.js). Rerun fetch_loved.py now and then (counts grow).
- **Tester tip** (owner, Dec 28): checking sound and then moving the bar to ~30 s before a song's end to hear more changes is
  a good way to test; Next skips with a 0.3 s blend and doesn't test the real change.
- **Tester: "Great sound" and "Smooth change"** (owner, Dec 28): "Sounded great" is split into two gold half-width buttons
  (`tape`, `smooth`), so a mark says whether the tape or the transition was good. Older logs' "Sounded great": read by timing
  (mid-song = the tape, within ~30 s of a change = the change).
- Welcome card (owner, Dec 28, to match the Tonight tagline): "...Estimated Setlist plays a real show in order, rebuilt from
  shows across that year." (was "every song from a different night of that year"). Not re-shown (key unchanged).
- "Close your eyes and it's one show: the crowd, the tuning, the next song kicking in." (owner's pick 6, Dec 28): on the Welcome
  card after "rebuilt from shows across that year", and on the About introduction in place of "Between songs you hear the next
  night's own crowd and tuning, so it all feels like one tape." (still followed by "We're smoothing out the rough spots as we go.").
  Offered, not yet approved: a trimmed Welcome card with a mystery line ("Which show is it? You know the year, not the date. Make
  a guess.").
- Welcome card key now `welcomed-6` (owner, Dec 28: show the new wording once more on every phone). Test init scripts set welcomed-6.
- **Set suggestions on the Miracle Set** (owner, Dec 28, mockup approved: song titles are hard to remember): Set 1, Set 2 (was
  "Set break") and Encore are on by default, even on an empty set (`!w.noSets`; the bars' drag handles show from 2 songs), and
  each name is tappable text (`.set-lab`, `wish-sug`) opening "Often played in Set 2 in 1977" (`wishSetSug`, `setSuggestions`:
  the 8 songs most often in that set in the years picked, from setlists.json; Set 3/4 count as Set 2; no Drums, Space, jams,
  reprises, Sunshine Daydream or songs already in the set or its runs). A song opens its nights there (`wish-sug-song`,
  `wishResults`); the pick goes to the end of that set (`wishAdd` with `state.wishSug`; a Set 2 or Encore pick turns the sets on
  with the songs before in Set 1). Close ⌃ or a tap off it closes it. Under Play, tappable text "Turn off sets and encore"
  (`shape-off`, sets `w.noSets`; back to one set, order as shown) / "Turn on sets and encore" (`sets-on`); "Set it up like a real
  show" from 2 songs. `wishCore` includes `noSets`. The app still never picks songs: suggestions show only on a tap.
- **Songs ring out before the change** (owner's log, Dec 28: "most songs get cut off before they are actually completely
  finished... not enough crowd/tuning"): at a night change the old song's 3 s fade began 3 s before its cut point, which with
  `RING_MORE` 1 sat right on the last note (analysis keeps 2 s after it). player.js `RING_MORE` 1 > 5 (the song ends, ~4 s of
  its own applause, then the fade), `RING_DRY` 8 when the next song has under 3 s of crowd of its own (`preroll`), both still
  never past the analysed gap less 3 s. Fake-tape test (lead.cjs MODE=wish): crowd between the songs 12 > 16 s, no silence.
  The same log's Dire Wolf 11/21/78 and Jack Straw 11/18/78 marks were from before Dec 28's crowd changes (tracks with no
  crowd on the tape); the newer part had one mark, "Great sound" on 5/7/77.
- **Tester "Something else…" waits for words** (owner, Dec 28: it saved before typing began): with Something else lit the
  box opens focused and nothing saves until words are typed and Done/Enter is tapped (or the box is left with words in it):
  then 2.5 s (`NOTE_AFTER`); with no words it waits up to 3 minutes (`NOTE_GIVE_UP`), then saves "(no words)". The panel says
  "Type a few words, then Done". Words survive a redraw of the page (`tPick.words`, `typingNote`/`renderingNow` in render()).
  Share log saves at once. Tested: 10 s without typing saved nothing; typed + Enter saved 2.5 s later.
- **Progress bar under a finger** (owner, Dec 28: moving it after ~30 s "doesn't work reliably"): an iPhone slider moves only
  when its 14 px dot is grabbed, and a touch on the 6 px line beside it did nothing. The bar is now a 32 px tall touch strip
  (the line drawn 6 px in its middle, `margin: -13px 0` so nothing moved), handled by pointer events in main.js (`barDrag`,
  `barValue`): a touch anywhere puts the spot there, a drag follows the finger, the song moves once on lifting; the phone's
  own slider and page scroll are kept out (`touchstart` preventDefault, `touch-action: none`). In the player, a seek from
  memory (`seekFromMemory`) now asks twice (the second afresh) before loading plainly, never downloads a whole file up to a
  far spot (a whole-file answer is re-asked of the storage server it redirected to), and logs why it loaded plainly
  ("moving to N s: …, loading it"). Tested (fake tapes, iPhone touch): a tap at 50% and a drag to 20% at 35 s in, both blended
  from memory, no silence, page didn't scroll. Not reproduced here: the owner's exact failure (no log line for it).
- **Soundboard ↔ audience changes** (owner, Dec 28: "very noticeable"; picks 1 and 3 of four; a matrix "buffer" was
  weighed and dropped: 0-5 matrix tapes a year, none in 1974 or 1977). (1) A longer handover into the other room:
  `playQueue` marks audience songs (`aud`, from `soundGrade`), and at a change between an audience tape and a soundboard
  (`roomChange` in player.js) the old song keeps 3 s more applause (`ROOM_RING`, still within the analysed gap), fades out over
  6 s (`ROOM_OUT`, was 3) and the new tape's crowd fades in over up to 4 s (`ROOM_IN`, was 1.5). (3) The best audience tape
  every time: when a song can only come from audience tapes, a Charlie Miller transfer first, then the night rated highest in
  rated.json (`bestAudience` in engine.js: runCandidates, shuffleOrder; main.js `bestAud` for Choose one for me and Ticket Stub).
  Test in engine.test.js. Measured (3 seeds of every show): such changes come about once in 3 shows in 1977-78 (2-3% of
  changes), once in 10 in 1972. **No EQ anywhere** (owner: the recordings' own engineering comes first): the app only evens
  out tape levels. Not heard here with fake tapes; the numbers only lengthen fades already tested.
- **How many more for a set** (owner, Dec 28): after a song is added to a Miracle Set (search, a set's suggestions, saved
  songs), the message says how many more make a typical set in the years picked: "Deal added. 4 more for a typical Set 1 in
  1977.", then "That's a full Set 1 in 1977. Time to start Set 2." (only while Set 2 is empty), "… On to the encore.",
  "That's the encore." (+ "Your night is complete." when both sets are full), past it "11 songs in Set 1 now (usually about 10
  in 1977)." (never judgy). Sizes: median songs per Set 1 / Set 2 (+ Set 3) / encore of the years' two-set shows in
  setlists.json, songs only (no Drums, Space, jams, tuning, reprises: `NOT_SUGGESTED`), a segue run counting each song
  (`typicalSets`, `wishSetCounts`, `setProgress`); 1977: 10 / 9 / 1, 1972: 14 / 11 / 1. Sets off: "N more for a typical
  night". No year picked: freeform, no counting ("X added to your Miracle Set"). Shown 6 s with Undo.
- **"Want me to round it out?"** (owner, Dec 28, wording A; a deliberate, opt-in exception to "the Miracle Set never picks
  songs"): when the first song of Set 2 (or the encore) is added while the set before is 2+ songs under its typical size
  (`typicalSets`), a half sheet asks once per set (`state.fillAsked`, reset on Clear): "Set 1 is a little light (3 of about
  10). Want me to round it out?" with Round it out ("7 songs they often played in Set 1 in 1977, nights picked for you") and
  I'm good. Yes adds that set's suggestions (`setSuggestions`) as Choose one for me songs at the end of the set, up to the
  typical size, toast "Added 7 songs to Set 1 · Undo" (`fillPlan`, `offerFill`, `fillView`, `fillSet`, overlay 'fill'). Never
  with no year picked or sets off. Tested: 3 > 10 songs in Set 1, Undo, the encore offer for Set 2.
- **A song's nights: with its segues and on its own** (owner, Dec 28: Estimated Prophet in 1977 showed only nights it stood
  alone): the list showed the first 7 nights by date, and 1977's early Estimated Prophets stood alone (the segues into Eyes,
  He's Gone, The Other One start in May). `wishResults` now shows two groups when a song has both, "With its segues" (each
  different pairing first, then by date) and "On its own", 4 each with a count, then Show all. A run only counts when its
  audio is clean (`wishRun`/`cleanAudio`): 1977's one China Cat (12/29/77) has no clean China Cat > Rider, so it shows alone.
- **2/22/74's soundcheck is not its Set 1** (owner, Dec 28: an Estimated Prophet in 1974, two years before its debut, was
  offered on the Miracle Set): gdshowsdb lists that afternoon's soundcheck (Let It Grow, They Love Each Other, U.S. Blues,
  Attics, Roses, "Estimated Prophet") as Set 1; the tape's `ckh` tracks are that soundcheck. Taken out of era-1974.json (6
  songs and their tracks; the show's sets renumbered, Set 1 now opens with U.S. Blues) and setlists.json, and both scripts drop
  it on a rebuild (`SOUNDCHECK_FIRST` in build_data.py and build_setlists.py). Anything saved from 2/22/74 before this points
  6 songs off (rare; it skips or plays a neighbour, never crashes).
- **Set-length offers, every time** (owner, Dec 28: with 5 songs in Set 1 a song added to Set 2 brought no offer; the first
  version asked only on Set 2's first song and once per set; Claude's wording picks 1A, 2A, 3A approved). Replaces `fillPlan`
  etc. with `offerAfterAdd`, `offerAfterLineUp`, `fillAsk`, `showSetAsk`, `fillView`, `setAskYes`/`setAskNo` (overlay 'fill',
  actions `set-ask-yes`/`set-ask-no`; a tap outside = no). Year picked and sets on only. (1) Adding to Set 2 or the encore
  while the set before is 2+ short: "Set 1 is a little light (5 of about 10). Want me to round it out?" Round it out / I'm good.
  (2) Adding to Set 1 when it already has its typical size: "Set 1 looks good at 10. Move Promised Land to Set 2?" Move it to
  Set 2 (it opens Set 2; sets turn on if they were one list) / Keep it in Set 1. (3) After Set it up like a real show: Set 1 2+
  long, "Lined up like a real show. Set 1's a long one (13 of about 10). Move the last few to Set 2?" Move 3 to Set 2 (they open
  Set 2) / Keep it long; else Set 1, then Set 2, 2+ short: "Lined up like a real show. Set 1's a little light, though (6 of
  about 10). Want me to round it out?". A no holds for that set until it loses songs (`state.setDeclined`, cleared by Clear).
  Each yes has one Undo. Tested in Chromium (iPhone size): all three, I'm good holding, the moves and fills in the right sets.
- **Set offers come on tapping Set 2 or Encore** (owner, Dec 28: they should come "immediately when you hit set 2 or encore",
  not after the next song; tapping Encore with 1 song in Set 2 brought nothing). `offerOnSetTap(n)` on `wish-sug` (when its
  suggestions open): for Set 2, a long Set 1 first ("Set 1's a long one (13 of about 10). Move the last few to Set 2?",
  `spillAsk`), else the nearest earlier set 2+ short ("Set 2 is a little light (1 of about 9). Want me to round it out?";
  Encore checks Set 2, then Set 1). Shown at once; the set's suggestions stay open under it. After adding a song only the
  full-Set-1 "Move it to Set 2?" asks, at once (no delay that could land mid-typing); adding to Set 2 no longer asks.
  Tested: tap Set 2 with 5 in Set 1 (round out, suggestions still open), tap Encore with 1 in Set 2, a tap outside holds.
- **Back always goes to the song before** (owner, Dec 28: on tour it only went "a bit back in current song"). `prev()` used
  to restart the song when more than 4 s in (the usual music-app habit); now it plays the song before wherever you are (the
  first song starts over). One function for Playing, On Tour and the lock screen / AirPods (`previoustrack`), so every place
  matches. Tested: a show and On Tour, 2 nexts then 2 backs, each back one song earlier.
- **The curtain on Tonight while something else plays** (owner, Dec 29: Lift the curtain on your Estimated Setlist, shown on
  Tonight while On Tour / a Miracle Set / a complete show plays, only swapped the title for the date and venue; never decided,
  a shortcut of Dec 21). `reveal-now` with `liftMix` now raises the same curtain: `curtainFor(auto)` (split out of `reveal`)
  builds the card's words inside `onMix`, so date, venue, verdict and tidbit are your Estimated Setlist's; "Back to the music";
  what's playing plays on. Tested: On Tour playing, Tonight > Lift the curtain > Lift the curtain now: curtain, card
  (10/2/77 Paramount Theatre), the tour still playing.
- **Opening titles down the middle of the rays** (owner, Dec 29, mockup approved): the titles flew out at the shafts' angles
  but from y 630 (the glow's centre), the shafts from y 680 (`OY`), so each line ran beside its ray, off-centre toward the
  edge. opening.js now places them from `OY`, down each shaft's middle, and they fade in from r 105 to 185 (was 55 to 135)
  so they still appear as they pass the door frame. Timing, size, colour, shadows unchanged.
- **Saved rows in the app's lettering** (owner, Dec 29, side-by-side approved): the rows on Saved were the last place in Inter;
  now names (songs, sets, tours, stubs, setlists) are Josefin Sans 600 18 px and the line under them typewriter 13 px
  (`.saved-row .sr-main b/small`, end of style.css). Some detail lines wrap to two lines (e.g. "opens with Bertha").
- **Longer, varied lead-ins from the next song's own tape** (owner, Dec 29: breaks still short; the band teases the next song
  in its tuning, which helps when it's the song coming and gives the game away when it isn't). `src/lead.js` `leadFor(url)`:
  10-25 s of crowd/tuning before each new night's first note (mean of two even draws, ~17.5 s average; fixed per file by a
  hash, so player, prefetch and rebuilt queues agree). player.js `inFor`/`preroll` use it in place of `PRE` 12; main.js
  `withLeadIn` wants it too (+2 s after a dry ending) and now also borrows from the end of the track before (that night's
  crowd and tuning right before this song) when the track's own head is shorter than wanted (`lead` derived from `trimIn`).
  The old song's end is unchanged: it rings out with ~4 s of its own applause (`RING_MORE`, owner, Dec 29: keep songs
  "ringing", many had been cut off) and stops before its tuning, which teases what followed it that night. Limited by what
  the tapes hold: tracks' own heads average 8.6-11.7 s now (7.6-9.4 before). Test in engine.test.js; fake tapes (Miracle Set,
  iPhone path): 17.5 s between nights (16 before), no silence. Same-tape segues untouched.
- **Owner's tester log, Dec 29** (the marked session ran build my7secjl, Dec 28 21:26 UTC, before the longer lead-ins:
  observed borrowed lead-ins 11-12 s, i.e. the old LEAD_IN 12; so most "not enough crowd/tuning" marks predate that fix).
  Fixed: (1) **set-break talk** ("we're going to take a break..." cut off): engine `playQueue` marks `setEnd` on the last
  entry before a change of set label (set break, encore); player.js `cutFor` lets that song's tape run on `SET_RING` 30 s
  past the analysis' 2 s (still never past the gap less 3 s). (2) **Plain-path endings faded**: when the next song's opening
  isn't in memory (network), the element path used to stop the old song dead at its cut ("Jack Straw was cut off
  abruptly", 5/18/77: "music over, 111.5s of leftover tape skipped"); it now fades over its last `OUT_FADE` 3 s. Seen, not
  changed: 5/7/77 Half Step > Big River are adjacent on one tape (played as recorded, no crowd between on that tape);
  9/14/78 (Egypt) wouldn't load at all that evening (Archive side; the item is there now); progress-bar moves wait on the
  Archive when a part isn't in memory ("no answer in 6 s"); Candyman 5/28/77 "faded before the song ended" (its measured
  music 380 s vs a median 420 s over 48 nights: possibly a soft ending cut; ask for more cases). Test in engine.test.js.
- **More of the old song's crowd** (owner, Dec 29: "the loss of the old song's crowd/tuning is still a bit short", except the
  teasing): player.js `RING_MORE` 5 > 8 (about 10 s after the last note before the fade starts), `RING_DRY` 8 > 11, `OUT_FADE`
  3 > 4.5 (the old crowd fades under the new tape's). Still never past the analysed gap less 3 s, so it's the applause right
  after the song, not the later tuning that teases what followed it that night. Fake tapes: 19 s between nights (17.6
  before), no silence.
- **Betty and Miller, one top tier** (owner, Dec 29: Betty Cantor-Jackson boards "sound amazing", even with or a bit above
  Charlie Miller's, who often worked from her reels). build_data.py: `is_betty` (identifier, taper, source or lineage name
  her; "not Betty" notes don't count), `top_tier`, `listener_score` (stars pulled to 4.0 over 5 reviews), `sound_rank` (0
  Betty/Miller soundboard, 1 other soundboard or Betty/Miller matrix, 2 other matrix, 3 audience; audience as before,
  Miller first); `candidates` orders the top tier by listener score (a tie keeps the Miller). `rec.betty` in the data.
  `scripts/prefer_betty.py YEARS` switched 15 nights without a rebuild (only to a Betty board, or to Betty/Miller from
  neither; never Miller to another Miller copy: fixed/repitched copies lose to older ones with more reviews; never fewer
  songs): 8/27/72, 3/16/73, 6/14 (Betty matrix), 6/15, 6/29/76, 2/26, 5/5, 5/9, 9/29, 10/1, 10/2, 11/1/77, 4/8, 4/10,
  4/11/78 (data/betty-report.md). Analysis only for those tapes: trims workflow with "YEARS --missing" (analyze_trims
  `missing`), features workflow now keeps a year's file from its branch and records only new parts (dump_features), then
  locally `find_tuning.py YEARS --new-tapes` (data/new-tapes-YEAR.txt), `--quiet-tails`, `tape_levels.py`. Engine:
  `TOP_TAPE_W` 1.3 in `pickWeight` for a Betty or Miller soundboard/matrix night, only among nights of the same grade.
  Clearly labelled Betty boards exist for 47 of 383 nights 1972-78; 20 now used (5 before).
  Second pass (owner, Dec 29: "add the 27 Betty board nights"): `candidates` now puts a labelled Betty board ahead of a
  Miller (`not is_betty` before the listener score), and prefer_betty.py switched 12 more nights where her copy covers every
  song the Miller did (5/26/73, 5/7/77, 10/11, 10/28, 10/29/77, 4/7, 4/12, 4/14, 4/15, 4/16, 4/24, 12/31/78); the other 16
  keep their tape (Betty copy partial, or its files don't match the setlist). 32 Betty nights in all. Analysis as above.
- **Betty boards on the Miracle Set** (owner, Dec 29; style A of three, chip renamed from "Betty only"): `isBettyV(v)` (the
  night's rec has `betty` and the song isn't on a second tape). A gold BETTY tag on Betty nights in Add a song and Other
  versions (`BETTY_TAG`, `.bb`); a third quick row "A Betty board" with a rayed gold B (`.w-q.betty`, item `betty: true`,
  chosen among her boards each play in `wishList`, any night if none). "Betty board only" chip after All years
  (`wish-betty`, `state.wish.betty`, in `wishCore`; thin gold outline, pale gold when on, note "Only nights on a Betty board ·
  N nights, mostly 1977–78"): `inYears` then keeps to Betty nights, so search, counts ("4 Betty nights"), set suggestions
  and Choose one for me all follow; the B row hides; "No Betty board of X in 1977. Catch one in 1972 or 1973." Songs
  already in the set stay. Saved rows add "· Betty boards".
- **Tester: Undo last mark** (owner, Dec 29: a wrong mark had already saved): beside Share log, shown once a mark is lit or
  saved this visit (`testerUndo`, `testerFoot`, `tLast`): lit taps not yet saved are cleared ("Taps cleared, nothing
  saved"); else the last saved mark leaves the log (`player.unnote`), "Took out: <mark>"; tap again for the one before.
- **Show all N nights shows all** (owner, Dec 29: it stopped at 60 a list, so 6/15/76 Promised Land, one of 193, never showed): `cap`/`each` in `wishResults` are unlimited once tapped.
- **Miracle Set names in title case** (owner, Dec 29): `titleCase` in `nameWish` ("betty board only" → "Betty Board Only"; small words like of/the stay small mid-name; letters typed as capitals stay).
- **Opening with depth** (owner, Dec 29: "feeling a little flat"; mockup steps 1-4 approved): make_icon.py, opening scene only
  (the icon is unchanged): flames lit from the door (`fo`/`fi` radial gradients), the door's glow spilling onto them (`spill`,
  screen blend, inside #fire so it reflects), a bevelled gold frame (`g2`, lit/shadow edge lines, `dsh` drop shadow), a soft
  glowing horizon (`hz`, y 702-726, was a hard 14 px red bar) and a calmer reflection (band offsets x0.35, `soft` blur on the
  two reflection groups). Title shadows (opening.js): 0.15 em from the letters by the door to 1.5 em far out (was 0.12 >
  0.6; owner: "too close").
  Then (owner, Dec 29: "a bit laggy"): no SVG filters or blend modes in the scene (the phone redrew them every frame):
  the reflection blur is gone (offsets stay x0.35), the frame's shadow is two faint dark rects, the glow a plain 0.8 fill.
  Measured (6x CPU throttle, 3.5 s of the opening): 80-84 frames, as before the depth change (it had dropped to 70-75).
  Then titles fly ~13% faster (GROW 2.3 > 2.6; owner: "smoother but slower"); the opening's length is unchanged.
- **Owner's Betty log, Dec 29** (current build): every Betty tape marked got Great sound, no wrong songs, about half the
  changes Smooth. Fixes (owner approved): (1) endings still cut short (Brown Eyed Women 5/9/77 > Promised Land, Samson
  4/11/78 > Bird Song, Mama Tried > Cassidy): player.js `RING_MORE` 8 > 12, `RING_DRY` 11 > 14, `OUT_FADE` 4.5 > 7 (the old
  song's crowd at full ~7 s after the analysis' 2 s, then a 7 s fade under the new crowd; still never past the gap less 3 s).
  (2) 5/5/77 Estimated Prophet ran ~2 min of tuning and a tease: its whole measured tail was tuning, and the cut stopped at
  the last loud spot (the tease). `find_tuning.py` `song_end`: with nothing loud in the tail's first 30 s (`TEASE_AFTER`),
  the whole tail is cut; `--teases` applied it only where the cut grows (usual-length guard as before, And We Bid You Good
  Night never): 1972 19 tracks, 1973 1, 1974 4, 1976 9, 1977 23, 1978 14, 1979 19 (most now cut 148 s). (3) **Night roles
  for the app's picks** (owner: the Playing In The Band suggested had the set-break talk): Miracle Set "Choose one for me",
  after best sound, prefers for the set's first song a night it opened, for the last song before the encore a night it closed
  Set 2, for the last song of Set 1 (when a Set 2 follows; owner, same day: "so the set-break banter is from the original tape") a night it closed Set 1 (`breakK`, role 'break'; its talk then runs on, `SET_RING`), for any other song a night where its run ended no set (`nightRole`, `closerK` in wishList), then runs of at most 2
  songs. Hooks: `estimatedSetlist.wishList()`, `nightRole(date, srcPos, want)`. Claude's own song suggestions should follow
  the same rule. Not yet asked: the borrowed lead-in can carry the previous song's talk (Samson 4/11/78), and a first song
  can start on the previous song's applause (Mama Tried 2/26/77, "weird combo").
- **Setlist links without the date** (owner's pick A, Dec 29: the date showed twice): the link under each night in a
  versions/Miracle Set setlist reads "Complete show ›" (`.night-full`; the date stays in its aria-label), the date and venue
  on the row above. Mocked and declined: "Full show ›" on the venue's line (B), the date line itself as the link (C).
- **A complete show rolls into On Tour** (owner, Dec 29: a show played on Relisten can't hand back to the app, so the app's
  own complete shows do): `endOfShow` sends every show but Same song (`isVersions()` and not a Miracle Set) on the road, card
  "That's the show."; opening one (`playOriginal`) says for 6 s "Playin' it right here. When it ends, the tour rolls on."
  (owner's pick 2 of six; declined: a line on the gold band, a first-time half sheet, a note about Relisten's tapes).
- **Where to start a complete show** (owner's pick A, Dec 29): a complete show opened at a song past the first (Complete show
  links, saved songs, Full show) first asks on the "Where should they go?" sheet's look (`startView`, overlay 'start',
  `state.startAsk`, two matching `.hearts-opt`): "Pick up at <song>" / "Right where you are" and "From the top" / "When the
  house lights go down", with the tour line under them (no 6 s note then). A tap outside picks up at the song (`startAt`).
  Opened from the top (Shows, the stub's ticket), no question. Hook `estimatedSetlist.playOriginal`. Owner: no "song 4".
- **Inter retired: Josefin Sans for sentences too** (owner, Dec 29: "consistency is always the thing!"; replaces "Inter for
  sentences" everywhere above): `--body` is Josefin Sans (600, the only weight loaded), the Inter imports are gone. Pop-up
  messages (`#toast`) 600 16 px; clue cards, hot-or-cold, tidbits, after-card venues, set suggestions' heading, credits a
  size up for Josefin's smaller letters. Lettering now: Limelight titles, Josefin song/show names and sentences, Courier Prime
  buttons and labels (Poiret One on the reveal card). A page check found no text left in Inter. The welcome-back message:
  "Tape's cued up where you left it. Tap play." (owner's pick 4 of six).
- **Complete show links in an Estimated Setlist** (owner, Dec 29: like the Miracle Set): with sources shown, each night in
  the Tonight card's and Playing's setlist ends with "Complete show ›" (`mixLink` in `setlistGroups`; a run from one night gets
  one link, opening at its first song, with the start sheet when that isn't the night's opener). Never for a song from the
  mystery night while it's hidden (the "?" rows), which would give the night away. Sources hidden: no links, as before.
- **About vision, shorter, nights and tapes** (owner's pick B, Dec 29): `VISION` reads "Those nights were magic, one of a
  kind, gone the moment the house lights came up. But somebody was rolling tape, and the magic kept." / "So what if a whole
  year of those tapes folded into one night? Between the songs, a door opens onto another night: a different stage, a different
  vibe, and the band carries you through just like they always did." (owner kept both of those from the old version); then (owner, same day) "folded into one show? A door opens onto another night: …" (no "Between the songs"; "show" so "night" isn't said twice; the door then "Step through the door." read as setup and payoff) then "Step through the door." ("kept" as in "keeps", owner asked; "was kept" judged flatter.)
- About introduction (owner, Dec 29): "Think of it as a listening companion to the Archive." (was "a listening companion.")
- **Welcome card matches About** (owner, Dec 29): `WELCOME` opens with the About vision's first paragraph (the nights and the
  tapes), then "Estimated Setlist plays a real show in order, rebuilt from shows across that year. Close your eyes and it's
  one night: …", then "Think of it as a listening companion to the Archive. Follow any song home…". Shown once more to
  everyone: key `estimated-setlist:welcomed-7` (**test init scripts must set welcomed-10 now**: bumped again Dec 30 for "caught the magic").
- Both the About vision and the Welcome card now open "We all have our favorite shows: the ones we were at, and the ones we
  wish we'd been at. Those nights were magic…" (owner's pick A, Dec 29: "Those nights" had nothing to point back to).
- About vision (owner, Dec 29): two questions, "So what if … folded into one show? What if a door opened onto another night: …
  and the band carried you through just like they always did?" (verbs all in the same past tense), then "Step through the door."
- "Close your eyes and it's one night: the crowd, the tuning, a few words from the stage, the next song kicking in." on the
  Welcome card and the About introduction (owner, Dec 30; About said "one show"). Not "onstage banter": between songs only ~10 s
  of crowd and tuning plays, so talk can't be promised; "a few words" keeps it small and true.
- "But somebody was rolling tape and caught the magic." on the About vision and the Welcome card (owner, Dec 30; was "…, and
  the magic kept.", which read as unfinished; "kept the magic" also declined).
- About vision (owner, Dec 30): "Those nights were one of a kind, gone the moment…" ("magic" once, in "caught the magic"); the
  Welcome card the same (key bumped to welcomed-9).
- About (owner, Dec 30): "So what if, like a dream, a whole year of those tapes folded into one show?" and the third paragraph
  opens "Lunacy, right? We know it's not how the tapes were meant to be heard. But as a rabbit hole, it's pretty fun."
- **Tonight setlist rows match Playing's** (owner, Dec 30): `.card.label .preview .song` 9 px padding (was 4) and no line between a
  song and its Complete show link (that selector outranked `.song:has(+ .night-full)`); the line runs under the link as on Playing.
- "…a few words from the stage, and the band finding its way into the next song." (owner, Dec 30; was "the next song kicking in";
  "the next one" read as the next night) on the Welcome card and the About introduction.
- About sections (owner, Dec 30): "Why Estimated Setlist?" (with the shuffle story) now comes before "Foretell the night", so the
  Estimated Prophet nod explains the fortune-telling before it.
- **Mystery page: guessing first, one clue** (owner, Dec 30: two clues plus Warm/Cold was too much, the clues repeated each
  other, and the guesses at the bottom were hard to find; pick A): `mysteryView` puts Your guess, the crossed-off notes,
  Warm/Cold, the clue and Lift the curtain (`guessPanel`) above "The setlist". One clue, the star, "What kind of night was it?",
  always about where, never when (`CLUE_KINDS = { night: ['room', 'region'] }`; season and tour clues and the rose clue are
  gone). A clue must leave at least one wrong choice standing that Warm/Cold hasn't already ruled out (`warmTo`, `hcFits` in
  `pickClue`; owner: a region clue needs more than one choice from that part of the country), else the GIVEAWAY line.
  Opened clue reads "Your clue" (was "Clue 1 of 2"). Old stored `road` clues are ignored.
  The clue appears only after a guess (owner, Dec 30): no locked card, no "Make a guess first" / "Easy now…" message.
- **Curtain note under the question** (owner's pick A, Dec 30: it sat oddly under Lift the curtain): "The curtain lifts by
  itself when the encore starts." is a smaller line in `.myst-sub` (`.myst-rule`), until revealed.
- **Tonight: years on top** (owner, Dec 30, like the Miracle Set): the year buttons (label "Years", was "Pull versions from")
  and Surprise me sit above the show card (`tonightView`, `.tonight-surprise`); Mystery mode stays below it.
- **Car and lock-screen Play picks up where it was** (owner's friend, Dec 30: with the phone plugged into the car, the app
  didn't pick back up in the song after the car restarted). Causes found: (1) the media session's Play and Pause both called
  `togglePlay`, so a car's Play could pause; (2) while a song played from memory, a system pause of the silent stand-in was
  ignored (`if (br) return` in the pause listener), so the app still thought it was playing and the car's Play paused it.
  Now Play only plays (`player.resume()`: unholds, or restarts a suspended audio engine, else loads the song from where it
  was after 1.5 s) and Pause only pauses; a system pause while playing from memory holds the place (`held`, the audio engine
  suspended, `unhold()` carries on from memory with no Archive load; any new song or seek clears it; `selfPauseAt` keeps the
  player's own pauses in `release` from counting). After the app is reopened (`restorePosition`), the media session is set
  at once, so the car's or lock screen's Play can start it. Tested (fake tapes, iPhone path, car.cjs): an unplug held the
  song at 23.8 s and the media session's Play carried on from memory at once; an audio engine stopped without a pause also
  carried on. Not possible: if iOS has closed the app, the car can't wake a web page; reopening it shows the welcome-back toast.
  The friend is on Android; on a try about a week before the report reached us, it picked right back up where he left off.
- About and Welcome card plural (owner, Dec 30: the app does it on Tonight, On Tour and more): "Estimated Setlist takes actual
  Grateful Dead shows and plays them in order, …" (About) and "Estimated Setlist plays real shows in order, each one rebuilt
  from shows across that year." (Welcome). Welcome key not bumped.
- **On Tour: Complete shows and Betty boards only** (owner, Dec 30, mockup approved; two switches on the On Tour card,
  `.sh-sw`, under the year buttons, also while touring: a change retunes after the song on now, `retuneShuffle(mode, 0, o)`).
  Complete shows (`state.shufWhole`, LS `estimated-setlist:shuffle-whole`; `g.shufWhole`): `wholeShowOrder` plays one whole
  real night of the stretch the clock is on, every playable song from its own tape in order (Drums and Space included),
  best sound first (`rec.grade`), then `pickWeight`, never a night already heard on this tour while another is left; one year
  = random nights of that year's tours in turn, through the years = one night per tour, tour by tour. No Save this tour and
  no Complete show links there (no saving complete nights); "Complete show 11/1/77 · Cobo Arena" on Playing. Betty boards only
  (`state.shufBetty`, LS `…shuffle-betty`; shown for 1977, 1978 and through the years, `bettyOk`): only nights with `rec.betty`,
  grouped by year as one stretch ("Betty boards 1977": too few of her nights per tour), song by song needs 2+ nights a year,
  complete shows 1. `tourList(mode, { whole, betty })`, `optsOf(g)`, `shufOpts`; meta carries `shufWhole`/`shufBetty`.
  Tested (Archive blocked, `estimatedSetlist.nextTour`): Betty 1977 complete shows, 8 different nights in a row; 1972 → 1978
  one night per 1972 tour in order; Betty song by song 1978: a 4/11/78 setlist from 10 of her nights. Audio not re-tested:
  songs of one night join as the complete show does, a change of night blends as usual.
- **Betty nights stay as they are** (owner, Dec 30: "keep it at 25"). Archive search that day: items naming her cover about 28
  nights in 1977-78 (we use 25) and about 46 over our years (we use 32); the rest are partial or don't match the setlist.
  Using her tape for the songs it covers on those nights (two-tape machinery) was offered and declined.
- **Pick a tour** (owner, Dec 30, mockup approved): with one year chosen, On Tour shows "Pick a tour": All of <year> and the
  year's real tours (`tourList(mode)`, 3+ recorded nights; label without the year for a single year). A tour picked
  (`state.shufTour`, LS `estimated-setlist:shuffle-tour`, its `tourOf` name; `pickedTour` drops it for another year; `g.shufTour`,
  `g.shufNight`) plays in date order, one night to the next (Complete shows: `wholeNight`; else that night's setlist with songs
  from the tour's other nights: `shuffleOrder(..., { tpl })`, new engine option), then the year's next tour, round the year.
  `tourList(..., { byTour })` keeps real tours even with Betty boards only (her nights of each tour, 1+). A switch flipped
  mid-tour carries on from the tour's next night; a tour tapped mid-song starts after the song on now. Not for 1972 → 1978 /
  1978 → 1972. The chosen year and tour fill in dark on the card (`.sh-card .chip.on`). Saved tours roll on by season (no
  picked tour). Tested (Archive blocked): Spring 1977 complete shows 3/18 > 3/19 > 3/20 > 4/22 … 6/9, then Fall 9/3 …; song by
  song the same order; Betty, Spring then Fall of her nights, round again.
- **On Tour: What to play** (owner's picks A, B, C, Dec 30: "play 1 complete, original show after another"): the Complete
  shows switch is now a choice at the top of the card, "What to play": Rebuilt setlists / Complete shows (`.sh-what`,
  `shuffle-what`, `setShufSwitch(whole, v)`, also while touring, after the song on now). Pick a tour shows only with Complete
  shows (`shufOpts` gives `shufTour` only then). Betty boards only stays a switch (its off track was white on the white card,
  so it didn't look tappable: `.sh-card .switch span` grey now). Playing a complete show (`nightTop`): "On Tour · Fall 1977 ·
  Complete show", then the date, venue, city (+ tape type) large at the top and "Set 1 · Song 1 of 19"; the date/venue lines
  under the song are dropped there. Tested (iPhone 13 emulation): no tour row for rebuilt, 4 for 1977 complete, Betty tap
  toggles, Fall 1977 starts 9/3/77 Raceway Park.
- Betty boards only switch reads "Nights Betty Cantor-Jackson taped from the soundboard: 13 in 1977." (owner's pick 1, Dec 30).
- **On Tour changes start right away** (owner, Dec 31; was after the song playing; "minimize the gap"): any choice tapped
  while touring (What to play, a year or direction, a tour, Betty) retunes as before, then `changeNow(target + 1)`: the
  song on now plays on until the new first song's opening is in memory (`player.openingReady(i)`), then it blends in over
  2 s (`player.play(i, 0, null, { blend: 2 })`, log "changed now"). Never a plain load (silence): if the opening is slow
  the change just comes at the song's end. Paused: the place moves to the new first song. Toasts say "Now: …"; card note
  "it starts right away". Tested (fake tapes, iPhone path, lead.cjs MODE=tour): year tap and Complete shows tap each
  changed in ~2 s, blended from memory, no silence.
- Playing a complete show on tour: the top line reads "Spring 1977 tour · Complete show" (owner's pick 1, Dec 31; "On Tour ·" dropped, the road icon says it). Rebuilt setlists keep "On Tour · Spring 1977".
- **Tape type in dark blue words, no pill** (owner's pick C, Dec 31: the navy SOUNDBOARD pill looked like a button): a
  complete show on tour reads "Spring 1977 tour" on top (one line now), then date, venue, city, then "Complete show ·
  Soundboard" (`.sh-night-what`), then "Set 1 · Song 1 of 20". Rebuilt setlists' card: "Springfield, MA · SOUNDBOARD"
  (`.sh-kind`, plain navy typewriter), like the plain tape type elsewhere on Playing (`.rec-kind`).
- **"Spring tour 1977"** (owner, Dec 31: "the way heads talk"): `tourName` puts the season first everywhere a tour is named with "tour" (Playing's top line, the On Tour page heading, Pick a tour note, toasts, saved tour titles, the clue). Europe '72 tour, the New Year's run 1977 unchanged; bare tour labels ("On Tour · Spring 1977", chips) unchanged.
- The tape type on Playing for other shows (`.rec-kind`: complete shows, sources shown) now matches On Tour's (owner, Dec 31): "· SOUNDBOARD" in bold 12 px typewriter capitals, full strength (white on the blue there, dark blue on On Tour's white card).
- **Complete shows play every night in date order** (owner, Dec 31: "1 show from the beginning of the chosen tour and then
  complete shows in order one after the other"; it had picked a random night of each tour): `nextShuffleOrder` with
  `shufWhole` walks every playable night of the mode in date order (1978 → 1972 backwards), each whole from its one chosen
  tape (soundboard first, as everywhere): from `g.shufFrom` (the tour picked; on a retune also the year's first show; set
  only for the first call, never stored in meta), else on from the last night heard; round again at the end. Betty
  boards only keeps the place (`keepPlace`). Playing shows the night's setlist (`nightSetlist`: "The setlist", set labels,
  the song on now in pink, tap to play, no dates or tape per song) and "Next show <date · venue, city>" once lined up.
  Notes: "Every show of 1977 in order, one night to the next."; through the years "Show by show, in date order, from one end
  to the other." Tested: 1977 2/26 > 2/27 > 3/18 > 3/19…; Fall tour 1977 9/3 > 9/28 > 9/29…; 1978 → 1972 12/31/78 > 12/30 >
  12/28…; switching a rebuilt tour to Complete shows starts at 2/26/77.
- Complete show setlist on Playing: the whole night's setlist (owner, Dec 31; one set at a time was tried and dropped the same day), "Next show" below. Songs are numbered within each set, and the top reads
  "Set 2 · Song 3 of 9" (the encore counts on its own: "Encore · Song 1 of 1").
- **Complete shows keep date order through changes** (owner, Dec 31: on 7/7/78 the setlist showed only Jack Straw and "Next
  show 4/7/78"): a retune while touring (Betty switch, What to play) restarted at the year's/tour's first show, cutting the
  night after the song on. Now only a year or tour just tapped starts at its first show (`restart` in the options to
  `retuneShuffle`); any other change carries on with the next night in date order. `changeNow` waits at most 8 s for the
  new song's opening, then loads it from the Archive (it could otherwise wait to the song's end, leaving the cut night on
  screen). Natural order checked: Summer tour 1978 6/25 > 7/1 > 7/3 > 7/5 > 7/7 > 7/8 > 8/30…. Tester mode changes nothing shown.
- **A new tour shows at once** (owner, Dec 31: after picking a tour, On Tour's Now playing and Playing kept the old song):
  on a change while touring, `swapShuffle` sets `state.cur` to the new first song right away (the screens show the new tour's
  first show and song), while the old song stays in the ears until the new opening is in memory, then blends (`changeNow`,
  guard on `player.current` only; plain load after 8 s). Paused: the place moves to it, so Play starts there. "Next show" is a
  button (`tour-jump` to that show's first song), plain text like other tappable rows (red › taken off, owner). Fake-tape test: screen changed within 0.1 s, sound blended from memory
  at 1.5 s; with the fake Archive stalling, the 8 s fallback loaded plainly (4 s of silence).
- **On Tour: Shuffle by default, gentle drift** (owner, Dec 31, mockup approved; name "Shuffle" for now, "Rebuilt shows"
  offered): "What to play" is Shuffle / Complete shows, and On Tour opens on Shuffle at every app start (`state.shufWhole =
  false`, the stored choice no longer read). Shuffle follows one real setlist at a time (segues whole, no Drums/Space), every
  song from another night of its tour; Pick a tour shows for both modes (`shufOpts` gives `shufTour` either way: that tour's
  setlists in date order, then the year's next tour). One year, no tour: a setlist from each tour in turn, not one followed
  lately (`freshSetlist`, never the same twice in a row). Through the years drifts (`step` in nextShuffleOrder: 20% the same
  tour again, 55% the next, 18% two on, 7% one back; turns at the ends). Playing: "Spring tour 1977 · Shuffle", "Setlist from
  3/18/77 · Winterland", the song's own night as before, Save this tour, then "The setlist from 3/18/77" (`nightSetlist`, each
  row "from <date>", tappable) and "Next setlist <date · venue>" once lined up. Tested: Spring tour 1977 setlists 3/18 > 3/19 >
  3/20 > 4/22…; 1972 → 1978 drifted 3/22/72 > 5/18/72 > 8/22/72 > 10/24/72 > 5/13/73 > 3/15/73 …
- **On Tour tagline now** (owner's pick 2, Dec 31): "Shuffle is back from its first show. Real setlists, songs from across
  the tours. Just press play." (was "Shuffle, back from its first show. Real setlists, songs from any night.")
- **Shuffle setlist rows name their night** (owner, Dec 31): under each song "Winterland · 6/8/77" (was "from 6/8/77"),
  plain grey text, not tappable (a tappable version was built, then dropped: Complete show › at the top already opens it).
- **Discovery ideas kept for later** (owner, Dec 31: "keep the rest should I ever come back to a question like this"; light,
  never official, one line at most per screen, nothing that grades the music): (1) a true song fact under the title on
  Playing ("Played 51 times in 1977", "Back after three years off"), from setlists.json, limited to our years; (3) "Night 12
  of 28 on the Spring tour 1977" under the venue in Complete shows; (4) "Nights like this" when a complete show ends: two
  nearby nights of the tour, one a hidden gem, as taps; (5) "Nights you've heard" on Saved: the real nights your songs came
  from, each opening its complete show. (2) was built: see Hidden gem below.
- **Hidden gem** (owner's pick A, placement 1, Dec 31): nights listeners rate in their year's top quarter (5+ reviews) but
  not among its most played (`nightTier` 'gem': 1977 5/18, 5/19, 5/21, 6/8, 10/2) get "★ HIDDEN GEM" in gold typewriter
  capitals right after the venue (`gemTag(date)`, `.gem-tag`): On Tour's song night, Complete shows' night, and Playing's
  "from <date> · venue" line (sources shown). Needs loved.json and rated.json loaded (blank until then). Not in setlist rows.
  The label is tappable (dotted underline, `gem` action) and opens a half sheet (`gemView`, overlay 'gem', `state.gemAsk`):
  "★ Hidden gem", date · venue, "Listeners on the Internet Archive rate this night among the best of 1977, with 4.8 stars from
  55 reviews, but it gets played far less than the famous ones." (real numbers from rated.json), and "Hear the complete show ›"
  (the Pick up / From the top sheet; left off in Complete shows). A tap outside closes it.
- On Tour tagline (owner's pick 2, Dec 31): "Shuffle is back from its first show. Real setlists, songs from the same tour.
  Just press play." (was "...songs from across the tours.").
- **Setlist on Playing, no repeat of the top** (owner, Dec 31: the "Now playing" row repeated the top of the card): in
  `nightSetlist` the song on now stays pink with its name only (no tag, no venue line), and no tags (an "Up next" tag was
  tried and taken off, owner). Both Shuffle and Complete shows.
- **New tour stays on screen** (owner, Dec 31: after picking a tour, Playing showed only the old song, its setlist cut
  short): `swapShuffle` set `state.cur` to the new first song, but the player's `onTrack` for the old song (still playing
  until the blend) set it back. `changeNow(i)` now sets `state.coming = i` (15 s at most); `onTrack` keeps the screens on it
  while an older entry plays. Tested: tour chip and direction taps show the new setlist (16 rows) at once.
- About and Welcome wording (owner, Dec 31): "...and the boys finding their way into the next song." (was "the band finding its
  way", both places); About then "Stitching tapes from different nights isn't always seamless, so we're smoothing out the rough
  spots as we go." (was only "We're smoothing out the rough spots as we go.", abrupt).
- **Shuffle on Playing shows three songs** (owner, Dec 31): the song on now and the next two of the setlist (numbers and set
  labels count from its start); "Next setlist" shows once the last song of the setlist is among them. Complete shows keep the
  whole setlist. Same day: (a) `savePosition` saves the place the screens show (a paused place moved to a new tour's first
  song, or `state.coming`), not the old song still in the player: a reload after picking a tour came back on the old song
  with a one-song setlist (owner's screenshot, 4/12/78). (b) `freshSetlist`: once every setlist of a tour was followed, the
  one followed longest ago (Betty 1978 repeated 4/7 and 6/4). (c) engine `shuffleOrder`: a song no other night of the tour
  has on its own track comes from the setlist's own night instead of being dropped (Egypt '78 setlists had 1-2 songs).
- **Through the years, tapped** (owner's screenshot, Dec 31: 1972 → 1978 tapped while in 1978 kept playing 1978, and the
  arrow ran over the card's border): a direction tap (`restart`) now starts at its own end (1972 → 1978 at the first tour,
  1978 → 1972 at the last; complete shows from that end's first/last night). The years line keeps 50 px for the arrow
  (`.sh-line` padding right, `.back` left), and a year label that would overlap the one before shows its last year
  ("'76" for 1975–76 after '74) or is left out.
- **On Tour, Dec 31 (owner's screenshot):** (1) the years line spaces the years evenly (was by number of nights), labels on
  their ticks, the dot moving from its year toward the next and sitting on the last year's tick through that year; the arrow
  goes behind the dot (same direction) near the end it heads to (`.behind`). (2) A change while paused: the On Tour page's row
  reads "Go on tour" with the new first song (`state.tourPending`, cleared in `onTrack`) until play is tapped, then "Now
  playing". (3) Shuffle on Playing: heading "Up next" with the next three songs (the song on now is at the top of the card),
  a set label where a new set begins, "Next setlist" once the setlist's end is among them; Complete shows keep the whole setlist.
- **Full opening once a day** (owner, Dec 31, pick 2 after a mockup): the first open of the day (phone's date,
  `estimated-setlist:opening-day`) plays the full opening; later opens that day play `shortOpening()` in main.js: index.html's
  title fades in on black (its own 1.2 s fade), holds to 2 s, then the title fades off the black (0.4 s) and the black into the
  app (0.5 s; owner, Dec 31: the title could be seen over the page as it opened; no white, no glow); a tap skips to the fade. Update/Enhanced reloads still skip the opening. The app now reopens on the
  page you were last on (`estimated-setlist:last-view`, set in `go()` for the five tabs; Playing only with something to play).
  Tested: first open 7.6 s full opening on Tonight; reload 2.8 s, short, back on On Tour.
- **Betty boards only, where she has few nights** (owner's picks, Dec 31; data: 1972 2, 1973 2, 1974 0, 1975 0, 1976 3, 1977
  13, 1978 12 nights the Archive names her): `bettyOk` is 1977 and 1978 only (Through the years no longer counts). With the
  switch on, tapping Through the years or another year plays every night there; the choice stays remembered and applies again
  in 1977/1978. A message for 5 s (`bettyNote`, replaces the "Now the tour…" toast): "No Betty boards from 1974, so Betty
  boards only is off for now. It's back on in 1977 and 1978." / "Betty's boards are mostly from 1977 and 1978, so Betty boards
  only is off for Through the years. It's back on in 1977 and 1978." A pop-up with choices was mocked and declined.
  The On Tour switch shows only for 1977 and 1978 (hidden for Through the years and 1972-76; owner, Dec 31: "keep it hidden",
  after being offered an always-visible switch). The Miracle Set's own Betty switch is separate and unchanged.
- **Progress bar: sideways drags only** (owner, Dec 31: a tap or a scroll swipe near it moved the song): a finger on the
  bar does nothing until it has moved 10 px more sideways than up/down (`BAR_SLOP`); then the spot follows it and the song
  moves on lifting. A tap or a vertical swipe leaves the song alone, and the page scrolls (`touch-action: pan-y`; the
  touchstart block is gone). The phone's own slider `input`/`change` within 1.5 s of a touch on the bar is ignored
  (`touchedBar`). Tested with touch events: tap 0 seeks, scroll swipe 0, sideways drag 1.
- **Changes on tour never cut the song** (owner, Dec 31: changing the years stopped the song dead, then a gap): `changeNow`
  no longer gives up after 8 s and loads from the Archive (that stopped the old song); the old song plays on until the new
  one's opening is in memory, then fades into it (2 s), and if it never comes the old song ends and the new one follows.
  The On Tour row reads "Up next" with the new song while the old one still plays (`changing()`), then "Now playing".
  `state.comingUntil` 180 s. Fake-tape runs: no silence, each change "blend, from memory".
- **Shuffle > Complete shows mid-song** (owner, Dec 31): `wholeFromHere()` (from `setShufSwitch`) makes the tour the complete
  show the song in the ears comes from (`player.current.entry`, not a change still fading in), from that song: the songs
  before it stay, then that night's whole setlist (order = its date), then complete shows in date order. Playing: the same
  file carries on (`player.adopt`, no break); paused: the place moves to that song at the same second. Message 4.5 s: "Now
  playing the complete show: 4/27/77, Capitol Theatre." If the song came from another tape of that night (a second tape),
  the usual change applies (next night, faded in; logged "complete show from here: not the same tape"). Owner's general rule:
  any new choice while music plays must move over smoothly. Fake-tape run: switched at Promised Land 4/27/77, no silence.
  Owner, Dec 31 (later): it started the night over: when `player.adopt` refused the swap (a blend running, a piece loading)
  the code fell back to the usual change, which starts a complete show from its top. Now the tour holds the night from this
  song on only (`night.items.slice(at)`), and a refused swap is tried again each second (up to 60, from whatever song is in
  the ears then); never a restart. Message: "Carrying on with the complete show: 5/9/77, Buffalo Memorial Auditorium."
- **A change on tour fades slowly** (owner, Dec 31: a year change still sounded like the song stopping): `changeNow` plays
  the new song with the old one fading out over 8 s (`CHANGE_OUT`) while the new tape's crowd comes up in 3 s (`CHANGE_IN`;
  player.js `play(..., { blend, din })` through `skipFromMemory`/`jumpFromMemory`/`startBridge`; was 2 s both). Playing on
  tour has a small "Now playing" label over the song (`.sh-state`), reading "Up next" from the tap until the fade is done
  (`changing()`, `state.blendUntil`), as the On Tour row does. Fake-tape runs: "changed now: blend, from memory", no silence.
- **Skips start near the first note** (owner's log, Dec 31: after a skip, "crowd noise for a bit, starts the new song and
  then skips to the beginning of that new song again"; nothing in the log showed a real restart, so likely the 12-14 s of
  crowd and the band's tuning (often a tease of the song) before the real start): a skip from memory (Next, a tap) starts
  `SKIP_PRE` 3 s before the first note (`skipFrom` in player.js: a borrowed lead-in starts near the end of its piece, else
  `trimIn - 3`); changes between songs keep their 12 s. Also `playEntry` cancels a tour change still waiting to fade in
  (`nowTimer`, `state.coming`, `blendUntil`), so a pending change can't override the song the listener picked.
  Fake-tape run: crowd before the song after a skip 14 > 3 s, no silence. If the owner still hears a restart, ask for a
  marked log right after it.
- **Borrowed lead-ins never loaded on the phone** (owner's log, Dec 31: "lots of drops... hardly any good transitions...
  crowd noise before a song stitched to the beginning, always skips"): every next song with a borrowed lead-in (the end of
  the track before it on its tape, `withLeadIn`, ~70% of changes) failed its opening ("Load failed", then "no answer in
  12 s" x3), so at the change the old song was cut, the lead-in loaded plainly (marks read e.g. "Tennessee Jed at 11:37",
  the previous track's time), and the plain element was stitched to the song in memory (a jump). Cause: the tail was asked
  as a suffix range (`Range: bytes=-N`), which isn't CORS-safelisted, so the phone preflights it, and that fails through
  the Archive's redirect to its storage servers (the fake Archive in lead.cjs never preflights, so tests passed). Now
  `fetchTailBytes` (prefetch.js) reads the file's first 64 KB (Xing byte count, else bit rate x the track's length), then
  asks `bytes=N-` to the end; used by the prefetcher (`fetchTail`, job `secs`) and fetchPart. No suffix range anywhere.
  lead.cjs `NOSUFFIX=1` aborts suffix requests like the phone: skips and changes all from memory, no silence.
  The same log: talk / the end of a song before Samson and Estimated Prophet (borrowed lead-ins whose measured gap was
  wrong; left for now), Mississippi Half Step 4/27/77 too loud + poor sound (a samaritano sbefail tape), "constant static
  no matter which recording" (likely the car's Bluetooth; ask to compare on headphones).
- **Tester buttons swapped** (owner, Dec 31, after counting marks over two logs: Great sound 19, Cut off 16, Something else
  12, Smooth change 10, Poor sound 4, others 1-2): "No crowd/tuning on first song", "Not enough crowd/tuning" and
  "Crowd/tuning too quiet" are gone; "Not enough tuning at start" (`start`), "Not enough tuning at end" (`end`) and "Drop
  during song" (`drop`, typed three times under Something else) are in.
- **Owner's log after the lead-in fix** (Jan 1-2): every change loaded from memory ("next song: blend/join, from memory"),
  marks Great sound / Smooth change; one "Not enough tuning at end" on Bertha 5/9/77 into Me And My Uncle: that Bertha
  segues into Good Lovin' on its tape, so its track has no measured end (no applause), and the change was a 2 s crossfade
  at the file's end. Now a song with no measured end fades out over its last 7 s (`NO_CUT_FADE`, `outDur` in player.js)
  when the next song is another tape; the new song's own 12 s of crowd is unchanged.
- **Car static: a fresh audio engine** (owner, Jan 2: "constant static" in the car, great on headphones; the car test, closing
  and reopening the app after connecting, removed it). On iPhone a Web Audio engine made for one output can crackle on
  another. player.js `routeSuspect` is set when the engine goes 'interrupted', when the system pauses the song (car or
  headphones), or on `mediaDevices` 'devicechange'; then the next Play tapped in the app while paused (`toggle({ tap })`,
  main.js `togglePlay(true)` from the Play button and tapping the song you're on) runs `freshEngine()` (closes the old
  AudioContext, new audio elements, no bridge or prepared opening) and plays on from 1 s before the same spot (a plain
  load, ~0.3-2 s). Never from the lock screen or the car's own buttons (a new engine may not start without a tap there).
  Not covered: the car connecting while music already plays (pause and play once in the app). Fake-tape test
  (lead.cjs ROUTE=1): the same second after the fresh engine, then a skip and a join both from memory.
- **Borrowed lead-ins skip the other song's cheer** (owner's log, Jan 2, On Tour: "2 song crowds put together", "2
  beginnings", "another song's ending, crowd noise, new song's crowd, then the beginning"): now that lead-ins load (Dec 31
  fix), every change played the old song's applause, then the last ~12-14 s of the track before the new song on its tape,
  which started 1 s after that other song's last note (its ending cheer). `withLeadIn` now borrows only from
  `BORROW_AFTER` 8 s past that note (room = gap - 8, at least 3 s, else no lead-in: the song starts on its own track);
  engine `hasCrowd` matches (gap - 8 >= 4). And the 7 s fade of a song with no measured end (Jan 2) applies only when the
  new song opens on 7+ s of crowd (He's Gone into The Other One overlapped as music on music); else 2 s.
  Same log: Roses 10/29/77 (Betty) "much quieter than last"; 10/15/77 SMU tape poor sound and a drop after a seek.
- **A bit more crowd before and after** (owner, Jan 2, "without getting into the tease of the next song"): the new song's
  own crowd/tuning `LEAD_MIN`/`LEAD_MAX` 10-25 > 12-28 s (lead.js, mean ~20 s; test updated), the old song's applause
  `RING_MORE` 12 > 16 s and `RING_DRY` 14 > 18 s (player.js), both still capped by the analysed gap less 3 s, so the old
  song never runs into what followed it. Waiting line added (owner's): "Everybody hang loose…".
  On Tour keeps every segue run whole (engine `shuffleOrder`), except around Drums and Space, which On Tour leaves out
  (owner's rule, Dec 21): a run is split there, its songs kept.
- **Fix list for bad tracks** (owner, Jan 2): `public/data/fixes.json`, keyed `<tape id>/<file>` like the trims: `in`,
  `cut`, `gap`, `lead` replace the analysed values; `noBorrow` stops `withLeadIn` (and engine `hasCrowd`) taking crowd from
  the end of that track for the song after it; `why` is a note. main.js `loadFixes`/`applyFixes` merge it into each year's
  trims on load (no rebuild, no analysis run). Workflow: a tester mark names the tape and file-time; find the track (the
  previous track for a borrowed lead-in, e.g. a mark at 17:38 of a new song = the borrowed piece), add an entry with why.
  First two: Deal 4/11/78 (talk borrowed before Samson), Brown Eyed Women 3/20/77 (its ending borrowed before Estimated
  Prophet). Testing tip confirmed with the owner: moving the bar to ~30 s before a song's end is fine for hearing changes.
- **PARKED: video on Ticket Stub** (owner, Dec 22: "let's table the video discussion"; nothing built). Idea: for 80s/90s
  stubs whose songs aren't in our years, a blue "Watch your night while you wait" button in the Sound check box: the
  night's full show on YouTube if filmed, else the closest full show of that tour, else clips of the night's own songs
  (a "Watch from your night" mark under those songs). Opens a dark video screen (YouTube's privacy-enhanced embed, our
  music paused, the turn-your-phone cover off while open, Set 1/Set 2/Encore jump points). Needs a free YouTube Data API
  key from the owner; videos found by a script (length > 2 h = full show, HD, channel, "pro-shot"/"multicam" in title,
  official channels first, only embeddable ones), owner spot-checks a sample, weekly check drops dead links. Trial:
  1987-95, full shows only. Mockup: docs/parked/video-on-ticket-stub.png. Owner to decide on purpose: the one place the
  app would show a real night as it happened.
- **Ticket Stub** (owner's design, Dec 22): on Miracle Set, a dashed line above the card, "You were there. Go again" /
  "Your night, sent back in time." (no "›": owner). It opens a sheet ("Which show were you at?", date like 7/7/89, m/yy,
  a year, or venue/city words); picking a show opens its stub on the Miracle Set page (`state.stub`, "‹ My Miracle Set"
  back): red ticket (M·D·YY in Limelight), the line, then Play my night or, when any song isn't in our years, the blue
  dashed "Sound check's running long" box (owner's pick), Keep my stub in Saved, and the setlist (each song "from <date> ·
  <venue>", or blue "not in our years yet"). Picks (`stubPicks`): best grade, then most-played night (lovedScore), each
  night once, a segue partner from the same night, never the show itself (our lane: Relisten plays whole nights). Every
  setlist 1965-95 is text only, public/data/setlists.json (~70 KB gzipped) from `scripts/build_setlists.py` (gdshowsdb,
  cached in .cache/). No recordings for 1979-95: post-70s songs wait (owner: "leave out post 70s songs for now"). Plays
  as versions (wishMaker, wish false, title "Ticket Stub"). Saved: "Ticket Stubs" (LS `estimated-setlist:stubs`).
  The show's own night is used only for a song played on no other night we have (owner, Dec 22: "if they were played in
  the 70s" they should go). Two shows on one day: keys 1968-03-08-0 / -1, `day` is the date. A song played in our years
  with no clean recording reads "no clean recording yet". Of 494 shows whose songs were all played 1972-78, 485 play.
  Finding the show is on the Miracle Set page itself (`state.stubFinding`, `stubFinder`), not a bottom sheet (owner, Dec 22:
  the sheet sat under the iPhone keyboard): label "Your show" and the box lift to the top while typing (liftSearch).
  Full-play count by song name: every 1972-78 show, a few from the 60s and early 70s, about half of 1979, almost no 80s/90s.
- **Saved wording** (owner, Dec 22): tagline "The keepers. Setlists, tours, songs and stubs worth another spin." (owner's pick;
  no "tape": it implies whole original shows); the Shows list is "Estimated Setlists", each "Setlist of <date> <venue>"; a
  complete original night saved by an older version isn't listed (kept in storage). "Stubs" anticipates Ticket Stub.
- **Redundancy cleanup** (owner, Dec 21): the song on now in Song by song has no "Whole night ›" (the card's "Hear this
  whole night ›" above it does that); the last-tour card has no Save (see above); and the unused code is gone: the Shows
  list (`showsView`, year-browse, pick-show), the Songs tab (`songsView`, `songListView`, `songNightsView`, `playPicks`,
  song-* actions), Arrange my set (`arrangeBlock`, wish-arrange/-another), the old boys panel (`boysBlock`), Fill out the
  night (`shape-fill`) and the unused after-comparing actions. Notes above that describe those are history. `lineUp`,
  `fillNight`, `songIndex` and the engine's functions stay (used by Line it up and Fill it out).
- **Gold coin on the Miracle Set page** (owner, Dec 21): the coin beside "My Night · N songs" is gold (`coin(id, { gold: true })`
  in coin.js: gold face, dark lettering pressed in); the coin elsewhere (the tab animation) stays the sky's blue.
- **Crowd borrowed from the track before** (owner, Dec 21: 10/9/77 Estimated Prophet came in "too fast" after Mama Tried
  2/26/77 in a Miracle Set): tapes are often split right on a song's first note, so its own track has no crowd (found for
  about 40-60% of tracks) while its crowd and tuning sit at the end of the track before it on the tape. find_tuning.py now
  writes `lead` (seconds before the music, under 4) for those tracks; only the `lead` marks were added to the trims files
  (a full rerun shifted older values, trained on fewer years then, so those were kept). main.js `withLeadIn`: where the show
  changes nights onto such a song, the queue entry starts on the last seconds of the previous track (only its measured crowd:
  `gap` less 1 s, and not when its `cut` is over its `gap`, i.e. the next song begins on it; a separate tuning track for a
  tape's first track) so the new night has about `LEAD_IN` 8 s of its own crowd, then joins the song on the same sample, the
  way the first song's tape tuning does (`introAt`/`introLen`/`leadIn`, `tail` segments in player.js, now at any night
  change; `prepareBridge` takes the piece from the file's end and the song after it from its opening in memory; `fileIn` and
  `adopt` find a song's file when one setlist has the piece and the other not). Only where files join with no break.
  Tested with fake tapes shaped like that one (music from the first second, 15 s of crowd at the end): before, no crowd at
  all between Mama Tried and Prophet; now ~8 s, blend then same-sample join from memory, no silence (iPhone and desktop).
  Owner, Dec 21: Loser 5/19/77 into Me And My Uncle 4/23/77, "too fast". That tape keeps its applause on separate unlisted
  tracks (2-3% of song changes), so Loser's file ends dry (no measured `gap`). After a song with no measured crowd at its end
  the borrowed lead-in is `LEAD_DRY` 11 s instead of 8 (`withLeadIn`, `prev.trimGap`).
- **1975–76 and 1979** (owner, Dec 21): setlists from gdshowsdb, matched (1975 4 shows 100% of songs with audio, 1976 41 /
  96%, 1979 75 / 74 with a recording, 96%; misses mostly Drums, Space, Jam). 1975 (the touring break) and 1976 share one
  button, "1975–76". Off until their trims are in (owner: seamless first): the trims and features workflows were started
  for 1975 1976 1979 on Dec 21; then merge the `trims` branch, fetch `features-YEAR` into `features/`, run
  `scripts/find_tuning.py 1975 1976 1979` (add them to its default list and `usual_lengths`), and set `ready: true`,
  drop `hidden` for 1975-76. **1979 stays off the site for now** (owner, Dec 21), data and trims kept.
- **Search boxes lift to the top while typing** (owner, Dec 21: on the Miracle Set the matches were hidden under the
  keyboard and the bar with the check mark above it): focusing any `input.search` scrolls it to the top of the screen
  (below the clock: safe area + 30 px, measured with a probe; again at 350 and 700 ms, after the phone's own scroll) and
  `body.typing` gives the page 75vh of room below, taken away 0.8 s after the box loses focus (so a tap on a match lands
  first). `liftSearch` at the end of main.js. Tested (iPhone 13 size): box at the top, six matches under it, a tap picks one. The box's label ("Add a song") comes up with it, so it isn't under the blur (owner, Dec 21).
- **Blue at the bottom of the black title** (owner, Dec 21, from the icon: a flash of blue at the bottom after the title
  fades in, before the scene). Not reproducible in Chromium (every frame black until the scene). Two likely iPhone causes
  removed: the manifest's `theme_color` was navy (now black; main.js still switches the meta theme to navy once the app
  shows), and style.css switched `color-scheme` to light as soon as the stylesheet arrived (about then); now only on
  `html.shown`. Awaiting the owner's check.
- **On Tour** (owner, Dec 21): Shuffle is called "On Tour" everywhere in the app (tab with a road running to a half sun with rays, no horizon line (owner, Dec 21; was a route line between two dots), page title,
  "Go on tour" (was "Start the tour", owner), "Now playing · On Tour", "Open On Tour"); code names (`shuffle*`, view 'shuffle') stay. Notes above that
  say Shuffle mean On Tour.
- On Tour tagline (owner's pick 2 of four, Dec 21: a nod to shuffle, not judgy): "Shuffle, back from its first show. Real running orders, songs from any night. Just press play." (owner; was "Like shuffle, if shuffle knew the setlist.", then "...if shuffle had ever been to a show.")
- **No tab bar during the title page** (owner, Dec 21: the bottom tabs flashed while the title loaded): index.html hides
  `#app` until `html.app-on`, which main.js adds when the opening reaches full white (or once styled when it's skipped).
  Tested: tab bar hidden through the opening, shown with the app.
- **Mystery key above the encore** (owner, Dec 21): "? = the mystery night" sits once per setlist on the right, just
  under the last song's line before "Encore" (end of the setlist when there's none; `setlistGroups`, `.set-key`); the
  keys under the Now playing header and on the Mystery page are gone. Its ? is the same size as the dates column's
  (16 px bold red typewriter). Wording D (owner, Dec 21): "from the mystery night ?", the ? in the same column as the songs' ?s (`.src-key b`, min-width 1.2em, centred; measured 351-370 px for both).
- **Turn-your-phone icon** (owner's pick B, Dec 21: the old one's arrow curled down and its line sat at the bottom, read
  as upside down): an upright phone outline, two curved arrows around it (`#turn` in index.html). The island line was taken off later the same day (owner: "simpler, more universal").
  The cover shows only in landscape; an installed Android app is locked upright, so there it appears only in a browser tab.
- **"+ Add to Miracle Set" on Saved** (owner, Dec 21: red on the sky was too bright and hard to read): the same text link
  in white (a pill button was tried and declined: "not another button"); "In your Miracle Set ✓" white at 80%.
- **Tonight tab icon** (owner, Dec 21): an Art Deco proscenium (`stage` in icons.js: stepped frame, the stage opening inside,
  a straight stage line wider than the frame) instead of the house. Tried and declined the same day: an arch with a scalloped
  valance and curtains ("looks weird"), curtain versions, and a curved stage edge (owner: "a straight line instead").
- **Saved tab icon** (owner's pick F, Dec 21): a rose seen from above, four rings of scalloped petals (3, 4, 5, 6), each ring turned to sit between the one below (`rose` in icons.js). A spiral centre was declined ("causing problems"); hidden-line versions after a photo were drawn but F was kept. The heart stays for saving a song. The Saved page's "Make a Miracle Set from my N songs" button has the rose too (owner).
- **Playing tab icon** (owner, Dec 21): a steam engine seen from the front (`train` in icons.js: smokestack, round
  face with the headlight, cowcatcher) instead of the music notes. A side view with a puff of smoke was "too cute".
- **Miracle Set tab replaced Shows** (owner, Dec 21, after mockups; tabs: Tonight, Playing, Miracle Set, On Tour, Saved): the
  Shows list (pick a night to rebuild, "Original" buttons) overlapped with Relisten and is gone from the tabs (`showsView`
  stays, unused; `go('shows')` opens the Miracle Set). Tonight is unchanged: Surprise me / the year buttons deal a random
  real setlist (owner: one job per tab: Tonight the app chooses, Miracle Set you choose; picking a specific night was left
  out, it would spoil Mystery mode). The tab (`coin` icon) opens `wishView`, now a tab page with the gear (no "‹ Shows").
  Tab labels 11 px, one line ("Miracle Set" fills its tab at 375 px). About intro: "in the Miracle Set tab".
  **The coin animation** (owner, Dec 21) plays the first time the tab is opened each day (`coinWaveDue`, set or no set), and
  on "Play my Miracle Set" for a newly made set (`wish.fresh`: set whenever the set is saved empty, i.e. a new set or after
  Clear; cleared at its first Play). On Play the music starts inside the tap and the coin plays over it (the first song's
  ~10 s of crowd runs under the animation). On Play the water covers the whole screen from the first frame (`cover` in playCoinWave; owner, Dec 21: the playing
  screen showed through), and the playing screen appears only as the white lifts. Not on a song's ▶. The Miracle Set page fetches the openings of its first 8
  songs with a night ahead (`firstOpening`, from 10 s before the first note), so Play starts from memory: tested with fake
  tapes (iPhone path), first sound 0.28 s (was 1-1.3 s with a 0.6 s fake Archive; 2-9 s on the real one), no silence.
- **Desktop testing** (owner, Dec 21: "no one will use it there"): test on the iPhone path; the desktop path is a quick
  extra check only when a change touches the shared player code.
- **Long show titles wrap inside the card** (owner, Dec 21: "5/9/78 Onondaga County War Memorial" and "9/15/78 Gizah
  Sound and Light" ran past the card's edge): the title had been kept on one line for the Lift button beside it, which
  has since moved to the bottom; it wraps again (checked at 375/390/430 px).
- **When the coin's animation plays** (owner, Dec 21: "I don't want the animation to get overused"): only when the
  Miracle Set is empty (starting a new one), and at most once a day (`coinWaveDue`, `estimated-setlist:coin-day`); a set
  with songs opens at once from the coin. The Shows tab always opens the shows list (Claude's advice, owner agreed).
- **Wish Set is now the Miracle Set** (owner, Dec 21): every word in the app (page title, buttons, band, toasts, Shows
  tagline, Saved button, About intro, credits "Miracle Set: Greg"); the coin reads MIRACLE along the top of the rim and SET
  along the bottom (`coin.js`), everything else on it unchanged, so the spinning coin matches. A set started before the
  rename shows the new name, its setlist label too ("Your Miracle Set", `setGhost`; owner, Dec 21). Code names (`wish*`, `estimated-setlist:wish`) stay as they are. The credits'
  second line stacks up to 429 px wide (was 389) since "Miracle Set: Greg" is longer. Notes below that say "Wish Set"
  mean the Miracle Set.
- **Live Wish Set edits** (owner, Dec 21: "can you change the order while playing?"): any edit while the Wish Set plays
  (drag, add, take out, years, arrangement; `saveWish` calls `liveWish` after 400 ms) applies to it at once: songs heard
  stay, the song on now (and the rest of a segue run under way) carries on, the songs to come follow the edited set, and
  a "Choose one for me" song keeps its night. `player.adopt` swaps the setlist under the playing song; it now also works
  while streaming (desktop/Android) when the new setlist keeps the same stretch of tape (`sameStretch`). Mid-blend it
  refuses, so `liveWish` puts things back and retries each second (40 tries). Paused: the new setlist at the same spot.
  `playWish` split into `wishList` (with `given` nights) and `wishMaker`. Tested with fake tapes (iPhone and desktop
  paths, an edit 8 s before a change, paused): the new order played, every change blended from memory, no silence.
- **Close 3 nights** (owner, Dec 21: "no way to turn off the same song, 3 nights"): the Saved song's button already
  toggled the card, but nothing said so and the ✕ beside it deletes the song; while open it now reads "Close 3 nights".
- **The gear on every tab page** (owner, Dec 21): Shows, Songs and Saved have the About gear too, on the title's line
  (`.top.tab-top`, `.title-line`), the tagline full width under it; not on Wish Set / My Night or the Mystery page.
- **The coin's way in** (owner's design, Dec 21, mockup version 4 approved): tapping the Wish Set coin on Shows plays
  `src/coinwave.js` (`playCoinWave`): the coin appears in the centre and grows to 230 px (readable), turns clockwise twice
  flat on the screen, dips, and 32 overlapping relief ripples spread from its edge (one every 0.08 s) while the page
  darkens to water blue; then light rises from the centre to white (the opening's peach/pink edge), My Night opens under
  it and the white lifts. About 6.4 s; a tap jumps to the white; Reduce Motion goes straight to My Night. Owner's steps,
  in order: "begin in the center, enlarge, spin in circles clockwise not as if flipped, ripple, white"; "more ripples".
- **Arrange my set** (owner's design, Dec 21, mockup approved): on the Saved tab, "Make a Wish Set from my N songs"
  (`wishFromHearts`, 2+ hearted songs) adds each hearted song from the night it was hearted (a song from a mystery night
  not yet revealed stays out; songs already in the set or in a run already there are skipped). The Wish Set (2+ songs) has
  "Arrange my set": As I added them / Like a real night (`bestNights` in the years picked: the night that played the most
  of the songs, most played night on a tie; "Another night ›" steps to the next, `nightSkip`; songs it didn't play go to
  their usual spot, tagged "usual spot") / Usual <year> order (the one year picked, else the year most of the set's nights
  come from) / Usual order, all years. engine.js `songSpots` (each song's places per set, 0..1), `usualSpot` (its most
  common set, median place), `arrangeSets`; units are segue runs named by their first song, so segues stay together.
  Stored as `arrange` in `estimated-setlist:wish`; the items keep the order they were added in. It plays in that order
  with Set 1 / Set 2 / Encore labels (`playWish`). Test in engine.test.js.
- **Joins only where the tape runs on** (owner asked, Dec 21, whether Wish Set changes were guarded against drops): the
  player joined any two songs of one recording sample-to-sample with no trims, even when they weren't back to back on the
  tape (a Wish Set or an arranged set, e.g. Jack Straw then Brown Eyed Women, both 5/8/77): a hard cut with the full
  applause and tuning. `playQueue` now gives each entry a `run` (one stretch of tape: it carries on only when the song
  follows the last one on that night's setlist, songs with no audio between allowed) and player.js uses it as `rec`, so
  those are a change of night: trimmed to ~8 s of crowd and blended from memory. Original nights are unchanged (one run).
  Test in engine.test.js. Checked with fake tapes (40 s crowd before each song), iPhone and desktop setups, a Wish Set with
  two non-adjacent 5/8/77 songs, a night change, Scarlet > Fire and a Choose-one-for-me: every change from memory or
  streamed, 8-9 s of crowd, no silence.
- **Songs with a real ending** (owner's log, Dec 21: on 11/17/78, Shakedown Street from 8/31/78 was cut off and Mama
  Tried came in: on 8/31 it ran straight into Good Lovin', so its track ends mid-music; the log showed it played to the
  end of the file, no drop). A song or run that stands alone on the template now comes, when another night has one, from a
  night where it also stood alone: real start and ending first, then a real ending, then any (`cleanEdges` in engine.js,
  after Best sound, before the opener preference; a deliberate addition to rules 3 and 5). Measured over 5 seeds of every
  show: songs with no real ending 3-7% > under 1%, no real start 3-6% > about 1% (the rest: no night played them alone).
  Test in engine.test.js.
- **Shows tab years** (owner, Dec 21): one button per year (1972, 1973, 1974, 1977, 1978; no 1972–74 group there) and
  several can be on at once (`state.browseYears`, `shownYears`, action `year-browse`; one always stays on); the list holds
  every show of the years on. Buttons are tightened (`.chips.withcoin.years`) so the coin still fits after 1978 at 375 px.
  The Tonight page's "Pull versions from" chips keep the 1972–74 group.
  Short labels ('72, '73 …) were mocked up and declined (owner, Dec 21): the full years fit at 375 px.
- **Titles clear of the blurred top** (owner, Dec 21: the Tonight title and others were blurred at the top): from the icon
  (`html.app`) every page (`#view`: Tonight, Now playing, Shows, Songs, Saved, Wish Set), the Mystery page (`.myst`) and
  the after-comparing card start at the safe area + 30 px, like the About sheet and Update ready (iOS blurs the strip
  under the clock and island; `max(20px, safe area)` put titles inside it). Safari tabs are unchanged.
- The Tonight card's title in a mystery reads "Estimated Setlist", the app's name, under the red "Mystery mode" line, and so do the mini player, a saved mystery on the Saved tab ("Estimated Setlist · 1977 / not yet revealed"), the Mystery page title and the Now playing banner ("Playing an Estimated Setlist · 1977 · can you name it?"); every "Back to…" button reads "Back to your Estimated Setlist" (`backName`). Owner, Dec 21: was "Mystery show", then "Estimated Show".
- **Vision statement** (owner's idea and opening words, Claude's draft 1, look A, Dec 21): the About sheet now opens with
  two paragraphs ("Of course we all have our favorite shows... the same band carrying you through."; the second combines options 3 and 4 (time folding a year into one; "Somewhere between the songs, the door at the back of the bus would open onto another night"; owner: "hall" became "bus", "Every time a song ended" made more mysterious, "quietly swing open" declined), no door picture (owner), owner, Dec 21: the first draft's "same setlist on a different night" was dropped, the band never did that) and a red Limelight line "Step
  through the door." (`.vision`), then the dotted rule with the red diamond, then the introduction. Look B (thin Poiret One)
  was offered and not picked.
- About sheet's bottom button stays "Back to the show" either way (owner, Dec 21, after trying "Back to the music" / "Back from the lobby"); it closes the sheet.
- Vision statement, later (owner, Dec 21: the bus and the door mixed metaphors): "Somewhere between the songs, a door opens onto another night" (no bus, present tense; "the bus" stays only in "been on the bus for years"). Then "a different stage, a different vibe" (was "crowd"; owner wanted mood and energy in a word).
- Vision statement wording (owner, Dec 21): "Those nights are magic and one of a kind" (was "sacred and irreplaceable").
- About, "Foretell the night" (owner's pick B, Dec 21: "Every show" was wrong, only Tonight's Estimated Setlist is a mystery): now opens "The app opens on Tonight, with an Estimated Setlist already waiting: a real show's running order, each song taken from a different night. Which show it is stays a mystery..." and ends "(Or turn off Mystery mode.)" (owner shortened it from "(Rather know from the start? Turn off Mystery mode on the Tonight page.)"). "each song through a different door" was declined as too heavy on the metaphor.
- About, "In good company" (owner's pick 1 of three, Dec 21: short, casual, never judgy about the other apps): after "Why Estimated Setlist?", before the settings rule: the Archive keeps the tapes, Relisten plays any night start to finish, "We're big fans of both", this app "takes a different trip". Owner, later: Relisten "is the place to hear any night start to finish, with every tape of it to choose from", and "each song from a separate night" (was "another"). Then "takes you on a different trip" (was "takes a different trip", owner).
- About introduction (owner, Dec 21): the second paragraph now ends "...start to finish. Or, you can create that dream
  setlist. There's always another door to open, another show to find; whether it's the way they actually played it, or the
  way you imagined they did." (replaces "There's always another door to open."; "they way" read as "the way").
- About, "Why Estimated Setlist?" (owner, Dec 21): "The band first played it on February 26, 1977, the very show that opens
  this app's 1977 shelf." (checked: 2/26/77 is the first 1977 show and has Estimated Prophet); later "the very show that opened their 1977 tour" (owner: no "shelf"); "The app's artwork" (was "picture"). "…the way we all know they should?" (was "do", owner). Then "...That's where it all began." (owner; the dots added later).
- About introduction opens "Estimated Setlist takes an actual Grateful Dead show and plays it in order" (owner, Dec 21; "real" before that;
  was "…Dead setlist…"); "discover shows you've never heard" became "fall for a version you've never heard" (owner's pick; then "the whole concert,
  start to finish" and "another tape to find" (was "show" both times, owner).
- About wording pass (owner approved 8 suggestions, Dec 21): "same year" (was "same era"), "Or build your dream setlist
  with the Wish Set coin on the Shows page.", a colon before "whether it's the way…", "longtime head", "so they flowed
  together the way we all know they do?", Best sound "Picks songs…", Keep segues "played that segue", "MIT license".
- About, "Why Estimated Setlist?" second paragraph (owner's pick A, Dec 21) now opens: "Shuffle on streaming apps (was "on the streaming apps", owner) works
  great for most bands. With the Dead, not so much: one random song and the spell is broken. As a longtime head, Matthew
  got to wondering (was "stumbled upon an idea"; then "As a longtime head" became "As someone who's
  been on the bus for years", owner's pick 5, after briefly trying 4, "After years of listening to these tapes"). What if, when shuffling, …" (replaces the "keep the random shuffle… from breaking the spell" wording below).
- About (owner, Dec 21): "Why Estimated?" is now "Why Estimated Setlist?" (the owner wrote "Why Estimated Playlist?"; the
  app's name was used, and the owner confirmed "Keep Setlist"). After its first paragraph, a second in the owner's words: "As a long time head,
  Matthew stumbled upon an idea to guard against the jarring random shuffle on streaming apps... like we all know they do?" (owner, later: "the songs chosen come from an actual show" became "the songs felt like a set, not just a string of
  songs", "pretty cool" became "pretty fun", and "when in shuffle" became "when shuffling", "to guard against the jarring random shuffle on
  streaming apps, which usually..." became "to keep the random shuffle on streaming apps from breaking the spell: it usually...")
  then "As a historical record it's lunacy, but as a social thing, it's pretty fun." (moved there from Foretell the night;
  plain sentence, no attribution). The sheet ends with credits under the disclaimer, on one line (owner; `.credits`, nowrap,
  a touch smaller on narrow phones; now two centred lines, owner's pick B of three: "Concept and Graphic Design: Matthew" over "Wish Set: Greg · Engineering: Claude"; then in the Recordings/Setlists lettering, 15 px typewriter #222, owner: "bolder but
  unified"; each credit stays whole, and under 390 px the second line's two credits stack, so three centred lines): "Graphic Design: Matthew ·
  Engineering: Claude".
- About, "Why Estimated?": the beams carry "the titles of the songs" (was "the names of the old venues"; owner, Dec 20, to match the opening, which flies song titles).
- A show picked on the Shows tab is revealed (it was a mystery before: owner, Dec 20); Reshuffle keeps a revealed show
  revealed and a mystery a mystery (`keepMystery: true`).
- Reshuffle, Surprise me, Mystery mode (guesses, Reveal, automatic reveal at the encore), and saved rebuilds
  (in the browser's localStorage).

Not yet verified:
- Real audio plays on the owner's iPhone (confirmed Dec 18, with Enhanced playback off). Still to check
  with them: wrong songs, lock-screen playback, and whether Enhanced playback can work on iPhone
  (turn it on in About, press play, and if it fails ask for the copied playback log).

**Owner's top priority (Dec 23): seamless transitions.** The owner will keep listening and send playback logs; use each
to improve the joins between songs. **Done Dec 26:** the About sentence on transitions is in (see "About: one tape").
The playback log names every song as it starts ("▶ song 2: Mississippi Half Step · 10/14/77 Hofheinz Pavilion · soundboard ·
<tape id>", `noteSong` in main.js) and keeps 1500 lines (was 80), so the owner can note a change by its songs ("Mexicali
into Me and My Uncle had a jump") and it can be found in a long listen. Copy the log copies it all.

**Owner's listen, Dec 23 (a Miracle Set, log from before song names):** notes: Fire > Jam "harsh jump"; Jack-A-Roe > Brown
Eyed Women "rough jump, no crowd noise or tuning"; Brown Eyed Women > Estimated Prophet "too quick"; Estimated Prophet > He's
Gone "huge jump, no transition". Log: no drops, every change from memory; night changes onto a borrowed lead-in joined the
song only 4-6 s after the blend began (so ~2-5 s of the new room heard). To do, confirm with the next named log: more
crowd before the new night's first note (less overlap with the old song's fade), a softer change when neither tape has
crowd, and why a Miracle Set lets songs that segued (Estimated > He's Gone) come from different nights.

Open ideas the owner asked about (Dec 21), not started; the owner decides:
- **Transitions, still to refine** (Claude's list, most useful first): (1) the owner's real-phone listening with the
  playback log; (2) count tracks with no start/end analysis and spot-check the worst trims; (3) loudness measured per
  song, not one sample per tape; (4) a longer, gentler fade where a segue had to be broken (~4% of songs); (5) starting
  3 nights / a Wish Set while a show plays cuts instead of blending; (6) trims for 1989-90.
  Confirmed to the owner: there is no canned crowd sound; all crowd/tuning comes from the two real tapes at each change.
- **Share a Miracle Set** (owner asked, Dec 21; mocked up, then held for the fan test, owner's choice): a "Share my
  Miracle Set" button under Play opens the phone's share sheet with a link that carries the set itself (date + track
  position per song, "Choose one for me" songs with the night last given; no server, no accounts). Opening the link
  shows the set marked "Shared with you" with Play it / Make it mine; the friend's own set is untouched unless they
  tap Make it mine. Links must keep working through later changes, so settle the Miracle Set's format first.
- **App stores** (owner asked what it takes; advice given, nothing done): finish phone tests and the small fan test
  first. Android: Google Play account ($25 once), PWABuilder package, privacy policy, closed test with 12+ testers for
  14 days, listing. iPhone: Apple Developer Program ($99/year), Capacitor wrapper built on a Mac (Xcode), background audio
  and lock-screen controls, TestFlight, listing; expect review questions on music rights / the band's name (guidelines
  4.2 and 5.2). The brief's trademark check and the hobby-or-business decision come first.

Next up (Phase 2, in rough order):
1. Collect the owner's phone-test feedback: wrong songs, gaps between songs, songs that won't load.
   Fix wrong-song problems in the alias table and matcher in `scripts/build_data.py`, rebuild the data,
   and check the match reports.
2. Seamless playback is built. `src/mse.js` streams a run of same-tape files into one Media Source track,
   trimming the MP3 padding from each file's LAME header (measured seamless in Chromium; `tuning.decoderDelay`
   is 0). `src/player.js` alternates two decks and crossfades 2 s between nights (a straight cut on iOS).
   If streaming fails (e.g. no CORS), it falls back to plain playback for the session.
   Not yet confirmed: real archive.org CORS for fetch(), Safari/iOS (ManagedMediaSource), and lock-screen playback.
3. More eras: the 1972–74, 1989–90 and "Any era" chips exist but are disabled (`ERAS` in `src/main.js`).
   Each needs its year files from gdshowsdb, `npm run data`, a review of the match report, then `ready: true`.
4. Share with a small group of fans (the brief's Phase 2 test).

The app was renamed **Estimated Setlist** by the owner (the brief calls it Ghost Setlist). The trademark check
from the brief still applies. Open decisions belong to the owner (brief section 8): free hobby project or business, which eras come next, and other bands.

## Project map

| What | Where |
| --- | --- |
| Song-picking engine, rules 1–8 | `src/engine.js` |
| Engine tests (one or more per rule, plus every real show) | `test/engine.test.js` |
| UI: all screens, Mystery, Saved, Shuffle | `src/main.js`, `src/style.css`, `src/icons.js` |
| Opening, encore curtain, background relief, psychedelic mode, Wish Set coin animation | `src/opening.js`, `src/curtain.js`, `src/psych.js`, `src/trip.js`, `src/coinwave.js` |
| Player: two decks, crossfades, Web Audio route, fallback | `src/player.js` |
| Background loading of song openings, tape level measurement | `src/prefetch.js` (tests: `test/level.test.js`) |
| Seamless streaming of same-tape runs (MP3 header reader) | `src/mse.js` (tests: `test/mse.test.js`) |
| App data loaded by the browser | `public/data/era-<year>.json` |
| Data builder (setlists + Internet Archive matching) | `scripts/build_data.py` |
| Track start/end analysis (runs in GitHub Actions) | `scripts/analyze_trims.py`, `.github/workflows/trims.yml` |
| Per-show matching report, to review after a data rebuild | `data/match-report-*.md` |
| Source setlists (gdshowsdb YAML, MIT; `data/gdshowsdb/` in jefmsmit/gdshowsdb) | `data/<year>.yaml` |
| Deploy (tests, build, GitHub Pages on every push to `main`) | `.github/workflows/pages.yml` |
| Screenshots of the screens | `docs/screenshots/` |

## Commands

```bash
npm install
npm test          # must pass before pushing
npm run dev       # local dev server
npm run build     # static site in dist/
npm run data      # rebuild public/data from gdshowsdb + archive.org (pip install pyyaml; needs archive.org access)
```

Pushing to `main` deploys automatically within about a minute. Check it with `gh run list -R matthewreyn-bit/Estimated-Set`.

## Things that will trip you up

- **Cloud sessions need network access** to `archive.org` to rebuild the data. Archive.org redirects audio
  to `*.archive.org` storage hosts, which a session usually can't reach, so playback can only be tested
  in a real browser (or with stubbed audio in Playwright).
- **Track-title matching is the riskiest part.** Titles vary ("Playin'", "Scarlet >", "E: U.S. Blues").
  Recordings include tuning tracks and filler from other shows, and setlists sometimes leave out a
  Drums or Space that the tape has. The matcher aligns tracks to the setlist in order. Always read the
  match report after changing it.
- A song is only taken from a night where it has its own audio track (`cleanAudio` in the engine).
  Don't loosen this, or extra songs will play.
- The app must not use band logos or artwork, or suggest it is official (brief section 6). The colours
  and fonts are in `src/style.css` `:root` (Josefin Sans 600 for song titles since Dec 19, after Righteous and Federo, which the owner found stodgy; Inter; Limelight for the app name). The background
  is the icon's dusk sky (`--sky`, a fixed `body::before` layer because iPhones ignore fixed backgrounds),
  and the tab bar is the water with a red horizon line (`--sea`).
- The repo is **public**, which free GitHub Pages requires. Keep personal details out of it.

## App icon

`design/icon.svg` is generated by `scripts/make_icon.py` (edit the script, then `python3 scripts/make_icon.py`): fire on the ocean at dusk, a golden door frame in it, glowing white to pink inside, shafts of light from the door with venue names running along them over the flames (Limelight font, OFL, in `design/fonts/`, embedded in the SVG), all reflected in the water as sliced ripples with gold rings; no lyrics text, no band artwork. `public/apple-touch-icon.png` (180), `icon-192.png`, `icon-512.png`,
`favicon-32.png` and `design/icon-1024.png` are rendered from it with Playwright Chromium. If the owner
sends their own 1024×1024 PNG, resize it to those files. The manifest used `"display": "browser"` (Safari, where lock-screen
playback was confirmed), but the owner's iPhone opened the icon full screen anyway; since Dec 20 it says `"standalone"`
so the phone uses the manifest's black background for the launch screen. Check lock-screen playback from the icon.
