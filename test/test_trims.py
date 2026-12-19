"""Tests for scripts/analyze_trims.py with synthetic audio. Run: python3 test/test_trims.py"""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import analyze_trims as at  # noqa: E402

SR = at.SR
rng = np.random.default_rng(1)


def db(x):
    return 10 ** (x / 20)


def music(sec, level=-12):
    t = np.arange(int(sec * SR)) / SR
    notes = sum(np.sin(2 * np.pi * f * t) / (k + 1) for k, f in enumerate([196, 247, 294, 392, 494]))
    beat = 0.6 + 0.4 * (np.sin(2 * np.pi * 2 * t) > 0)
    x = notes * beat
    return x / np.sqrt(np.mean(x ** 2)) * db(level) + rng.normal(0, db(-55), len(t))


def applause(sec, level=-20):
    return rng.normal(0, db(level), int(sec * SR))


def tuning(sec):
    t = np.arange(int(sec * SR)) / SR
    blips = np.sin(2 * np.pi * 330 * t) * (np.sin(2 * np.pi * 0.3 * t) > 0.9) * db(-34)
    return blips + rng.normal(0, db(-52), len(t))


def lab(*parts):
    return at.labels(*at.features(np.concatenate(parts).astype(np.float32)))


class Trims(unittest.TestCase):
    def test_song_end_then_tuning_then_next_song(self):
        cut = at.find_cut(lab(music(60), applause(8), tuning(60), music(22)))
        self.assertIsNotNone(cut)
        self.assertAlmostEqual(cut, 150 - 62, delta=2.5)

    def test_next_song_starting_on_the_same_track_is_cut(self):
        # 5/5/77 Peggy-O: song ends, ~90 s of crowd and tuning, then the next song runs off the end
        r = at.cut_and_gap(lab(music(12), tuning(90), music(42), tuning(6)))
        self.assertIsNotNone(r)
        self.assertAlmostEqual(r[0], 150 - 14, delta=2.5)
        self.assertGreaterEqual(r[1], 60)

    def test_quiet_passage_then_loud_ending_is_not_cut(self):
        # a long soft section, then the song's big ending, then applause: not the next song
        # only the applause at the very end goes, not everything after the soft section
        self.assertAlmostEqual(at.find_cut(lab(music(30), music(25, level=-34), music(80), applause(15))), 13, delta=2.5)

    def test_quiet_passage_inside_a_song_is_not_cut(self):
        self.assertIsNone(at.find_cut(lab(music(70), music(10, level=-34), music(70))))

    def test_song_running_to_the_end_is_not_cut(self):
        self.assertIsNone(at.find_cut(lab(music(150))))

    def test_applause_at_the_end_is_cut(self):
        cut = at.find_cut(lab(music(135), applause(15)))
        self.assertIsNotNone(cut)
        self.assertAlmostEqual(cut, 13, delta=2.5)

    def test_tuning_before_the_song_is_skipped(self):
        start = at.find_in(lab(tuning(20), music(25)))
        self.assertIsNotNone(start)
        self.assertAlmostEqual(start, 19, delta=2)

    def test_song_from_the_first_second_is_not_skipped(self):
        self.assertIsNone(at.find_in(lab(music(45))))


if __name__ == "__main__":
    unittest.main()
