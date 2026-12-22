import { pinyin } from 'pinyin-pro';

/** Keeps only CJK ideographs (drops punctuation, spaces, Latin text). */
export function hanOnly(text: string): string {
  return text.replace(/[^一-鿿]/g, '');
}

/** Tone-marked pinyin per character, e.g. "你好" → ["nǐ", "hǎo"]. */
export function toPinyin(text: string): string[] {
  const han = hanOnly(text);
  return han ? pinyin(han, { type: 'array' }) : [];
}

/** Pinyin without tones, e.g. "你好" → ["ni", "hao"]. Use this to compare syllables across homophones. */
export function toTonelessPinyin(text: string): string[] {
  const han = hanOnly(text);
  return han ? pinyin(han, { type: 'array', toneType: 'none' }) : [];
}

/** Tone numbers per character (0 = neutral), e.g. "你好" → [3, 3]. */
export function toToneNumbers(text: string): number[] {
  const han = hanOnly(text);
  return han ? pinyin(han, { type: 'array', pattern: 'num' }).map(Number) : [];
}
