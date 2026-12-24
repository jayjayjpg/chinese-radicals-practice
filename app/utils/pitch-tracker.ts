import { VoicePitchDetector } from 'chinese-radicals-practice/utils/pitch-detect';

/** One pitch check as measured, before deciding whether it is voiced. */
export interface RawPitchFrame {
  /** Milliseconds since tracking started. */
  timeMs: number;
  /** pitchy's pitch estimate (0 if it found none). */
  rawHz: number;
  /** pitchy's confidence (0–1). */
  clarity: number;
  /** Loudness of the frame (root mean square). */
  rms: number;
}

/** A pitch check after thresholds were applied. */
export interface PitchFrame extends RawPitchFrame {
  /** The pitch if the frame counts as voiced, otherwise `null`. */
  hz: number | null;
}

export interface PitchThresholds {
  /** Below this clarity a frame counts as unvoiced. */
  minClarity: number;
  /** Below this loudness a frame counts as silence. */
  minRms: number;
  /** Range of plausible speaking pitch, in Hz. */
  minHz: number;
  maxHz: number;
}

/**
 * Thresholds before adapting to a recording. The volume threshold is the
 * most a recording can get: see ./voicing for how it is lowered to suit
 * the background noise of each recording.
 */
export const DEFAULT_THRESHOLDS: Readonly<PitchThresholds> = {
  // Clarity drops to 0.5-0.7 where the voice gets breathy or glides fast, as
  // at the end of a fourth tone or in the low part of a third tone. 0.5 keeps
  // those frames; frames without a real period rarely get that high once the
  // detector only searches voice pitches (see ./pitch-detect).
  minClarity: 0.5,
  minRms: 0.01,
  minHz: 60,
  maxHz: 500,
};

export interface FrameJudgement {
  tooQuiet: boolean;
  unclear: boolean;
  outOfRange: boolean;
  voiced: boolean;
}

/** Which thresholds a frame passes. A frame can fail several at once. */
export function judgeFrame(
  frame: Pick<RawPitchFrame, 'rawHz' | 'clarity' | 'rms'>,
  t: PitchThresholds,
): FrameJudgement {
  const tooQuiet = frame.rms < t.minRms;
  const unclear = frame.clarity < t.minClarity;
  const outOfRange = frame.rawHz < t.minHz || frame.rawHz > t.maxHz;
  return {
    tooQuiet,
    unclear,
    outOfRange,
    voiced: !tooQuiet && !unclear && !outOfRange,
  };
}

/** Marks each frame voiced (with its pitch) or unvoiced (`hz: null`). */
export function applyThresholds(
  frames: readonly RawPitchFrame[],
  t: PitchThresholds,
): PitchFrame[] {
  return frames.map((f) => ({
    ...f,
    hz: judgeFrame(f, t).voiced ? f.rawHz : null,
  }));
}

export interface PitchTrackerOptions {
  /** Analysis window size in samples (power of two). */
  windowSize?: number;
}

/**
 * Samples the pitch of a live audio source on every animation frame using
 * pitchy, keeping the raw measurements. Everything runs in the browser; no
 * audio leaves the device.
 */
export class PitchTracker {
  readonly frames: RawPitchFrame[] = [];
  readonly windowSize: number;

  #analyser: AnalyserNode;
  #buffer: Float32Array<ArrayBuffer>;
  #detector: VoicePitchDetector;
  #sampleRate: number;
  #rafId: number | null = null;
  #startedAt = 0;

  constructor(
    context: AudioContext,
    source: AudioNode,
    { windowSize = 2048 }: PitchTrackerOptions = {},
  ) {
    this.windowSize = windowSize;
    this.#analyser = context.createAnalyser();
    this.#analyser.fftSize = windowSize;
    source.connect(this.#analyser);
    this.#buffer = new Float32Array(this.#analyser.fftSize);
    this.#detector = new VoicePitchDetector(this.#analyser.fftSize);
    this.#sampleRate = context.sampleRate;
  }

  start(): void {
    if (this.#rafId !== null) return;
    this.#startedAt = performance.now();
    const tick = () => {
      this.#sample();
      this.#rafId = requestAnimationFrame(tick);
    };
    tick();
  }

  /** Stops sampling and returns all frames collected. */
  stop(): RawPitchFrame[] {
    if (this.#rafId !== null) cancelAnimationFrame(this.#rafId);
    this.#rafId = null;
    this.#analyser.disconnect();
    return this.frames;
  }

  #sample(): void {
    this.#analyser.getFloatTimeDomainData(this.#buffer);

    let sumSquares = 0;
    for (const x of this.#buffer) sumSquares += x * x;
    const rms = Math.sqrt(sumSquares / this.#buffer.length);

    const [rawHz, clarity] = this.#detector.findPitch(
      this.#buffer,
      this.#sampleRate,
      DEFAULT_THRESHOLDS.minHz,
      DEFAULT_THRESHOLDS.maxHz,
    );

    this.frames.push({
      timeMs: performance.now() - this.#startedAt,
      rawHz,
      clarity,
      rms,
    });
  }
}

export interface PitchSummary {
  totalFrames: number;
  voicedFrames: number;
  medianHz: number | null;
  minHz: number | null;
  maxHz: number | null;
}

export function summarizePitch(frames: readonly PitchFrame[]): PitchSummary {
  const voiced = frames
    .map((f) => f.hz)
    .filter((hz): hz is number => hz !== null)
    .sort((a, b) => a - b);

  if (voiced.length === 0) {
    return {
      totalFrames: frames.length,
      voicedFrames: 0,
      medianHz: null,
      minHz: null,
      maxHz: null,
    };
  }

  const mid = Math.floor(voiced.length / 2);
  const medianHz =
    voiced.length % 2 ? voiced[mid]! : (voiced[mid - 1]! + voiced[mid]!) / 2;

  return {
    totalFrames: frames.length,
    voicedFrames: voiced.length,
    medianHz,
    minHz: voiced[0]!,
    maxHz: voiced[voiced.length - 1]!,
  };
}
