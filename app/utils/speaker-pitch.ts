import { median } from 'chinese-radicals-practice/utils/tone';

/**
 * Remembers the speaker's usual pitch across recordings (in localStorage),
 * so tone detection can tell a low tone 3 from a high tone 1.
 */

const STORAGE_KEY = 'speaker-pitch-medians';
const KEEP = 20;
/** Recordings needed before the stored pitch is trusted. */
export const MIN_SAMPLES = 3;

function load(): number[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(raw)
      ? raw.filter((x): x is number => typeof x === 'number')
      : [];
  } catch {
    return [];
  }
}

export function speakerSampleCount(): number {
  return load().length;
}

/** The speaker's usual pitch in Hz, or `null` until enough recordings exist. */
export function speakerReferenceHz(): number | null {
  const samples = load();
  return samples.length >= MIN_SAMPLES ? median(samples) : null;
}

export function addSpeakerSample(medianHz: number): void {
  try {
    const samples = [...load(), medianHz].slice(-KEEP);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(samples));
  } catch {
    // Storage unavailable (private mode, quota): calibration just won't persist.
  }
}

export function resetSpeakerPitch(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore.
  }
}
