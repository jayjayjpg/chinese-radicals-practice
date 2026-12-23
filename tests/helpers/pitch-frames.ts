import type { PitchFrame } from 'chinese-radicals-practice/utils/pitch-tracker';
import type { RecordingDiagnostics } from 'chinese-radicals-practice/services/voice-recorder';
import { DEFAULT_THRESHOLDS } from 'chinese-radicals-practice/utils/pitch-tracker';

/** One pitch check, voiced unless the values say otherwise. */
export function frame(
  timeMs: number,
  {
    rawHz = 200,
    clarity = 0.95,
    rms = 0.05,
  }: Partial<Pick<PitchFrame, 'rawHz' | 'clarity' | 'rms'>> = {},
): PitchFrame {
  const t = DEFAULT_THRESHOLDS;
  const voiced =
    clarity >= t.minClarity &&
    rms >= t.minRms &&
    rawHz >= t.minHz &&
    rawHz <= t.maxHz;
  return { timeMs, hz: voiced ? rawHz : null, rawHz, clarity, rms };
}

/** `count` checks spaced `stepMs` apart, starting at `fromMs`. */
export function frames(
  count: number,
  values: Parameters<typeof frame>[1] = {},
  { fromMs = 0, stepMs = 16 } = {},
): PitchFrame[] {
  return Array.from({ length: count }, (_, i) =>
    frame(fromMs + i * stepMs, values),
  );
}

export const silence = (
  count: number,
  opts?: { fromMs?: number; stepMs?: number },
) => frames(count, { rawHz: 0, clarity: 0, rms: 0.0005 }, opts);

export function setup(
  overrides: Partial<RecordingDiagnostics> = {},
): RecordingDiagnostics {
  return {
    contextStateAtCreate: 'running',
    contextStateAtTrackingStart: 'running',
    sampleRate: 48000,
    startupMs: 120,
    micReused: false,
    noiseFloor: 0.001,
    micLabel: 'Test mic',
    micSettings: {
      autoGainControl: true,
      echoCancellation: false,
      noiseSuppression: false,
    },
    thresholds: { ...DEFAULT_THRESHOLDS },
    windowSize: 2048,
    ...overrides,
  };
}
