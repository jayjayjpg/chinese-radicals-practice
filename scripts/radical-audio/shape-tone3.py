"""Gives third-tone clips the full dipping contour of a syllable said on its
own (Chao "2-1-4": mid-low, down to the bottom of the voice, then clearly up
again), and makes them longer, as a third tone said alone is the longest
tone. Kokoro tends to stop the rise short and keep third tones as short as
the others, which makes them sound off.

Uses the WORLD vocoder (pyworld): the clip is analysed into pitch, spectral
envelope and aperiodicity; the voiced part is stretched and given the new
pitch curve, then resynthesised. Consonants before the vowel stay as they are.

    python shape-tone3.py IN_DIR OUT_DIR REF_HZ NUMBERS...

REF_HZ is the voice's usual pitch; the contour is set in semitones from it.
Writes OUT_DIR/NNN.wav for each radical number.
"""
import argparse
import os

import numpy as np
import pyworld as pw
import soundfile as sf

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
parser.add_argument(
    "--keep-pitch", action="store_true", help="only stretch (vocoder test)"
)
parser.add_argument(
    "--adjust",
    action="store_true",
    help="keep Kokoro's pitch, only raise the rise after its low point",
)
parser.add_argument("--boost-end", type=float, default=3.0, help="semitones")
parser.add_argument("--deepen", type=float, default=0.0, help="semitones")
parser.add_argument(
    "--creak",
    type=float,
    default=0.0,
    help="0..1: creaky voice in the low part, as native speakers often have",
)
args = parser.parse_args()
START_ST, LOW_ST, END_ST = args.start, args.low, args.end
LOW_FROM, LOW_TO, STRETCH = args.low_from, args.low_to, args.stretch


def ease(u):
    """0..1 -> 0..1 with gentle start and end."""
    return (1 - np.cos(np.pi * np.clip(u, 0, 1))) / 2


def contour(n):
    """Smooth 2-1-4 curve over n frames, in semitones."""
    u = np.linspace(0, 1, n)
    down = START_ST + (LOW_ST - START_ST) * ease(u / LOW_FROM)
    up = LOW_ST + (END_ST - LOW_ST) * ease((u - LOW_TO) / (1 - LOW_TO))
    return np.where(u < LOW_FROM, down, np.where(u < LOW_TO, LOW_ST, up))


def adjust(f0, start, end):
    """Keeps the contour, but lifts the part after its lowest point so the
    rise ends higher, and optionally deepens the low point."""
    seg = f0[start:end].copy()
    voiced = seg > 0
    st = np.where(voiced, 12 * np.log2(np.where(voiced, seg, 1.0)), np.nan)
    k = 6  # 30 ms median smoothing, to find the real low point
    smooth = np.array(
        [np.nanmedian(st[max(0, i - k) : i + k + 1]) for i in range(len(st))]
    )
    low = int(np.nanargmin(smooth))
    i = np.arange(len(seg))
    delta = np.where(i > low, args.boost_end * ease((i - low) / max(1, len(seg) - 1 - low)), 0.0)
    if args.deepen:
        width = max(2, len(seg) * 0.3)
        delta -= args.deepen * np.exp(-0.5 * ((i - low) / (width / 2.5)) ** 2)
    out = f0.copy()
    out[start:end] = np.where(voiced, seg * 2 ** (delta / 12), 0.0)
    return out


def add_creak(f0, ap, start, end):
    """Irregular pitch and more aperiodicity in the low part (LOW_FROM..LOW_TO),
    fading in and out, to imitate the creaky voice of a natural third tone."""
    n = end - start
    u = np.linspace(0, 1, n)
    weight = ease((u - LOW_FROM + 0.1) / 0.1) * ease((LOW_TO + 0.05 - u) / 0.1)
    rng = np.random.default_rng(0)  # same result on every run
    jitter = 1 + args.creak * 0.08 * weight * rng.standard_normal(n)
    f0 = f0.copy()
    f0[start:end] *= jitter
    ap = ap.copy()
    w = (args.creak * 0.5 * weight)[:, None]
    ap[start:end] = ap[start:end] + (1 - ap[start:end]) * w
    return f0, ap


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


def shape(x, fs):
    f0, t = pw.harvest(x, fs, f0_floor=50, f0_ceil=500, frame_period=FRAME_MS)
    sp = pw.cheaptrick(x, f0, t, fs)
    ap = pw.d4c(x, f0, t, fs)
    voiced = np.where(f0 > 0)[0]
    if len(voiced) < 10:
        raise ValueError("too little voiced sound to reshape")
    start, end = voiced[0], voiced[-1] + 1
    # Stretch the spectral envelope in the log domain, so loudness stays even.
    log_sp = stretch_frames(np.log(sp), start, end, STRETCH)
    ap = stretch_frames(ap, start, end, STRETCH)
    n_voiced = len(log_sp) - start - (len(f0) - end)  # stretched voiced frames
    f0_new = np.zeros(len(log_sp))
    if args.keep_pitch:
        f0_new = stretch_frames(f0, start, end, STRETCH)
    elif args.adjust:
        f0_new = stretch_frames(f0, start, end, STRETCH)
        f0_new = adjust(f0_new, start, start + n_voiced)
    else:
        f0_new[start : start + n_voiced] = args.ref_hz * 2 ** (contour(n_voiced) / 12)
    if args.creak and not (args.keep_pitch or args.adjust):
        f0_new, ap = add_creak(f0_new, ap, start, start + n_voiced)
    y = pw.synthesize(f0_new, np.exp(log_sp), ap, fs, FRAME_MS)
    # Short fades against clicks, peak at -1 dBFS.
    fade = int(fs * 0.008)
    y[:fade] *= np.linspace(0, 1, fade)
    y[-fade:] *= np.linspace(1, 0, fade)
    return 0.891 * y / max(1e-9, np.max(np.abs(y)))


os.makedirs(args.out_dir, exist_ok=True)
for number in args.numbers:
    name = f"{number:03d}.wav"
    x, fs = sf.read(os.path.join(args.in_dir, name))
    y = shape(x.astype(np.float64), fs)
    sf.write(os.path.join(args.out_dir, name), y.astype(np.float32), fs, subtype="PCM_16")
print(f"Reshaped {len(args.numbers)} third-tone clips")
