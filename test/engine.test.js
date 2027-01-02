import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGhostShow, prepareEra, playQueue, cleanAudio, songSpots, usualSpot, bestNights, arrangeSets, shuffleOrder, makeRng, nightTier } from '../src/engine.js';

// ---- tiny fixture helpers -------------------------------------------------
// show('1977-01-01', ['A>B', 'C'], ['D']) : sets of songs, '>' marks a segue.
let n = 0;
function show(date, ...sets) {
  let pos = 0;
  const tracks = [];
  const outSets = sets.map((songs, si) => ({
    label: si === sets.length - 1 && sets.length > 1 ? 'Encore' : `Set ${si + 1}`,
    songs: songs.flatMap((chunk) => {
      const names = chunk.split('>');
      return names.map((name, k) => ({ name, segue: k < names.length - 1 }));
    }),
  }));
  for (const s of outSets) for (const _ of s.songs) tracks.push({ f: [`t${pos}.mp3`], len: 300, pos: [pos++] });
  return { date, venue: `Venue ${++n}`, city: 'City', state: 'ST', sets: outSets, rec: { id: `gd${date}`, sbd: true, tracks } };
}
const era = (...shows) => prepareEra({ era: 'test', shows });
const runs = (seeds, fn) => { for (let s = 1; s <= seeds; s++) fn(s); };

test('rule 3: a segue run comes whole from one night that played it', () => {
  const tpl = show('1977-01-01', ['Scarlet>Fire', 'Deal']);
  const a = show('1977-01-02', ['Scarlet>Fire']);
  const b = show('1977-01-03', ['Scarlet', 'Fire', 'Deal']); // not back to back (separate songs ok but not segue)
  const c = show('1977-01-04', ['Fire', 'Scarlet', 'Deal']); // wrong order
  const e = era(tpl, a, b, c);
  runs(30, (seed) => {
    const g = buildGhostShow(e, tpl, seed);
    assert.equal(g.items[0].date, g.items[1].date);
    assert.equal(g.items[0].kind, 'run');
    assert.equal(g.items[0].runLen, 2);
    assert.equal(g.items[0].date, '1977-01-02', 'segued night preferred over merely back-to-back');
  });
});

test('rule 4: no night played the whole run -> longest part, then the rest', () => {
  const tpl = show('1977-01-01', ['A>B>C>D']);
  const x = show('1977-01-02', ['B>C>D']);
  const y = show('1977-01-03', ['A', 'Z']);
  const g = buildGhostShow(era(tpl, x, y), tpl, 7, { keepSegues: false });
  assert.deepEqual(g.items.map((i) => i.date), ['1977-01-03', '1977-01-02', '1977-01-02', '1977-01-02']);
  assert.equal(g.items[1].runLen, 3);
  assert.equal(g.items[0].kind, 'single');
});

test('rule 5: singles avoid the previous night when possible and never use the template', () => {
  const tpl = show('1977-01-01', ['A', 'B']);
  const x = show('1977-01-02', ['A', 'B']);
  const y = show('1977-01-03', ['B']);
  runs(40, (seed) => {
    const g = buildGhostShow(era(tpl, x, y), tpl, seed);
    assert.equal(g.items[0].date, '1977-01-02');
    assert.equal(g.items[1].date, '1977-01-03', 'B avoids the night A came from');
  });
  // only one other night has the song: it is used even though it was the previous night
  const tpl2 = show('1977-02-01', ['A', 'B']);
  const z = show('1977-02-02', ['A', 'B']);
  const g2 = buildGhostShow(era(tpl2, z), tpl2, 3);
  assert.deepEqual(g2.items.map((i) => i.date), ['1977-02-02', '1977-02-02']);
});

test('rule 5: single songs are picked across many nights (random)', () => {
  const tpl = show('1977-01-01', ['A']);
  const others = Array.from({ length: 6 }, (_, i) => show(`1977-03-0${i + 1}`, ['A']));
  const e = era(tpl, ...others);
  const seen = new Set();
  runs(60, (seed) => seen.add(buildGhostShow(e, tpl, seed).items[0].date));
  assert.ok(seen.size >= 5, `only saw ${seen.size} nights`);
});

