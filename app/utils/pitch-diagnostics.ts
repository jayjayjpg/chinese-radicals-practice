import {
  judgeFrame,
  type PitchFrame,
  type PitchThresholds,
} from 'chinese-radicals-practice/utils/pitch-tracker';
import {
  analyzeSyllableContour,
  MAX_GAP_MS,
  MIN_CONTOUR_FRAMES,
  MIN_VOICED_MS,
  type ContourAnalysis,
} from 'chinese-radicals-practice/utils/tone';
import type { RecordingDiagnostics } from 'chinese-radicals-practice/services/voice-recorder';

/**
 * Explains why the pitch pipeline did or did not find a syllable in a
 * recording: which thresholds rejected frames, how the voiced frames were
 * split, and likely causes in plain words.
 */

/** Below this peak loudness the tracker most likely received pure silence. */
const SILENCE_RMS = 0.001;
/** Checks per second below which the screen refresh rate is probably throttled. */
const LOW_FRAME_RATE = 45;
/** Start-up slower than this means words said right after the click are lost. */
export const SLOW_STARTUP_MS = 500;
/** Frames at the very start/end inspected for cut-off speech. */
const EDGE_FRAMES = 3;

export type IssueSeverity = 'problem' | 'info';

export interface Issue {
  severity: IssueSeverity;
  message: string;
}

export interface PitchDiagnosticsReport {
  frames: number;
  durationMs: number;
  framesPerSecond: number;
  voiced: number;
  /** Counts of frames failing each threshold. A frame can fail several. */
  tooQuiet: number;
  unclear: number;
  outOfRange: number;
  /** Frames loud enough, but rejected for clarity or pitch range. */
  loudButRejected: number;
  peakRms: number;
  /** Highest clarity among frames that were loud enough (0 if none). */
  peakClarityWhenLoud: number;
  contour: ContourAnalysis;
  /** Duration of the longest voiced stretch, in ms. */
  longestRunMs: number;
  issues: Issue[];
}

const pct = (n: number, of: number) =>
  of ? `${Math.round((n / of) * 100)}%` : '0%';

export function diagnosePitch(
  frames: readonly PitchFrame[],
  setup: RecordingDiagnostics,
): PitchDiagnosticsReport {
  const t: PitchThresholds = setup.thresholds;
  const judged = frames.map((f) => judgeFrame(f, t));
  const count = (pred: (j: (typeof judged)[number]) => boolean) =>
    judged.filter(pred).length;

  const n = frames.length;
  const durationMs = n ? frames[n - 1]!.timeMs - frames[0]!.timeMs : 0;
  const framesPerSecond = durationMs > 0 ? ((n - 1) / durationMs) * 1000 : 0;
  const voiced = count((j) => j.voiced);
  const tooQuiet = count((j) => j.tooQuiet);
  const unclear = count((j) => j.unclear);
  const outOfRange = count((j) => j.outOfRange);
  const loud = frames.filter((_, i) => !judged[i]!.tooQuiet);
  const loudButRejected = count((j) => !j.tooQuiet && !j.voiced);
  const peakRms = frames.reduce((m, f) => Math.max(m, f.rms), 0);
  const peakClarityWhenLoud = loud.reduce((m, f) => Math.max(m, f.clarity), 0);

  const contour = analyzeSyllableContour(frames);
  const run = contour.longestRun;
  const longestRunMs = run?.durationMs ?? 0;

  const issues: Issue[] = [];
  const problem = (message: string) =>
    issues.push({ severity: 'problem', message });
  const info = (message: string) => issues.push({ severity: 'info', message });

  // --- set-up ---
  if (setup.contextStateAtTrackingStart !== 'running') {
    problem(
      `Audio analysis was not running when tracking began (state: "${setup.contextStateAtTrackingStart}"), so the pitch tracker received silence.`,
    );
  }
  if (n === 0) {
    problem('No pitch checks were taken at all.');
  } else if (peakRms < SILENCE_RMS) {
    problem(
      `The pitch tracker received silence the whole time (peak volume ${peakRms.toFixed(4)}), although the recording itself may play back fine.`,
    );
  }
  if (setup.micSettings.autoGainControl === false) {
    info(
      'The browser did not apply automatic gain, so a quiet mic stays quiet.',
    );
  }
  if (n > 1 && framesPerSecond < LOW_FRAME_RATE) {
    problem(
      `Only ${framesPerSecond.toFixed(0)} pitch checks per second (60 or more is typical). The screen refresh is probably throttled (Low Power Mode, a busy page or a background tab), so the tone is judged from fewer points.`,
    );
  }

  if (setup.startupMs > SLOW_STARTUP_MS) {
    problem(
      setup.micReused
        ? `Recording started ${Math.round(setup.startupMs)} ms after the click, although the microphone was already open. Anything said before “Speak now” was not recorded.`
        : `The microphone took ${Math.round(setup.startupMs)} ms to start after the click. Anything said before “Speak now” was not recorded. The next recordings reuse the open microphone and start right away.`,
    );
  }

  // --- thresholds ---
  if (n && peakRms >= SILENCE_RMS && peakRms < t.minRms * 2) {
    problem(
      `The voice is barely above the volume threshold: peak ${peakRms.toFixed(3)} against a minimum of ${t.minRms}. ${pct(tooQuiet, n)} of checks were too quiet.`,
    );
  }
  if (loud.length && loudButRejected / loud.length > 0.5) {
    problem(
      `${loudButRejected} of ${loud.length} loud-enough checks (${pct(loudButRejected, loud.length)}) were rejected for clarity or pitch range. The best clarity was ${peakClarityWhenLoud.toFixed(2)} against a minimum of ${t.minClarity}.`,
    );
  }

  // --- syllable finding ---
  if (contour.failure === 'run-too-short' && run) {
    problem(
      `The longest voiced stretch lasts ${Math.round(run.durationMs)} ms (${run.voicedFrames} checks); at least ${MIN_VOICED_MS} ms are needed.` +
        (contour.runCount > 1
          ? ` Voiced checks were split into ${contour.runCount} stretches by gaps longer than ${MAX_GAP_MS} ms.`
          : ''),
    );
  } else if (contour.failure === 'too-short-after-cleaning') {
    problem(
      `After removing octave jumps and trimming the edges, ${contour.afterTrim} checks were left; at least ${MIN_CONTOUR_FRAMES} are needed.`,
    );
  } else if (
    contour.failure === 'no-voiced-frames' &&
    n &&
    peakRms >= SILENCE_RMS
  ) {
    problem('No check passed all three thresholds.');
  }

  // --- timing ---
  const edgeLoud = (slice: readonly PitchFrame[]) =>
    slice.length > 0 && slice.every((f) => f.rms >= t.minRms);
  if (n > EDGE_FRAMES * 2 && edgeLoud(frames.slice(0, EDGE_FRAMES))) {
    info(
      `Sound was already loud when tracking began, ${Math.round(setup.startupMs)} ms after the click: the start of the syllable may have been cut off.`,
    );
  }
  if (n > EDGE_FRAMES * 2 && edgeLoud(frames.slice(-EDGE_FRAMES))) {
    info(
      'Sound was still loud when recording stopped: the end of the syllable may have been cut off.',
    );
  }

  return {
    frames: n,
    durationMs,
    framesPerSecond,
    voiced,
    tooQuiet,
    unclear,
    outOfRange,
    loudButRejected,
    peakRms,
    peakClarityWhenLoud,
    contour,
    longestRunMs,
    issues,
  };
}
