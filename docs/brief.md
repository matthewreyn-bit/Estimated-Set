**Ghost Setlist**

Build brief: same setlist, different nights


# 1. What the app does

Ghost Setlist picks a real Grateful Dead concert and plays its setlist
in order, from the first song to the encore. Every song, though, comes
from a different night of the same era. A Colgate 11/4/77 setlist might
open with a Bertha from Buffalo and a Brown Eyed Women from Hollywood,
Florida. Songs that were played as one continuous piece, like Scarlet
Begonias into Fire on the Mountain, always stay together and come from
one night.

It replaces the random shuffle that most streaming apps fall back on
when a show ends. Instead of a pile of unrelated songs, the listener
gets a show with real shape: an opener, a first set, a second-set jam
and an encore.

**Who it is for:** Deadheads who know the shows and enjoy comparing
versions, and newer fans who want a guided way into the archive.

# 2. Version 1 features

## Must have

- **Surprise me (the default):** the app picks a template show from the
  chosen era and builds the setlist.

- **Choose a show:** the listener can pick a specific template show from
  a list or by date.

- **Era choice:** 1977 and 1978 at launch. Other eras are added as data
  is checked.

- **Segues kept together:** any run of songs joined by segues (\>) comes
  from a single night that played the same run.

- **Source on every track:** each song shows the date, venue and city it
  came from.

- **Real audio:** each song streams from the Internet Archive recording
  of that night.

- **Player controls:** play, pause, next, previous, and tap a song in
  the setlist to jump to it.

## Should have

- **Mystery mode:** the template show is hidden until the encore. The
  listener can guess, then reveal it.

- **Reshuffle:** rebuild the same show from a new set of nights.

- **Saved shows:** keep a rebuilt setlist to play again.

## Later

- **Any era:** pull versions from across the band’s whole history.

- **More bands:** the same logic for other bands with deep live
  archives.

- **Phone apps:** iPhone and Android versions in the app stores.

# 3. How songs are picked

These are the rules the working prototype already follows. A developer
should keep them exactly.

1.  Load the template show’s setlist: its songs, set breaks, encore and
    segue marks.

2.  Split it into blocks. A block is one song, or a run of songs joined
    by segues.

3.  For each block, look for another show in the era that played the
    same songs back to back. If one or more did, pick one at random and
    take the whole run from that night.

4.  If no show played the whole run, take the longest part that some
    show did play, then continue with the rest.

5.  For a single song, pick a random show in the era that played it.
    Avoid the night used for the previous song when possible, and never
    use the template show itself if another version exists.

6.  **Drums** comes from the same night as the song before it, so the
    jam flows naturally.

7.  **Reprises:** when a song returns later in the setlist (a Playin’ in
    the Band or St. Stephen “sandwich”), use the same night as its first
    half if that night also had the reprise.

8.  If no other night has the song, use the template show’s own version
    and label it.

# 4. Screens

| **Screen**     | **What it shows**                                                                                                                                  |
|----------------|----------------------------------------------------------------------------------------------------------------------------------------------------|
| Tonight (home) | The chosen template show, a preview of its first songs, Play, Reshuffle, the Mystery mode switch, era choice, and Surprise me.                     |
| Now playing    | The current song, the night it came from, a “segue kept” note when relevant, playback controls, and the full setlist with each song’s source date. |
| Mystery mode   | The setlist with the template show hidden, guess buttons, and a Reveal button. Reveals automatically when the encore starts.                       |
| Shows          | Browse and choose template shows by era and date. (Later.)                                                                                         |
| Saved          | Rebuilt setlists the listener kept. (Later.)                                                                                                       |

Design mockups of the first three screens and a working web prototype
already exist and should be treated as the starting point.

# 5. Data and audio

## Setlists

- **Open Grateful Dead setlist databases** (for example the gdshowsdb
  project on GitHub) cover every show with songs in order. Segue marks
  must be included; they are essential to the app.

- **The Carnegie Mellon setlist archive** was used for the prototype’s
  nine sample shows from 1977. It lists songs but not segues.

- **Internet Archive item details** also include track lists for most
  recordings and can fill gaps.

## Audio

- **Internet Archive, Grateful Dead collection.** Most shows have one or
  more recordings. At the band’s request, soundboard recordings are
  streaming-only and audience recordings can be downloaded. Ghost
  Setlist only streams, which fits both.

- **Choosing a recording:** when a night has several recordings, prefer
  a soundboard, then the most-played audience recording.

## The tricky part: matching song names

Track names vary from recording to recording (“Scarlet Begonias-\>”,
“Scarlet \>”, “Scarlet Begonias (1)”). The app needs a cleanup step that
maps every variant to one standard song name, and that also handles
tracks that contain two songs at once. Plan real time for this. It is
the part most likely to cause wrong songs to play.

# 6. Look and feel

| **Element**  | **Value**     | **Notes**                                                                                                    |
|--------------|---------------|--------------------------------------------------------------------------------------------------------------|
| Name         | Ghost Setlist | Working name. No app by this name turned up in a quick search (December 2026). Needs a full trademark check. |
| Blue (main)  | \#1F4FA3      | Backgrounds, headers, links.                                                                                 |
| Deep blue    | \#0F1D3D      | Mystery mode and dark backgrounds.                                                                           |
| Red (accent) | \#D42A2A      | Play buttons, segue arrows, set labels.                                                                      |
| White        | \#FFFFFF      | The setlist “card” and body text on blue.                                                                    |
| Display font | Righteous     | Rounded 1970s display lettering, for the name, show titles and song names.                                   |
| Body font    | Inter         | Song sources, buttons and small text.                                                                        |

The red, white and blue palette is a nod to the band’s colors. The app
must not use the band’s logos or artwork (such as the skull and
lightning bolt), the words “Grateful Dead” or “Dead” in its name, or
anything that suggests it is official. Describing which band’s
recordings it plays is fine.

# 7. Build in phases

| **Phase**           | **What gets built**                                                                                                                                      | **Done when**                                                                  |
|---------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------|--------------------------------------------------------------------------------|
| 1\. Web app         | The three main screens with real Internet Archive audio for 1977–78. Runs in a phone’s web browser; no app store needed.                                 | A full rebuilt show plays from start to finish with correct songs and sources. |
| 2\. Polish and test | Mystery mode, reshuffle, saved shows, more eras. Shared with a small group of fans for feedback.                                                         | Testers use it again without being asked, and wrong-song errors are rare.      |
| 3\. Next step       | Decide the path: a free app, a contribution to an existing open-source player such as Relisten, or a pitch to Nugs (who run the official Play Dead app). | A decision, backed by real users and a working demo.                           |

# 8. Decisions still open

- Final name, after a trademark and domain check.

- Free hobby project or business. Charging money or running ads would
  almost certainly need a license for the recordings; a free app does
  not.

- Which eras come after 1977–78.

- Whether to add other bands, and when.

This brief is a plan, not legal advice. Before any public or paid
release, check the Internet Archive’s terms of use and talk to an IP
attorney about the name and the pitch.

# 9. How to use this brief

Give this document to Claude Code or a developer as the starting point,
along with the prototype. A good first request:

> *“Read the Ghost Setlist build brief. Build Phase 1 as a web app: load
> 1977 setlists with segue marks from an open Grateful Dead setlist
> database, follow the song-picking rules in section 3 exactly, and
> stream each song from the Internet Archive. Start by showing me the
> plan and the data you found before writing the app.”*

Asking for the plan first keeps you in the product-owner seat: you
approve the direction before any code is written, then test each piece
as it arrives.
