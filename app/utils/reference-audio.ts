import config from 'chinese-radicals-practice/config/environment';

/**
 * Reference pronunciation. Each radical has a pre-generated clip
 * (public/audio/radicals/, made by scripts/radical-audio/ with the Kokoro
 * voice model). If a clip cannot be played, the browser's built-in speech
 * synthesis (Web Speech API) speaks instead, whose quality depends on the
 * browser and operating system.
 */

/** The radical's audio clip, e.g. /audio/radicals/027.mp3. */
export function radicalAudioUrl(radicalNumber: number): string {
  return `${config.rootURL}audio/radicals/${String(radicalNumber).padStart(3, '0')}.mp3`;
}

/** Where the last reference pronunciation came from. */
export type ReferenceSource = 'clip' | 'synthesis';

let playing: { audio: HTMLAudioElement; finish: () => void } | null = null;

/** Plays an audio file. Resolves when it ends, or when another clip replaces it. */
export function playAudioFile(url: string): Promise<void> {
  playing?.audio.pause();
  playing?.finish();
  const audio = new Audio(url);
  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      if (playing?.audio === audio) playing = null;
      resolve();
    };
    playing = { audio, finish };
    audio.addEventListener('ended', finish, { once: true });
    audio.addEventListener(
      'error',
      () => {
        if (playing?.audio === audio) playing = null;
        reject(new Error(`Could not play ${url}`));
      },
      { once: true },
    );
    audio.play().catch((e: unknown) => {
      if (playing?.audio === audio) playing = null;
      reject(e instanceof Error ? e : new Error(String(e)));
    });
  });
}

/**
 * Plays the radical's clip, or speaks `say` with speech synthesis if the
 * clip cannot be played. Resolves with the source used, once playback ends.
 */
export async function playRadical(
  radical: { number: number; say: string },
  playFile: (url: string) => Promise<void> = playAudioFile,
): Promise<ReferenceSource> {
  try {
    await playFile(radicalAudioUrl(radical.number));
    return 'clip';
  } catch (e) {
    if (!isSpeechSynthesisSupported()) throw e;
    await speakMandarin(radical.say);
    return 'synthesis';
  }
}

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