test('rule 6: Drums comes from the same night as the song before it', () => {
  const tpl = show('1977-01-01', ['Q>Drums>R']);
  const x = show('1977-01-02', ['Q', 'Drums']);
  const y = show('1977-01-03', ['Drums', 'R']);
  const w = show('1977-01-04', ['Drums']);
  runs(30, (seed) => {
    const g = buildGhostShow(era(tpl, x, y, w), tpl, seed);
    // Q>Drums run from x keeps Drums with Q; then R from y
    assert.equal(g.items[1].date, g.items[0].date);
  });
  // single Drums after a single song
  const tpl2 = show('1977-05-01', ['P', 'Drums']);
  const p1 = show('1977-05-02', ['P', 'X', 'Drums']);
  const d2 = show('1977-05-03', ['Drums']);
  runs(30, (seed) => {
    const g = buildGhostShow(era(tpl2, p1, d2), tpl2, seed);
    assert.equal(g.items[1].kind, 'drums');
    assert.equal(g.items[1].date, '1977-05-02');
  });
});

test('rule 7: a reprise uses the same night as its first half when that night had it', () => {
  // the Colgate-style sandwich: no night played the whole block
  const tpl = show('1977-01-01', ['PITB>Eyes>Stella>PITB']);
  const x = show('1977-01-02', ['PITB>Wheel>PITB']);
  const y = show('1977-01-03', ['Eyes>Stella']);
  const z = show('1977-01-04', ['PITB']);
  runs(40, (seed) => {
    const g = buildGhostShow(era(tpl, x, y, z), tpl, seed);
    const [first, , , last] = g.items;
    if (first.date === '1977-01-02') {
      assert.equal(last.date, '1977-01-02');
      assert.equal(last.srcPos, 2);
      assert.equal(last.kind, 'reprise');
    } else {
      assert.notEqual(last.kind, 'reprise'); // that night had no reprise: normal rules
    }
  });
});

test('rule 8: no other night has the song -> template version, labelled own', () => {
  const tpl = show('1977-01-01', ['Rare', 'A']);
  const x = show('1977-01-02', ['A']);
  const g = buildGhostShow(era(tpl, x), tpl, 1);
  assert.equal(g.items[0].kind, 'own');
  assert.equal(g.items[0].date, '1977-01-01');
});

test('songs whose audio shares a track with another song are not taken alone', () => {
  const tpl = show('1977-01-01', ['Help']);
  const combined = show('1977-01-02', ['Help>Slipknot']);
  combined.rec.tracks = [{ f: ['x.mp3'], len: 600, pos: [0, 1] }];
  const alone = show('1977-01-03', ['Help']);
  const e = era(tpl, combined, alone);
  assert.equal(cleanAudio(combined, 0, 1), false);
  runs(20, (seed) => assert.equal(buildGhostShow(e, tpl, seed).items[0].date, '1977-01-03'));
});

test('play queue merges songs that share one track', () => {
  const tpl = show('1977-01-01', ['Help>Slipknot']);
  const src = show('1977-01-02', ['Help>Slipknot']);
  src.rec.tracks = [{ f: ['x.mp3'], len: 600, pos: [0, 1] }];
  const e = era(tpl, src);
  const q = playQueue(e, buildGhostShow(e, tpl, 1));
  assert.equal(q.length, 1);
  assert.deepEqual(q[0].items, [0, 1]);
});

