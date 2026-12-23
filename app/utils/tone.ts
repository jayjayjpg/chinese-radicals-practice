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

// Limits are in milliseconds, not frames, because the number of pitch
// checks per second follows the screen refresh rate (30–120 Hz or more).

/** Unvoiced time allowed inside one syllable before it counts as a break. */
export const MAX_GAP_MS = 60;
/** A voiced stretch shorter than this is too short to judge. */
export const MIN_VOICED_MS = 120;
/** Fewer frames than this left after cleaning is too few to judge the shape. */
export const MIN_CONTOUR_FRAMES = 5;

export function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export function hzToSemitones(hz: number, referenceHz: number): number {
  return 12 * Math.log2(hz / referenceHz);
}

export type ContourFailure =
  'no-voiced-frames' | 'run-too-short' | 'too-short-after-cleaning';

export interface ContourAnalysis {
  /** Number of separate voiced stretches (split by gaps longer than MAX_GAP_MS). */
  runCount: number;
  /**
   * Longest voiced stretch, as frame indices (end exclusive) and duration
   * from its first to its last voiced frame; `null` without voiced frames.
   */
  longestRun: {
    start: number;
    end: number;
    voicedFrames: number;
    durationMs: number;
  } | null;
  /** Voiced frames left after dropping octave jumps. */
  afterOctaveFilter: number;
  /** Frames left after trimming the unstable start and end. */
  afterTrim: number;
  /** The cleaned contour in Hz, or `null` if too short. */
  contour: number[] | null;
  failure: ContourFailure | null;
}

/**
 * Picks the longest voiced stretch (the syllable), drops octave errors,
 * smooths it and trims the unstable start and end. Reports each step, so
 * a failure can be explained.
 */
export function analyzeSyllableContour(
  frames: readonly PitchFrame[],
): ContourAnalysis {
  type Run = {
    start: number;
    end: number;
    hz: number[];
    firstMs: number;
    lastMs: number;
  };
  const runs: Run[] = [];
  let current: Run | null = null;
  for (let i = 0; i < frames.length; i++) {
    const { hz, timeMs } = frames[i]!;
    if (hz !== null) {
      current ??= {
        start: i,
        end: i + 1,
        hz: [],
        firstMs: timeMs,
        lastMs: timeMs,
      };
      current.hz.push(hz);
      current.end = i + 1;
      current.lastMs = timeMs;
    } else if (current && timeMs - current.lastMs > MAX_GAP_MS) {
      runs.push(current);
      current = null;
    }
  }
  if (current) runs.push(current);

  const empty = { afterOctaveFilter: 0, afterTrim: 0, contour: null };
  if (runs.length === 0) {
    return {
      runCount: 0,
      longestRun: null,
      ...empty,
      failure: 'no-voiced-frames',
    };
  }

  const best = runs.reduce((a, b) => (b.hz.length > a.hz.length ? b : a));
  const longestRun = {
    start: best.start,
    end: best.end,
    voicedFrames: best.hz.length,
    durationMs: best.lastMs - best.firstMs,
  };
  if (longestRun.durationMs < MIN_VOICED_MS) {
    return {
      runCount: runs.length,
      longestRun,
      ...empty,
      failure: 'run-too-short',
    };
  }

  // Pitch trackers sometimes jump an octave; drop anything far from the median.
  const mid = median(best.hz);
  const steady = best.hz.filter((hz) => Math.abs(hzToSemitones(hz, mid)) < 7);

  // 5-point median filter.
  const smoothed = steady.map((_, i) =>
    median(steady.slice(Math.max(0, i - 2), i + 3)),
  );

  const cut = Math.floor(smoothed.length * 0.1);
  const trimmed = smoothed.slice(cut, smoothed.length - cut);
  const ok = trimmed.length >= MIN_CONTOUR_FRAMES;
  return {
    runCount: runs.length,
    longestRun,
    afterOctaveFilter: steady.length,
    afterTrim: trimmed.length,
    contour: ok ? trimmed : null,
    failure: ok ? null : 'too-short-after-cleaning',
  };
}

/** The cleaned syllable contour in Hz, or `null` if there is too little voiced sound. */
export function extractSyllableContour(
  frames: readonly PitchFrame[],
): number[] | null {
  return analyzeSyllableContour(frames).contour;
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
