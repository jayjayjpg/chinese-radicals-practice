"""Gives third-tone clips the dipping contour of a syllable said on its own
(Chao "2-1-4": mid-low, down to the bottom of the voice and staying there,
then back up), and makes them longer, as a third tone said alone is the
longest tone. Kokoro tends to stop the rise short and keep third tones as
short as the others, which makes them sound off.

Uses the WORLD vocoder (pyworld): the clip is analysed into pitch, spectral
envelope and aperiodicity; the voiced part is stretched and given the new
pitch curve, then resynthesised. Consonants before the vowel stay as they are.

    python shape-tone3.py IN_DIR OUT_DIR REF_HZ NUMBERS...

REF_HZ is the voice's usual pitch; the contour is set in semitones from it.
Writes OUT_DIR/NNN.wav for each radical number.
"""
import argparse
import os
import warnings

import numpy as np
import soundfile as sf

# pyworld 0.3.5 imports pkg_resources, which warns on every run.
with warnings.catch_warnings():
    warnings.simplefilter("ignore", UserWarning)
    import pyworld as pw

# The contour, in semitones from the voice's usual pitch. Measured for the
# Kokoro voice zm_020: its first tones sit around +1 st ("5") and its lowest
# dips around -7.5 st ("1"). The shape was chosen by ear (variant "N3",
# 2026-12-23): halfway between the textbook 2-1-4 and the third tones of a
# native speaker's single-syllable recordings, which start lower, stay low
# longer, rise later and end below the first-tone level, and are about
# 1.2-1.3 times as long as the speaker's other tones.
START_ST = -5.0  # "2"
LOW_ST = -8.0  # "1"
END_ST = -1.0  # "4"
# The voice stays low for a while before rising (a third tone, not a rising
# second tone): down by LOW_FROM, low until LOW_TO, up in the remaining part.
LOW_FROM = 0.3  # shares of the voiced part
LOW_TO = 0.65
STRETCH = 1.35  # how much longer the voiced part gets
FRAME_MS = 5.0


def ease(u):
    """0..1 -> 0..1 with gentle start and end."""
    return (1 - np.cos(np.pi * np.clip(u, 0, 1))) / 2


def contour(n, start=START_ST, low=LOW_ST, end=END_ST, low_from=LOW_FROM, low_to=LOW_TO):
    """Smooth dip-and-rise curve over n frames, in semitones."""
    u = np.linspace(0, 1, n)
    down = start + (low - start) * ease(u / low_from)
    up = low + (end - low) * ease((u - low_to) / (1 - low_to))
    return np.where(u < low_from, down, np.where(u < low_to, low, up))


def stretch_frames(a, start, end, factor):
    """Repeats/interpolates frames start..end (exclusive) to `factor` x as many."""
    seg = a[start:end]
    n_new = max(2, int(round(len(seg) * factor)))
    pos = np.linspace(0, len(seg) - 1, n_new)
    lo = np.floor(pos).astype(int)
    hi = np.minimum(lo + 1, len(seg) - 1)
    w = (pos - lo)[:, None] if seg.ndim == 2 else pos - lo
    mid = seg[lo] * (1 - w) + seg[hi] * w
    return np.concatenate([a[:start], mid, a[end:]])


def shape(x, fs, ref_hz, stretch=STRETCH, **contour_args):
    """Returns clip x (mono float64) with a stretched voiced part that follows
    contour() around ref_hz, peak-normalised to -1 dBFS."""
    f0, t = pw.harvest(x, fs, f0_floor=50, f0_ceil=500, frame_period=FRAME_MS)
    sp = pw.cheaptrick(x, f0, t, fs)
    ap = pw.d4c(x, f0, t, fs)
    voiced = np.where(f0 > 0)[0]
    if len(voiced) < 10:
        raise ValueError("too little voiced sound to reshape")
    start, end = voiced[0], voiced[-1] + 1
    # Stretch the spectral envelope in the log domain, so loudness stays even.
    log_sp = stretch_frames(np.log(sp), start, end, stretch)
    ap = stretch_frames(ap, start, end, stretch)
    n_voiced = len(log_sp) - start - (len(f0) - end)  # stretched voiced frames
    f0_new = np.zeros(len(log_sp))
    f0_new[start : start + n_voiced] = ref_hz * 2 ** (contour(n_voiced, **contour_args) / 12)
    y = pw.synthesize(f0_new, np.exp(log_sp), ap, fs, FRAME_MS)
    # Short fades against clicks, peak at -1 dBFS.
    fade = int(fs * 0.008)
    y[:fade] *= np.linspace(0, 1, fade)
    y[-fade:] *= np.linspace(1, 0, fade)
    return 0.891 * y / max(1e-9, np.max(np.abs(y)))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("in_dir")
    parser.add_argument("out_dir")
    parser.add_argument("ref_hz", type=float)
    parser.add_argument("numbers", nargs="+", type=int)
    # Overrides for the contour constants above, for experimenting.
    parser.add_argument("--start", type=float, default=START_ST)
    parser.add_argument("--low", type=float, default=LOW_ST)
    parser.add_argument("--end", type=float, default=END_ST)
    parser.add_argument("--low-from", type=float, default=LOW_FROM)
    parser.add_argument("--low-to", type=float, default=LOW_TO)
    parser.add_argument("--stretch", type=float, default=STRETCH)
    args = parser.parse_args()
    curve = dict(
        start=args.start, low=args.low, end=args.end, low_from=args.low_from, low_to=args.low_to
    )
    os.makedirs(args.out_dir, exist_ok=True)
    for number in args.numbers:
        name = f"{number:03d}.wav"
        x, fs = sf.read(os.path.join(args.in_dir, name))
        y = shape(x.astype(np.float64), fs, args.ref_hz, args.stretch, **curve)
        sf.write(os.path.join(args.out_dir, name), y.astype(np.float32), fs, subtype="PCM_16")
    print(f"Reshaped {len(args.numbers)} third-tone clips")


if __name__ == "__main__":
    main()