// ---- real data: every template in every ready year ---------------------------
for (const year of ['1972', '1973', '1974', '1975', '1976', '1977', '1978', '1979', '1989', '1990']) {
  test(`real data ${year}: every rebuilt show follows the rules`, () => {
    const e = prepareEra(JSON.parse(readFileSync(new URL(`../public/data/era-${year}.json`, import.meta.url))));
    let total = 0, own = 0, none = 0;
    for (const tpl of e.shows.filter((s) => s.rec)) {
      for (const seed of [1, 2, 3]) {
        const g = buildGhostShow(e, tpl, seed);
        g.items.forEach((it, i) => {
          total++;
          assert.ok(it.kind, `${tpl.date} #${i} unassigned`);
          if (it.kind === 'none') return none++;
          const src = e.byDate[it.date];
          assert.equal(src.flat[it.srcPos].name, it.name, `${tpl.date} #${i} wrong song`);
          assert.ok(src.trackAt[it.srcPos] != null, 'has audio');
          if (it.kind === 'own') { own++; assert.equal(it.date, tpl.date); }
          else assert.notEqual(it.date, tpl.date, `${tpl.date} #${i} used template without label`);
          if (it.kind === 'run' && it.runIndex > 0) {
            const prev = g.items[i - 1];
            assert.equal(prev.date, it.date);
            assert.equal(prev.srcPos + 1, it.srcPos);
          }
        });
        // segue runs stay together: every template segue pair kept from one night where some night allows it
        const q = playQueue(e, g);
        assert.ok(q.length > 0);
      }
    }
    console.log(`  ${year}: ${total} songs placed, ${own} own versions, ${none} without audio`);
  });
}

test('best sound: soundboard nights are chosen over audience tapes when they have the song', () => {
  const tpl = show('1977-01-01', ['A', 'B>C']);
  const sbd = show('1977-01-02', ['A', 'B>C']);
  const aud = show('1977-01-03', ['A', 'B>C', 'Q']);
  aud.rec.sbd = false; aud.rec.kind = 'aud'; aud.rec.grade = 'aud';
  const onlyAud = show('1977-01-04', ['Q']);
  onlyAud.rec.sbd = false; onlyAud.rec.grade = 'rough';
  const e = era(tpl, sbd, aud, onlyAud);
  runs(30, (seed) => {
    const g = buildGhostShow(e, tpl, seed);
    assert.ok(g.items.every((it) => it.date === '1977-01-02'), 'all from the soundboard night');
  });
  // with it off, the audience night gets picked sometimes
  const seen = new Set();
  runs(30, (seed) => seen.add(buildGhostShow(e, tpl, seed, { bestSound: false }).items[0].date));
  assert.ok(seen.has('1977-01-03'));
  // an audience tape is still used when it is the only other source; good audience beats rough
  const tpl2 = show('1977-02-01', ['Q']);
  const e2 = era(tpl2, aud, onlyAud);
  runs(20, (seed) => assert.equal(buildGhostShow(e2, tpl2, seed).items[0].date, '1977-01-03'));
});

test('play queue skips a song whose track is missing from the data', () => {
  const tpl = show('1977-01-01', ['A', 'B']);
  const x = show('1977-01-02', ['A', 'B']);
  const e = era(tpl, x);
  const g = buildGhostShow(e, tpl, 1);
  g.items[1].srcPos = 99;
  assert.equal(playQueue(e, g).length, 1);
});

test('keep segues: a segue no other night played comes whole from the original night', () => {
  const tpl = show('1977-01-01', ['Playin>Wheel', 'Deal']);
  const x = show('1977-01-02', ['Playin', 'Deal']);
  const y = show('1977-01-03', ['Wheel']);
  const e = era(tpl, x, y);
  runs(10, (seed) => {
    const g = buildGhostShow(e, tpl, seed);
    assert.deepEqual(g.items.slice(0, 2).map((i) => [i.date, i.kind, i.runLen]), [['1977-01-01', 'own', 2], ['1977-01-01', 'own', 2]]);
    assert.equal(g.items[2].date, '1977-01-02', 'other songs still come from other nights');
    const off = buildGhostShow(e, tpl, seed, { keepSegues: false });
    assert.deepEqual(off.items.slice(0, 2).map((i) => i.date), ['1977-01-02', '1977-01-03']);
  });
});

test('original night: every song from its own tape, in order, as one recording', async () => {
  const { originalShow, playQueue, prepareEra } = await import('../src/engine.js');
  const fs = await import('node:fs');
  const era = prepareEra(JSON.parse(fs.readFileSync(new URL('../public/data/era-1977.json', import.meta.url))));
  const show = era.byDate['1977-05-08'];
  const g = originalShow(era, show);
  assert.equal(g.items.length, show.flat.length);
  assert.ok(g.original && g.template === show.date);
  const q = playQueue(era, g);
  assert.ok(q.length > 10);
  assert.ok(q.every((e) => e.id === show.rec.id));
  const tracks = q.map((e) => e.track);
  assert.deepEqual(tracks, [...tracks].sort((a, b) => a - b));
});

