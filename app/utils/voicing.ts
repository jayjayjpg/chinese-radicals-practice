import {
  DEFAULT_THRESHOLDS,
  type PitchThresholds,
  type RawPitchFrame,
} from 'chinese-radicals-practice/utils/pitch-tracker';

/**
 * Chooses the volume threshold for one recording from its own background
 * noise, instead of using a fixed value. A quiet mic (or a quiet speaker)
 * then still gets its whole syllable counted, while a noisy room does not
 * get a threshold below its noise.
 */

/** Share of the quietest frames treated as background noise. */
const NOISE_PERCENTILE = 0.2;
/** The volume threshold is this many times the background noise… */
export const NOISE_FACTOR = 3;
/**
 * …but never below this (digital silence would otherwise give ~0), and
 * never above DEFAULT_THRESHOLDS.minRms.
 */
export const MIN_RMS_FLOOR = 0.002;
/** Fewer frames than this are too few to estimate the noise. */
const MIN_FRAMES_FOR_NOISE = 10;

/**
 * Typical background loudness: the 20th percentile of frame loudness.
 * Frames of exact digital silence (the mic warming up) are ignored.
 * Returns `null` when there are too few frames to tell.
 */
export function estimateNoiseFloor(
  frames: readonly RawPitchFrame[],
): number | null {
  const levels = frames
    .map((f) => f.rms)
    .filter((rms) => rms > 0)
    .sort((a, b) => a - b);
  if (levels.length < MIN_FRAMES_FOR_NOISE) return null;
  return levels[Math.floor(levels.length * NOISE_PERCENTILE)]!;
}

export interface VoicingThresholds {
  thresholds: PitchThresholds;
  /** The measured background noise, or `null` if it could not be estimated. */
  noiseFloor: number | null;
}

export function chooseThresholds(
  frames: readonly RawPitchFrame[],
  base: PitchThresholds = DEFAULT_THRESHOLDS,
): VoicingThresholds {
  const noiseFloor = estimateNoiseFloor(frames);
  const minRms =
    noiseFloor === null
      ? base.minRms
      : Math.min(
          base.minRms,
          Math.max(MIN_RMS_FLOOR, noiseFloor * NOISE_FACTOR),
        );
  return { thresholds: { ...base, minRms }, noiseFloor };
}
