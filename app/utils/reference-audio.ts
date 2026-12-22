/**
 * Reference pronunciation through the browser's built-in speech synthesis
 * (Web Speech API), using a Mandarin (zh-CN) voice. Nothing is downloaded or
 * bundled; voice quality depends on the browser and operating system.
 */

const VOICES_TIMEOUT_MS = 1500;

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** Voices load asynchronously in some browsers (Chrome), so wait for them. */
function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  const voices = synth.getVoices();
  if (voices.length) return Promise.resolve(voices);
  return new Promise((resolve) => {
    const done = () => {
      synth.removeEventListener('voiceschanged', done);
      resolve(synth.getVoices());
    };
    synth.addEventListener('voiceschanged', done);
    setTimeout(done, VOICES_TIMEOUT_MS);
  });
}

/** Prefers mainland Mandarin (zh-CN) over Cantonese (zh-HK) and Taiwanese Mandarin (zh-TW). */
export function pickMandarinVoice(
  voices: readonly SpeechSynthesisVoice[],
): SpeechSynthesisVoice | null {
  const lang = (v: SpeechSynthesisVoice) =>
    v.lang.replace('_', '-').toLowerCase();
  return (
    voices.find((v) => lang(v) === 'zh-cn') ??
    voices.find((v) => lang(v).startsWith('cmn')) ??
    voices.find((v) => lang(v) === 'zh-tw') ??
    null
  );
}

export async function hasMandarinVoice(): Promise<boolean> {
  if (!isSpeechSynthesisSupported()) return false;
  return pickMandarinVoice(await loadVoices()) !== null;
}

/** Speaks `text` in Mandarin. Resolves when speech ends. */
export async function speakMandarin(text: string, rate = 0.8): Promise<void> {
  if (!isSpeechSynthesisSupported()) {
    throw new Error('This browser has no speech synthesis.');
  }
  const voice = pickMandarinVoice(await loadVoices());
  const synth = window.speechSynthesis;
  synth.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'zh-CN';
  utterance.rate = rate;
  if (voice) utterance.voice = voice;

  await new Promise<void>((resolve, reject) => {
    utterance.onend = () => resolve();
    utterance.onerror = (e) =>
      e.error === 'interrupted' || e.error === 'canceled'
        ? resolve()
        : reject(new Error(`Speech synthesis failed: ${e.error}`));
    synth.speak(utterance);
  });
}