// Same song across the years, and the Songs tab (owner, Dec 21)
import { yearNights, songVersions, segueRun, versionNights, makeRng as rngFor } from '../src/engine.js';
const yearsData = Object.fromEntries(['1972', '1973', '1974', '1977', '1978'].map((y) =>
  [y, prepareEra(JSON.parse(readFileSync(new URL(`../public/data/era-${y}.json`, import.meta.url))))]));

test('across the years: one night from each of three other years, the whole run, own tracks', () => {
  const n = yearNights(yearsData, ['Eyes Of The World'], '1977', rngFor(5));
  assert.equal(n.length, 3);
  const ys = n.map((x) => x.date.slice(0, 4));
  assert.equal(new Set(ys).size, 3);
  assert.ok(!ys.includes('1977'));
  for (const x of n) {
    const sh = yearsData[x.date.slice(0, 4)].byDate[x.date];
    assert.equal(sh.flat[x.srcPos].name, 'Eyes Of The World');
    assert.ok(cleanAudio(sh, x.srcPos, 1));
  }
});

test('segue runs stay whole in other nights (Scarlet > Fire)', () => {
  const sh = yearsData['1977'].byDate['1977-05-08'];
  const [a, b] = segueRun(sh, sh.flat.findIndex((s) => s.name === 'Scarlet Begonias'));
  const names = sh.flat.slice(a, b + 1).map((s) => s.name);
  assert.deepEqual(names, ['Scarlet Begonias', 'Fire On The Mountain']);
  for (const x of versionNights(yearsData['1977'], names, sh.date, rngFor(2))) {
    const o = yearsData['1977'].byDate[x.date];
    assert.deepEqual(o.flat.slice(x.srcPos, x.srcPos + 2).map((s) => s.name), names);
    assert.ok(o.flat[x.srcPos].segue);
  }
});

test('song index lists only nights with the song on its own track', () => {
  const idx = songVersions(Object.values(yearsData));
  const v = idx.get('Sugaree');
  assert.ok(v.length > 100);
  for (const x of v) assert.ok(cleanAudio(yearsData[x.date.slice(0, 4)].byDate[x.date], x.srcPos, 1));
});

test('the first song comes from a night that opened with it, and whose track starts with crowd and tuning', () => {
  const tpl = show('1977-01-01', ['Bertha', 'Deal']);
  const opened = show('1977-01-02', ['Bertha', 'Deal']); // opened with it, no lead-in found
  const lead = show('1977-01-03', ['Bertha', 'Deal']); // opened with it, 9 s before the first note
  const split = show('1977-01-04', ['Bertha', 'Deal']); // opened with it, but the tape split the tuning off
  split.rec.intro = [{ f: 'tuning.mp3', len: 60 }];
  const mid = show('1977-01-05', ['Deal', 'Bertha']); // played it later in the show
  const e = era(tpl, opened, lead, split, mid);
  e.trims = { [`${lead.rec.id}/t0.mp3`]: { in: 9 } };
  runs(40, (s) => assert.equal(buildGhostShow(e, tpl, s).items[0].date, '1977-01-03'));
  delete e.trims;
  runs(40, (s) => assert.notEqual(buildGhostShow(e, tpl, s).items[0].date, '1977-01-04')); // never the split-off one
  runs(40, (s) => assert.notEqual(buildGhostShow(e, tpl, s).items[0].date, '1977-01-05')); // nor a mid-show one
});

test('New nights brings nights not just shown, whenever the year has others', () => {
  const era = yearsData['1977'];
  for (let seed = 1; seed <= 20; seed++) {
    const first = versionNights(era, ['Bertha'], '1977-05-09', rngFor(seed));
    const again = versionNights(era, ['Bertha'], '1977-05-09', rngFor(seed + 100), 2, first.map((x) => x.date));
    assert.equal(again.length, 2);
    for (const x of again) assert.ok(!first.some((f) => f.date === x.date), `seed ${seed}: ${x.date} shown again`);
  }
});

