import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseMp3Head, trimFor } from '../src/mse.js';

// tone-a.mp3: 3.000 s of a 440 Hz tone, encoded with LAME (via ffmpeg) like the Internet Archive's MP3s
test('reads the LAME header and works out the real length', () => {
  const buf = readFileSync(new URL('./fixtures/tone-a.mp3', import.meta.url));
  const h = parseMp3Head(new Uint8Array(buf));
  assert.equal(h.sampleRate, 44100);
  assert.equal(h.frames, 116);
  assert.equal(h.delay, 576);
  assert.equal(h.padding, 756);
  assert.equal(h.toc.length, 100);
  const t = trimFor(h);
  assert.ok(Math.abs(t.len - 3.0) < 1e-9, `length ${t.len}`);
});

test('waits for more bytes when the header is cut short', () => {
  const buf = readFileSync(new URL('./fixtures/tone-a.mp3', import.meta.url));
  assert.equal(parseMp3Head(new Uint8Array(buf.subarray(0, 60))), null);
});
