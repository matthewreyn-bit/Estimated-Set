import { test } from 'node:test';
import assert from 'node:assert/strict';
import { locate, catchUp, bytesFor } from '../src/bridge.js';

function noise(n, seed = 1) {
  const a = new Float32Array(n);
  let s = seed;
  for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) >>> 0; a[i] = (s / 2 ** 32 - 0.5) * 0.5; }
  return a;
}

test('bridge: finds exactly where a snippet of the same recording comes from', () => {
  const sr = 44100;
  const ref = noise(sr * 6);
  for (const at of [12345, 100000, 150003]) {
    const snap = ref.slice(at, at + 32768).map((v, i) => v * 0.7 + (i % 7) * 1e-4); // quieter, slightly altered
    const r = locate(snap, ref, at + 20000, sr); // expected position off by ~0.45 s
    assert.equal(r.pos, at);
    assert.ok(r.score > 0.95, `score ${r.score}`);
  }
});

test('bridge: unrelated audio scores low', () => {
  const ref = noise(44100 * 3, 1);
  const other = noise(32768, 99);
  const r = locate(other, ref, 44100, 44100);
  assert.ok(r.score < 0.2, `score ${r.score}`);
});

test('bridge: catch-up rate closes the gap and stays within limits', () => {
  for (const behind of [0.01, -0.02, 0.4, -0.4, 3, -3]) {
    const { rate, hold } = catchUp(behind);
    assert.ok(rate >= 0.5 && rate <= 2);
    assert.ok(Math.abs((rate - 1) * hold - behind) < 1e-9);
  }
  assert.ok(bytesFor(30) >= 30 * 32000 && bytesFor(1000) === 4 * 1024 * 1024);
});