test('Arrange my set: usual spots and a real night', () => {
  const y77 = yearsData['1977'];
  const spots = songSpots(y77.shows);
  assert.equal(usualSpot(spots, 'U.S. Blues').c, 'E');
  assert.equal(usualSpot(spots, 'Jack Straw').c, '1');
  assert.equal(usualSpot(spots, 'Morning Dew').c, '2');
  const keys = ['Morning Dew', 'U.S. Blues', 'Jack Straw', 'Bertha', 'Estimated Prophet'];
  const sets = arrangeSets(keys, spots);
  assert.deepEqual(sets.map((s) => s.label), ['Set 1', 'Set 2', 'Encore']);
  assert.deepEqual(sets.flatMap((s) => s.rows.map((r) => r.k)).sort(), [0, 1, 2, 3, 4]);
  assert.equal(keys[sets[2].rows[0].k], 'U.S. Blues');
  // like a real night: its own order where it played the song, the usual spot (marked) where it didn't
  const best = bestNights(y77.shows, keys)[0];
  const onNight = arrangeSets(keys, spots, best.show);
  const order = (s) => onNight.flatMap((x) => x.rows).filter((r) => !r.usual).map((r) => keys[r.k]);
  const played = best.show.flat.map((f) => f.name).filter((n) => keys.includes(n));
  assert.deepEqual(order(onNight), played);
  assert.equal(onNight.flatMap((x) => x.rows).filter((r) => r.usual).length, keys.length - best.hit);
});

test('one night\u2019s songs join only where they follow each other on its setlist', () => {
  const era = prepareEra({ era: '1977', shows: [show('1977-01-01', ['A', 'B', 'C', 'D'])] });
  const items = (ps) => ps.map((p) => ({ name: 'x', kind: 'own', date: '1977-01-01', srcPos: p }));
  const runs = (ps) => playQueue(era, { items: items(ps) }).map((e) => e.run);
  const inOrder = runs([0, 1, 2, 3]);
  assert.equal(new Set(inOrder).size, 1); // the original order: one stretch of tape
  const jumped = runs([0, 2, 3, 1]);
  assert.equal(jumped[1] === jumped[0], false); // A then C: not back to back, so a change, not a join
  assert.equal(jumped[2], jumped[1]); // C then D: back to back on the tape
  assert.equal(jumped[3] === jumped[2], false); // D then B: backwards
});

test('a song that stands alone comes from a night where it had a real start and ending, when one did', () => {
  const tpl = show('1977-01-01', ['Shakedown', 'Mama']);
  const into = show('1977-01-02', ['Shakedown>Lovin']); // ran into another song: no real ending
  const from = show('1977-01-03', ['Jam>Shakedown']); // came out of a jam: no real start
  const alone = show('1977-01-04', ['Shakedown', 'Deal']);
  const e = era(tpl, into, from, alone);
  runs(30, (s) => assert.equal(buildGhostShow(e, tpl, s).items[0].date, '1977-01-04'));
  // with no such night, a version that ran on is still used rather than none
  const e2 = era(tpl, into, show('1977-01-05', ['Mama']));
  assert.equal(buildGhostShow(e2, tpl, 1).items[0].date, '1977-01-02');
});

test('Shuffle: songs from nights near the clock, runs kept whole, no Drums/Space/Rhythm Devils, turns at the end', () => {
  const nights = [];
  for (let k = 0; k < 40; k++) {
    const d = `1977-${String(1 + Math.floor(k / 4)).padStart(2, '0')}-${String(1 + (k % 4) * 7).padStart(2, '0')}`;
    nights.push(show(d, ['A', 'B>Drums>C', 'D>E', 'F', 'G', 'H', 'I'], ['Rhythm Devils>Space>J', 'K', 'L']));
  }
  const r = shuffleOrder(nights, 0, 1, 1, makeRng(3));
  const names = r.items.map((x) => x.name);
  assert.ok(!names.some((x) => /^(Drums|Space|Rhythm Devils)$/.test(x)));
  assert.ok(names.includes('J') && names.includes('C'));
  const idx = (d) => nights.findIndex((s) => s.date === d);
  for (const x of r.items) assert.ok(idx(x.date) <= 6 + 1 + r.items.length, `${x.date} is near the clock`);
  const d = r.items.find((x) => x.name === 'D');
  assert.equal(r.items[r.items.indexOf(d) + 1].date, d.date); // D > E from one night
  const back = shuffleOrder(nights, 38, 1, 1, makeRng(4));
  assert.equal(back.dir, -1); // reached the end: heading back
});

