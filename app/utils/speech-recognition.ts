/**
 * Thin wrapper around the browser's Web Speech API (speech recognition).
 *
 * Note: Chrome and Edge send the audio to a cloud service for recognition.
 * Firefox has no implementation, so callers must handle `null`.
 */

export interface RecognitionResult {
  /** One entry per recognised phrase; each holds up to `maxAlternatives` guesses, best first. */
  results: string[][];
  /** Best guess for each phrase, joined. Empty string if nothing was recognised. */
  bestTranscript: string;
  /** Recognition error code (e.g. "not-allowed", "network"), if one occurred. */
  error?: string;
}

export interface RecognitionSession {
  /** Ask the engine to finish; `result` resolves once it has. */
  stop(): void;
  result: Promise<RecognitionResult>;
}

/** How long to wait for the engine's `end` event after `stop()` before giving up. */
const STOP_TIMEOUT_MS = 3000;

function getConstructor(): SpeechRecognitionConstructor | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

export function isSpeechRecognitionSupported(): boolean {
  return getConstructor() !== undefined;
}

/** Starts listening. Returns `null` if the browser has no speech recognition. */
export function startRecognition(
  lang = 'zh-CN',
  maxAlternatives = 5,
): RecognitionSession | null {
  const Ctor = getConstructor();
  if (!Ctor) return null;

  const recognition = new Ctor();
  recognition.lang = lang;
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.maxAlternatives = maxAlternatives;

  const results: string[][] = [];
  let error: string | undefined;
  let finish: () => void = () => {};

  const result = new Promise<RecognitionResult>((resolve) => {
    let done = false;
    finish = () => {
      if (done) return;
      done = true;
      resolve({
        results,
        bestTranscript: results.map((alts) => alts[0] ?? '').join(''),
        error,
      });
    };
  });

  recognition.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results.item(i);
      if (!res.isFinal) continue;
      const alts: string[] = [];
      for (let j = 0; j < res.length; j++) alts.push(res.item(j).transcript);
      results.push(alts);
    }
  };
  recognition.onerror = (event) => {
    // "no-speech" and "aborted" just mean nothing was heard.
    if (event.error !== 'no-speech' && event.error !== 'aborted') {
      error = event.error;
    }
  };
  recognition.onend = () => finish();

  try {
    recognition.start();
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
    finish();
  }

  return {
    stop() {
      try {
        recognition.stop();
      } catch {
        // Already stopped.
      }
      setTimeout(finish, STOP_TIMEOUT_MS);
    },
    result,
  };
}

const ERROR_DESCRIPTIONS: Record<string, string> = {
  network:
    "the browser couldn't reach its online speech service (offline, VPN, firewall or ad blocker?)",
  'not-allowed': 'microphone access for speech recognition was blocked',
  'service-not-allowed':
    'this browser does not allow speech recognition here (some Chromium-based browsers lack it)',
  'audio-capture': 'speech recognition could not get audio from the microphone',
  'language-not-supported':
    'Mandarin (zh-CN) is not supported by this speech service',
  'offline-failed': 'the on-device recognizer could not process this recording',
};

/** Error code for a failure of the offline (SenseVoice) recognizer. */
export const OFFLINE_RECOGNITION_FAILED = 'offline-failed';

/** A plain-language explanation of a speech recognition error code. */
export function describeRecognitionError(code: string): string {
  return ERROR_DESCRIPTIONS[code] ?? `speech recognition failed (${code})`;
}
