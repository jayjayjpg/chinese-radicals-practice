import { Autocorrelator } from 'pitchy';

/**
 * Pitch detection with pitchy's McLeod pitch method (MPM), limited to the
 * pitches a voice can have.
 *
 * pitchy's own `PitchDetector.findPitch` looks for the period at every lag up
 * to the whole window. At lags near the window length only a few samples
 * overlap, so the normalised correlation there can come out close to 1 by
 * chance. That raises the bar for the real peak, and pitchy then reports a
 * period as long as the window (about 24 Hz for 2048 samples at 48 kHz) with
 * high clarity, in the middle of a clear vowel. The app drops such frames as
 * out of range, which breaks syllables apart.
 *
 * This detector computes the same normalised square difference function
 * (NSDF) with pitchy's autocorrelator, but only considers lags between
 * `sampleRate / maxHz` and `sampleRate / minHz`.
 */
export class VoicePitchDetector {
  readonly #autocorrelator: Autocorrelator<Float32Array>;
  readonly #nsdf: Float32Array;
  readonly #clarityThreshold: number;

  constructor(windowSize: number, clarityThreshold = 0.9) {
    this.#autocorrelator = Autocorrelator.forFloat32Array(windowSize);
    this.#nsdf = new Float32Array(windowSize);
    this.#clarityThreshold = clarityThreshold;
  }

  /** Returns `[pitchHz, clarity]`, or `[0, 0]` if no period is found in range. */
  findPitch(
    input: Float32Array,
    sampleRate: number,
    minHz = 60,
    maxHz = 500,
  ): [number, number] {
    const nsdf = this.#nsdf;
    this.#autocorrelator.autocorrelate(input, nsdf);
    // m'(tau), as in pitchy and equation (6) of the MPM paper.
    let m = 2 * nsdf[0]!;
    if (!(m > 0)) return [0, 0];
    for (let i = 0; i < nsdf.length; i++) {
      nsdf[i] = m > 0 ? (2 * nsdf[i]!) / m : 0;
      m -= input[i]! ** 2 + input[input.length - i - 1]! ** 2;
    }

    const minLag = Math.max(1, Math.floor(sampleRate / maxHz));
    const maxLag = Math.min(nsdf.length - 2, Math.ceil(sampleRate / minHz));

    // Key maxima: the highest point between each positive and the following
    // negative zero crossing, as in pitchy, but only those inside the range.
    const keys: number[] = [];
    let looking = false;
    let best = -1;
    for (let i = 1; i <= maxLag; i++) {
      const prev = nsdf[i - 1]!;
      const cur = nsdf[i]!;
      if (prev <= 0 && cur > 0) {
        looking = true;
        best = i;
      } else if (prev > 0 && cur <= 0) {
        if (looking && best >= minLag) keys.push(best);
        looking = false;
      } else if (looking && cur > nsdf[best]!) {
        best = i;
      }
    }
    // A peak still rising at the end of the range counts too.
    if (looking && best >= minLag && best < maxLag) keys.push(best);
    if (keys.length === 0) return [0, 0];

    const nMax = Math.max(...keys.map((i) => nsdf[i]!));
    const index = keys.find((i) => nsdf[i]! >= this.#clarityThreshold * nMax)!;

    // Parabolic interpolation around the chosen peak (MPM paper, section 5).
    const [a, b, c] = [nsdf[index - 1]!, nsdf[index]!, nsdf[index + 1]!];
    const denominator = a - 2 * b + c;
    const shift = denominator === 0 ? 0 : (a - c) / (2 * denominator);
    const clarity = b - ((a - c) * shift) / 4;
    return [sampleRate / (index + shift), Math.min(clarity, 1)];
  }
}