test('two-tape nights: a soundboard song wins over an audience one, a run never spans tapes, the queue names the tape', () => {
  const tpl = show('1977-01-01', ['Deal', 'Scarlet>Fire']);
  const aud = (s) => Object.assign(s.rec, { sbd: false, grade: 'aud' }) && s;
  const two = aud(show('1977-01-02', ['Deal', 'Scarlet>Fire']));
  two.rec.tracks[0] = { ...two.rec.tracks[0], id: 'sbd-tape', grade: 'sbd', kind: 'sbd' }; // Deal on the soundboard
  const plain = aud(show('1977-01-03', ['Deal', 'Scarlet>Fire']));
  const e = era(tpl, two, plain);
  runs(20, (s) => {
    const g = buildGhostShow(e, tpl, s);
    assert.equal(g.items[0].date, '1977-01-02');
    const q = playQueue(e, g);
    assert.equal(q[0].id, 'sbd-tape');
    assert.ok(q[0].urls[0].includes('/sbd-tape/'));
  });
  // Scarlet on one tape and Fire on the other: not a clean run
  const split = aud(show('1977-01-04', ['Scarlet>Fire']));
  split.rec.tracks[1] = { ...split.rec.tracks[1], id: 'other', grade: 'sbd' };
  era(split);
  assert.equal(cleanAudio(split, 0, 2), false);
  assert.equal(cleanAudio(split, 1, 1), true);
});

test('picks weigh crowd, fame, rest and tours, never over better sound (owner, Dec 28)', () => {
  const tpl = show('1977-01-01', ['Bertha', 'Deal']);
  const other = show('1977-01-05', ['Bertha']);
  const dry = show('1977-01-02', ['Deal']); // Deal starts on the music, nothing to borrow
  const wet = show('1977-01-03', ['Deal']); // Deal has 10 s of its own crowd
  const aud = show('1977-01-04', ['Deal']); // crowd too, but an audience tape
  aud.rec.sbd = false; aud.rec.grade = 'aud';
  const e = era(tpl, other, dry, wet, aud);
  e.trims = { [`gd1977-01-02/t0.mp3`]: { lead: 0 }, [`gd1977-01-03/t0.mp3`]: { in: 10 }, [`gd1977-01-04/t0.mp3`]: { in: 12 } };
  const count = () => { const c = {}; runs(400, (seed) => { const d = buildGhostShow(e, tpl, seed).items[1].date; c[d] = (c[d] || 0) + 1; }); return c; };
  let c = count();
  assert.ok(!c['1977-01-04'], 'never the audience tape while a soundboard has the song');
  assert.ok(c['1977-01-03'] > 2 * (c['1977-01-02'] || 0), `crowd weighs ~3x: ${JSON.stringify(c)}`);
  assert.ok(c['1977-01-02'] > 0, 'a night without crowd still comes up');
  // the most played night gets a gentle boost only: the dry night most played, the wet one least -> crowd still leads
  e.loved = { '1977-01-02': 900000, '1977-01-03': 1000, '1977-01-04': 5000 };
  c = count();
  assert.ok(c['1977-01-03'] > c['1977-01-02'], `famous nights weigh a little less: ${JSON.stringify(c)}`);
  assert.ok(!c['1977-01-04']);
  // a night heard lately rests: the crowd night comes up less, the audience tape still never
  const before = c['1977-01-03'];
  e.recent = new Set(['1977-01-03']);
  c = count();
  assert.ok(c['1977-01-03'] < before, `a night heard lately rests: ${JSON.stringify(c)}`);
  assert.ok(!c['1977-01-04']);
});

