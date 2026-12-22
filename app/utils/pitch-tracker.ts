import { PitchDetector } from 'pitchy';

export interface PitchFrame {
  /** Milliseconds since tracking started. */
  timeMs: number;
  /** Detected fundamental frequency, or `null` if the frame was unvoiced or silent. */
  hz: number | null;
  /** pitchy's confidence (0–1). */
  clarity: number;
  /** Loudness of the frame (root mean square). */
  rms: number;
}

export interface PitchTrackerOptions {
  /** Below this clarity a frame counts as unvoiced. */
  minClarity?: number;
  /** Below this loudness a frame counts as silence. */
  minRms?: number;
  /** Range of plausible speaking pitch, in Hz. */
  minHz?: number;
  maxHz?: number;
  /** Analysis window size in samples (power of two). */
  windowSize?: number;
}

const DEFAULTS: Required<PitchTrackerOptions> = {
  minClarity: 0.85,
  minRms: 0.01,
  minHz: 60,
  maxHz: 500,
  windowSize: 2048,
};

/**
 * Samples the pitch of a live audio source on every animation frame using pitchy.
 * Everything runs in the browser; no audio leaves the device.
 */
export class PitchTracker {
  readonly frames: PitchFrame[] = [];

  #options: Required<PitchTrackerOptions>;
  #analyser: AnalyserNode;
  #buffer: Float32Array<ArrayBuffer>;
  #detector: PitchDetector<Float32Array<ArrayBuffer>>;
  #sampleRate: number;
  #rafId: number | null = null;
  #startedAt = 0;

  constructor(
    context: AudioContext,
    source: AudioNode,
    options: PitchTrackerOptions = {},
  ) {
    this.#options = { ...DEFAULTS, ...options };
    this.#analyser = context.createAnalyser();
    this.#analyser.fftSize = this.#options.windowSize;
    source.connect(this.#analyser);
    this.#buffer = new Float32Array(this.#analyser.fftSize);
    this.#detector = PitchDetector.forFloat32Array(this.#analyser.fftSize);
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
  stop(): PitchFrame[] {
    if (this.#rafId !== null) cancelAnimationFrame(this.#rafId);
    this.#rafId = null;
    this.#analyser.disconnect();
    return this.frames;
  }

  #sample(): void {
    const { minClarity, minRms, minHz, maxHz } = this.#options;
    this.#analyser.getFloatTimeDomainData(this.#buffer);

    let sumSquares = 0;
    for (const x of this.#buffer) sumSquares += x * x;
    const rms = Math.sqrt(sumSquares / this.#buffer.length);

    const [hz, clarity] = this.#detector.findPitch(
      this.#buffer,
      this.#sampleRate,
    );
    const voiced =
      clarity >= minClarity && rms >= minRms && hz >= minHz && hz <= maxHz;

    this.frames.push({
      timeMs: performance.now() - this.#startedAt,
      hz: voiced ? hz : null,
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
