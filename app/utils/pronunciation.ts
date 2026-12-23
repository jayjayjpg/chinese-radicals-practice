import type { PitchFrame } from 'chinese-radicals-practice/utils/pitch-tracker';
import type { RecognitionResult } from 'chinese-radicals-practice/utils/speech-recognition';
import {
  hanOnly,
  toTonelessPinyin,
  toToneNumbers,
} from 'chinese-radicals-practice/utils/pinyin';
import { detectTone, type Tone } from 'chinese-radicals-practice/utils/tone';

/**
 * Checks one spoken syllable against a target syllable and tone, using
 * two independent signals:
 *  - syllable: speech recognition, compared as toneless pinyin (so a
 *    homophone like 是 for 事 still counts). Up to two engines hear the same
 *    recording: SenseVoice on the device and the browser's Web Speech API;
 *  - tone: the pitch contour from pitchy, classified by rules in ./tone.
 */

/** Which speech recogniser produced a result. */
export type RecognitionEngine = 'sense-voice' | 'web-speech';

export const ENGINE_NAMES: Record<RecognitionEngine, string> = {
  'sense-voice': 'on this device (SenseVoice)',
  'web-speech': 'browser speech recognition',
};

export interface EngineRecognition {
  engine: RecognitionEngine;
  result: RecognitionResult;
  /** How long recognition took after the recording ended, if measured. */
  durationMs?: number;
}

export interface PronunciationTarget {
  /** Tone-marked pinyin, e.g. "hǎn". */
  pinyin: string;
  tone: Tone;
}

/**
 * - match / mismatch: checked, right or wrong
 * - not-heard: nothing usable in the recording
 * - unavailable: this browser cannot check it
 * - error: the check itself failed (e.g. speech recognition had no network)
 */
export type CheckStatus =
  'match' | 'mismatch' | 'not-heard' | 'unavailable' | 'error';

export interface SyllableCheck {
  status: CheckStatus;
  /** What the recogniser heard (best guess), if anything. */
  heard: string;
  /** The matching character, when the status is "match". */
  matchedCharacter: string | null;
  /**
   * Tone of the matching character as the recogniser wrote it. Weak
   * evidence only: the recogniser picks likely words, not exact tones.
   */
  recognizerTone: number | null;
  /** Speech recognition error code when the status is "error", e.g. "network". */
  error: string | null;
  /** The engine behind this check; `null` when no engine ran. */
  engine: RecognitionEngine | null;
}

export interface ToneCheck {
  status: CheckStatus;
  detected: Tone | null;
  semitones: number[];
  medianHz: number | null;
}

export interface Evaluation {
  target: PronunciationTarget;
  /** The deciding syllable check (see `combineSyllableChecks`). */
  syllable: SyllableCheck;
  /** Every engine's own check, in order of preference. */
  syllables: SyllableCheck[];
  tone: ToneCheck;
  /** Syllable matched (or could not be checked) and tone matched. */
  passed: boolean;
}

/** "Hǎn" → "han", "nǚ" → "nü". */
export function stripTone(syllable: string): string {
  return syllable
    .normalize('NFD')
    .replace(/[̀́̄̌]/g, '') // tone marks, keeping the ü diaeresis
    .normalize('NFC')
    .replace(/v/g, 'ü')
    .toLowerCase();
}

export function checkSyllable(
  target: PronunciationTarget,
  recognition: RecognitionResult | null,
  engine: RecognitionEngine | null = null,
): SyllableCheck {
  if (!recognition) {
    return {
      status: 'unavailable',
      heard: '',
      matchedCharacter: null,
      recognizerTone: null,
      error: null,
      engine,
    };
  }

  const heard = recognition.bestTranscript;
  const wanted = stripTone(target.pinyin);

  for (const alternatives of recognition.results) {
    for (const alternative of alternatives) {
      const han = hanOnly(alternative);
      // Convert the whole phrase at once so readings use context.
      const syllables = toTonelessPinyin(han).map(stripTone);
      const tones = toToneNumbers(han);
      const i = syllables.indexOf(wanted);
      if (i >= 0) {
        return {
          status: 'match',
          heard: alternative,
          matchedCharacter: [...han][i] ?? null,
          recognizerTone: tones[i] ?? null,
          error: null,
          engine,
        };
      }
    }
  }

  // An error with nothing recognised means the syllable was never checked:
  // report that instead of blaming the speaker.
  if (recognition.error && !hanOnly(heard)) {
    return {
      status: 'error',
      heard,
      matchedCharacter: null,
      recognizerTone: null,
      error: recognition.error,
      engine,
    };
  }

  return {
    status: hanOnly(heard) ? 'mismatch' : 'not-heard',
    heard,
    matchedCharacter: null,
    recognizerTone: null,
    error: null,
    engine,
  };
}

/** Most informative first: what the speaker said beats a failed check. */
const STATUS_RANK: Record<CheckStatus, number> = {
  match: 0,
  mismatch: 1,
  'not-heard': 2,
  error: 3,
  unavailable: 4,
};

/**
 * One verdict from several engines' checks (given in order of preference).
 * The syllable counts as right if any engine heard it: each engine only
 * guesses likely words, so one missing it is weaker evidence than another
 * hearing it. Otherwise the most informative check decides, preferring the
 * earlier engine on a tie.
 */
export function combineSyllableChecks(
  checks: readonly SyllableCheck[],
): SyllableCheck {
  let best: SyllableCheck | null = null;
  for (const check of checks) {
    if (!best || STATUS_RANK[check.status] < STATUS_RANK[best.status]) {
      best = check;
    }
  }
  return best ?? checkSyllable({ pinyin: '', tone: 1 }, null);
}

export function checkTone(
  target: PronunciationTarget,
  frames: readonly PitchFrame[],
  speakerReferenceHz: number | null,
): ToneCheck {
  const detection = detectTone(frames, speakerReferenceHz);
  if (!detection) {
    return {
      status: 'not-heard',
      detected: null,
      semitones: [],
      medianHz: null,
    };
  }
  return {
    status: detection.tone === target.tone ? 'match' : 'mismatch',
    detected: detection.tone,
    semitones: detection.semitones,
    medianHz: detection.medianHz,
  };
}

/**
 * @param recognitions every engine that heard the recording, in order of
 *   preference; empty when none could (then only the tone is checked)
 */
export function evaluatePronunciation(
  target: PronunciationTarget,
  recognitions: readonly EngineRecognition[],
  frames: readonly PitchFrame[],
  speakerReferenceHz: number | null,
): Evaluation {
  const syllables = recognitions.map((r) =>
    checkSyllable(target, r.result, r.engine),
  );
  const syllable = combineSyllableChecks(syllables);
  const tone = checkTone(target, frames, speakerReferenceHz);
  const syllableOk =
    syllable.status === 'match' ||
    syllable.status === 'unavailable' ||
    syllable.status === 'error';
  return {
    target,
    syllable,
    syllables,
    tone,
    passed: syllableOk && tone.status === 'match',
  };
}
