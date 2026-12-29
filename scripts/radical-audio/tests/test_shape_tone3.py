"""Tests for shape-tone3.py. Run with the generator's Python environment:

    npm run test:radical-audio
"""
import importlib.util
import os
import unittest

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location(
    "shape_tone3", os.path.join(HERE, "..", "shape-tone3.py")
)
st3 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(st3)

FS = 24000
REF_HZ = 196.0


def semitones(hz):
    return 12 * np.log2(hz / REF_HZ)


def vowel(f0_hz=REF_HZ, voiced_s=0.5, pad_s=0.1):
    """A steady vowel-like tone (decaying harmonics) between two silences."""
    t = np.arange(int(FS * voiced_s)) / FS
    x = sum(np.sin(2 * np.pi * f0_hz * k * t) / k for k in range(1, 20))
    x *= np.hanning(len(x)) ** 0.2  # soft edges
    pad = np.zeros(int(FS * pad_s))
    return np.concatenate([pad, 0.3 * x / np.max(np.abs(x)), pad])


def voiced_pitch(y):
    f0, _ = st3.pw.harvest(y, FS, f0_floor=50, f0_ceil=500, frame_period=st3.FRAME_MS)
    return f0[f0 > 0]


class ContourTest(unittest.TestCase):
    def test_starts_dips_and_ends_at_the_set_levels(self):
        c = st3.contour(200)
        self.assertAlmostEqual(c[0], st3.START_ST)
        self.assertAlmostEqual(c.min(), st3.LOW_ST)
        self.assertAlmostEqual(c[-1], st3.END_ST)

    def test_stays_low_between_low_from_and_low_to(self):
        n = 200
        u = np.linspace(0, 1, n)
        plateau = st3.contour(n)[(u >= st3.LOW_FROM) & (u < st3.LOW_TO)]
        self.assertGreater(len(plateau), 0)
        np.testing.assert_allclose(plateau, st3.LOW_ST)

    def test_only_falls_then_only_rises(self):
        c = st3.contour(200)
        low = int(np.argmin(c))
        self.assertTrue(np.all(np.diff(c[: low + 1]) <= 1e-9))
        self.assertTrue(np.all(np.diff(c[low:]) >= -1e-9))

    def test_rise_ends_below_the_start_of_a_first_tone(self):
        # The chosen shape ends a little below the voice's usual pitch rather
        # than climbing into first-tone height, as in the native recordings.
        self.assertLess(st3.END_ST, 0)
        self.assertGreater(st3.END_ST, st3.START_ST)


class StretchFramesTest(unittest.TestCase):
    def test_stretches_only_the_given_range(self):
        a = np.arange(10, dtype=float)
        out = st3.stretch_frames(a, 2, 6, 1.5)
        self.assertEqual(len(out), 10 + 2)
        np.testing.assert_array_equal(out[:2], a[:2])
        np.testing.assert_array_equal(out[-4:], a[6:])
        self.assertAlmostEqual(out[2], 2)
        self.assertAlmostEqual(out[2 + 6 - 1], 5)

    def test_works_on_spectral_frames(self):
        a = np.random.default_rng(0).random((20, 5))
        out = st3.stretch_frames(a, 5, 15, 1.4)
        self.assertEqual(out.shape, (24, 5))


class ShapeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.x = vowel()
        cls.y = st3.shape(cls.x, FS, REF_HZ)
        cls.pitch = semitones(voiced_pitch(cls.y))

    def test_voiced_part_gets_longer_by_the_stretch_factor(self):
        before = len(voiced_pitch(self.x))
        after = len(self.pitch)
        self.assertAlmostEqual(after / before, st3.STRETCH, delta=0.1)

    def test_pitch_follows_the_contour(self):
        p, n = self.pitch, len(self.pitch)
        at = lambda share: np.median(p[int(n * share) - 3 : int(n * share) + 3])
        self.assertAlmostEqual(at(0.08), st3.START_ST, delta=1.5)
        self.assertAlmostEqual(at((st3.LOW_FROM + st3.LOW_TO) / 2), st3.LOW_ST, delta=0.7)
        self.assertAlmostEqual(at(0.94), st3.END_ST, delta=1.5)
        self.assertGreater(at(0.94) - at(0.5), 4, "clearly rises after the dip")

    def test_is_normalised_to_minus_one_dbfs(self):
        self.assertAlmostEqual(np.max(np.abs(self.y)), 0.891, places=3)

    def test_refuses_clips_without_voice(self):
        with self.assertRaises(ValueError):
            st3.shape(np.zeros(FS // 2), FS, REF_HZ)


if __name__ == "__main__":
    unittest.main()
