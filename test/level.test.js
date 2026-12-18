import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measureLevel, gainFor } from '../src/prefetch.js';

const tone = (amp, secs = 4, sr = 8000) => {
  const a = new Float32Array(sr * secs);
  for (let i = 0; i < a.length; i++) a[i] = amp * Math.sin((2 * Math.PI * 220 * i) / sr);
  return a;
};

test('level: a quiet tape is turned up, a loud one down, toward the same level', () => {
  const quiet = measureLevel([tone(0.05)], 8000);
  const loud = measureLevel([tone(0.6)], 8000);
  assert.ok(quiet.loudDb < loud.loudDb);
  const gq = gainFor(quiet), gl = gainFor(loud);
  assert.ok(gq > 1 && gl < 1);
  // after correction the two are much closer than before
  const before = loud.loudDb - quiet.loudDb;
  const after = (loud.loudDb + 20 * Math.log10(gl)) - (quiet.loudDb + 20 * Math.log10(gq));
  assert.ok(after < before / 2, `${after} vs ${before}`);
});

test('level: corrections are limited and never push peaks into clipping', () => {
  assert.ok(gainFor(measureLevel([tone(0.001)], 8000)) <= 10 ** (6 / 20) + 1e-9);
  assert.ok(gainFor(measureLevel([tone(1)], 8000)) >= 10 ** (-6 / 20) - 1e-9);
  // quiet on average but with a near-full-scale peak: no boost past the peak
  const a = tone(0.05);
  a[100] = 0.95;
  const m = measureLevel([a], 8000);
  assert.ok(m.peak * gainFor(m) <= 0.97 + 1e-9);
  assert.equal(gainFor(null), 1);
  assert.equal(measureLevel([new Float32Array(8000)], 8000), null, 'silence gives no reading');
});