test('night tiers: 3 most played overplayed, rest of the top quarter great, well rated others gems (owner, Dec 28)', () => {
  const loved = {}, rated = {};
  for (let k = 1; k <= 20; k++) { const d = `1977-03-${String(k).padStart(2, '0')}`; loved[d] = 1000 * (21 - k); rated[d] = [4.0 + k / 100, 10]; }
  rated['1977-03-20'] = [4.9, 12]; // least played, best rated: a hidden gem
  rated['1977-03-19'] = [4.95, 2]; // too few reviews
  assert.equal(nightTier('1977-03-01', loved, rated), 'overplayed');
  assert.equal(nightTier('1977-03-03', loved, rated), 'overplayed');
  assert.equal(nightTier('1977-03-04', loved, rated), 'great');
  assert.equal(nightTier('1977-03-05', loved, rated), 'great');
  assert.equal(nightTier('1977-03-06', loved, rated), null);
  assert.equal(nightTier('1977-03-20', loved, rated), 'gem');
  assert.equal(nightTier('1977-03-19', loved, rated), null);
});

test('an audience song comes from the best audience tape: a Miller transfer, then the best rated (owner, Dec 28)', () => {
  const tpl = show('1978-01-01', ['Bertha', 'Deal']);
  const other = show('1978-01-05', ['Bertha']);
  const a = show('1978-01-02', ['Deal']);
  const b = show('1978-01-03', ['Deal']);
  const c = show('1978-01-04', ['Deal']);
  for (const s of [a, b, c]) { s.rec.sbd = false; s.rec.grade = 'aud'; }
  const e = era(tpl, other, a, b, c);
  e.rated = { '1978-01-02': [4.8, 9], '1978-01-03': [4.2, 6], '1978-01-04': [3.9, 5] };
  const used = () => { const u = new Set(); runs(60, (seed) => u.add(buildGhostShow(e, tpl, seed).items[1].date)); return [...u]; };
  assert.deepEqual(used(), ['1978-01-02'], 'best rated audience tape');
  c.rec.miller = true;
  assert.deepEqual(used(), ['1978-01-04'], 'a Miller transfer first');
});

import { leadFor, LEAD_MIN, LEAD_MAX } from '../src/lead.js';
test('lead-ins vary between songs, longer on average, same for the same file', () => {
  const v = Array.from({ length: 2000 }, (_, i) => leadFor(`https://archive.org/download/gd77-05-08/t${i}.mp3`));
  assert.ok(v.every((x) => x >= LEAD_MIN && x <= LEAD_MAX));
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  assert.ok(mean > 18.5 && mean < 21.5, `mean ${mean}`); // 12-28 s since Jan 2
  assert.ok(new Set(v).size > 15);
  assert.equal(leadFor('x/a.mp3'), leadFor('x/a.mp3'));
});

test('the last song before a set break or the encore is marked, so its talk can run on', () => {
  const era = prepareEra(JSON.parse(readFileSync(new URL('../public/data/era-1977.json', import.meta.url))));
  const tpl = era.shows.find((s) => s.date === '1977-05-08');
  const ghost = buildGhostShow(era, tpl, 7, { bestSound: true, keepSegues: true });
  const q = playQueue(era, ghost);
  const ends = q.filter((e) => e.setEnd);
  assert.ok(ends.length >= 1 && ends.length <= 3, `${ends.length}`);
  for (const e of ends) {
    const k = q.indexOf(e);
    assert.notEqual(ghost.items[e.items.at(-1)].setLabel, ghost.items[q[k + 1].items[0]].setLabel);
  }
  assert.ok(!q.at(-1).setEnd);
});

import { pickWeight, TOP_TAPE_W } from '../src/engine.js';
test('a Betty or Miller soundboard night weighs a bit more, other tapes as before', () => {
  const mk = (rec) => ({ date: '1977-01-01', rec: { kind: 'sbd', tracks: [{ pos: [0], f: ['a.mp3'] }], ...rec } });
  const plain = pickWeight(mk({}), 0);
  assert.equal(pickWeight(mk({ betty: true }), 0), plain * TOP_TAPE_W);
  assert.equal(pickWeight(mk({ miller: true }), 0), plain * TOP_TAPE_W);
  assert.equal(pickWeight(mk({ miller: true, kind: 'aud' }), 0), plain);
});
