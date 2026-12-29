// Writes a copy of Kokoro's Chinese lexicon in which every radical reads
// exactly as the app teaches it (e.g. 厂 as hǎn, not chǎng), plus a manifest
// of the radicals for the other steps.
//
//   node scripts/radical-audio/build-lexicon.mjs LEXICON_IN LEXICON_OUT MANIFEST_OUT
//
// Kokoro's lexicon maps characters to zhuyin-like phonemes plus a tone digit
// ("滚 ㄍ 文 3"). The phonemes for each pinyin syllable are taken from the
// lexicon itself: the most common entry among single characters whose
// default reading (per pinyin-pro) is that syllable.
// Needs Node 22.18+ (imports app/data/radicals.ts directly).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(join(root, 'package.json'));
const { pinyin, convert } = require('pinyin-pro');
const { RADICALS } = await import(join(root, 'app/data/radicals.ts'));

const [lexiconIn, lexiconOut, manifestOut] = process.argv.slice(2);
if (!manifestOut) {
  throw new Error(
    'usage: build-lexicon.mjs LEXICON_IN LEXICON_OUT MANIFEST_OUT',
  );
}

const lines = readFileSync(lexiconIn, 'utf8').split('\n');
const votes = new Map();
for (const line of lines) {
  const [word, ...phonemes] = line.trim().split(/\s+/);
  if (!word || [...word].length !== 1 || !phonemes.length) continue;
  const key = pinyin(word, { toneType: 'num', v: true });
  const counts = votes.get(key) ?? new Map();
  const value = phonemes.join(' ');
  counts.set(value, (counts.get(value) ?? 0) + 1);
  votes.set(key, counts);
}
const best = (key) => {
  const counts = votes.get(key);
  if (!counts) return null;
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
};

const entries = [];
const manifest = [];
// Keyed by the Kangxi form, which is unique: two radicals can share a
// mainland form (鬥 dòu is simplified to 斗, radical 68 dǒu).
for (const r of RADICALS) {
  const key = convert(r.pinyin, { format: 'symbolToNum' }).replace('ü', 'v');
  const phonemes = best(key);
  if (!phonemes) throw new Error(`No phonemes for ${r.kangxi} ${r.pinyin}`);
  entries.push(`${r.kangxi} ${phonemes}`);
  manifest.push({
    number: r.number,
    character: r.kangxi,
    pinyin: r.pinyin,
    tone: r.tone,
    phonemes,
  });
}

// The radicals' own entries replace any existing ones.
const chars = new Set(RADICALS.map((r) => r.kangxi));
const rest = lines.filter((l) => !chars.has(l.trim().split(/\s+/)[0]));
writeFileSync(lexiconOut, [...entries, ...rest].join('\n'));
writeFileSync(manifestOut, JSON.stringify(manifest, null, 2));
console.log(`Lexicon: ${entries.length} radical entries → ${lexiconOut}`);
