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
 *  - syllable: the browser's speech recognition, compared as toneless pinyin
 *    (so a homophone like 是 for 事 still counts);
 *  - tone: the pitch contour from pitchy, classified by rules in ./tone.
 */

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
}

export interface ToneCheck {
  status: CheckStatus;
  detected: Tone | null;
  semitones: number[];
  medianHz: number | null;
}

export interface Evaluation {
  target: PronunciationTarget;
  syllable: SyllableCheck;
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
): SyllableCheck {
  if (!recognition) {
    return {
      status: 'unavailable',
      heard: '',
      matchedCharacter: null,
      recognizerTone: null,
      error: null,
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
    };
  }

  return {
    status: hanOnly(heard) ? 'mismatch' : 'not-heard',
    heard,
    matchedCharacter: null,
    recognizerTone: null,
    error: null,
  };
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

export function evaluatePronunciation(
  target: PronunciationTarget,
  recognition: RecognitionResult | null,
  frames: readonly PitchFrame[],
  speakerReferenceHz: number | null,
): Evaluation {
  const syllable = checkSyllable(target, recognition);
  const tone = checkTone(target, frames, speakerReferenceHz);
  const syllableOk =
    syllable.status === 'match' ||
    syllable.status === 'unavailable' ||
    syllable.status === 'error';
  return {
    target,
    syllable,
    tone,
    passed: syllableOk && tone.status === 'match',
  };
}
