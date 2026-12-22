import type { PitchFrame } from 'chinese-radicals-practice/utils/pitch-tracker';

/**
 * Rule-based Mandarin tone detection from a pitchy pitch track.
 *
 * Mandarin tones are mostly pitch shapes:
 *   1 high and flat · 2 rising · 3 low or dipping · 4 falling.
 * The rules below compare the shape of the spoken syllable (in semitones,
 * relative to the speaker's usual pitch) with those shapes.
 * The thresholds are starting guesses: tune them on real recordings.
 */

export type Tone = 1 | 2 | 3 | 4;

export const TONE_DESCRIPTIONS: Record<Tone, string> = {
  1: 'high and flat',
  2: 'rising',
  3: 'low or dipping',
  4: 'falling',
};

export interface ToneDetection {
  tone: Tone;
  /** The cleaned pitch contour, in semitones relative to the reference pitch. */
  semitones: number[];
  /** Median pitch of the syllable, in Hz. */
  medianHz: number;
}

/** Frames of silence allowed inside one syllable before it counts as a break. */
const MAX_GAP_FRAMES = 3;
/** Fewer voiced frames than this is too short to judge. */
const MIN_VOICED_FRAMES = 8;

export function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export function hzToSemitones(hz: number, referenceHz: number): number {
  return 12 * Math.log2(hz / referenceHz);
}

/**
 * Picks the longest voiced stretch (the syllable), drops octave errors,
 * smooths it and trims the unstable start and end. Returns Hz values,
 * or `null` if there is too little voiced sound.
 */
export function extractSyllableContour(
  frames: readonly PitchFrame[],
): number[] | null {
  let best: number[] = [];
  let current: number[] = [];
  let gap = 0;
  for (const f of frames) {
    if (f.hz !== null) {
      current.push(f.hz);
      gap = 0;
    } else if (current.length && ++gap > MAX_GAP_FRAMES) {
      if (current.length > best.length) best = current;
      current = [];
      gap = 0;
    }
  }
  if (current.length > best.length) best = current;
  if (best.length < MIN_VOICED_FRAMES) return null;

  // Pitch trackers sometimes jump an octave; drop anything far from the median.
  const mid = median(best);
  const steady = best.filter((hz) => Math.abs(hzToSemitones(hz, mid)) < 7);

  // 5-point median filter.
  const smoothed = steady.map((_, i) =>
    median(steady.slice(Math.max(0, i - 2), i + 3)),
  );

  const cut = Math.floor(smoothed.length * 0.1);
  const trimmed = smoothed.slice(cut, smoothed.length - cut);
  return trimmed.length >= 6 ? trimmed : null;
}

/**
 * Classifies a contour given in semitones relative to the speaker's usual
 * pitch. `level` is the syllable's median relative to that pitch, which
 * separates a high flat tone 1 from a low flat tone 3.
 */
export function classifyTone(
  semitones: readonly number[],
  level: number,
): Tone {
  const n = semitones.length;
  const k = Math.max(1, Math.round(n * 0.2));
  const avg = (a: readonly number[]) => a.reduce((x, y) => x + y, 0) / a.length;

  const start = avg(semitones.slice(0, k));
  const end = avg(semitones.slice(-k));
  const min = Math.min(...semitones);
  const max = Math.max(...semitones);
  const minPos = semitones.indexOf(min) / (n - 1);
  const delta = end - start;
  const range = max - min;

  if (range < 2) return level < -2.5 ? 3 : 1; // flat: high = 1, low = 3
  if (delta <= -2.5 && minPos > 0.6) return 4; // clear fall
  if (delta >= 2) return minPos < 0.35 ? 2 : 3; // rise: early low = 2, late dip = 3
  if (minPos > 0.2 && minPos < 0.8 && start - min >= 1.5) return 3; // dip in the middle
  return delta > 0 ? 2 : 4; // weak guess
}

/**
 * Detects the tone of a single spoken syllable.
 * `speakerReferenceHz` is the speaker's usual pitch; without it the
 * syllable's own median is used, so a low flat tone 3 reads as tone 1.
 */
export function detectTone(
  frames: readonly PitchFrame[],
  speakerReferenceHz: number | null,
): ToneDetection | null {
  const contour = extractSyllableContour(frames);
  if (!contour) return null;

  const medianHz = median(contour);
  const reference = speakerReferenceHz ?? medianHz;
  const semitones = contour.map((hz) => hzToSemitones(hz, reference));
  const level = hzToSemitones(medianHz, reference);

  return { tone: classifyTone(semitones, level), semitones, medianHz };
}
