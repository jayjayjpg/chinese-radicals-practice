// Generates the reference clips in public/audio/radicals/ with a prebuilt
// Microsoft Azure AI Speech neural voice (default zh-CN-YunxiNeural).
//
// Licence: Microsoft's Product Terms let customers of the *paid* tier (S0)
// use the audio of prebuilt neural voices, including commercially; the free
// tier (F0) is not covered. Use an S0 Speech resource, disclose that the
// voice is synthetic, and keep a dated copy of the terms (see
// licenses/README.md).
//
//   AZURE_SPEECH_KEY=… AZURE_SPEECH_REGION=westeurope \
//     npm run generate:azure-audio                # all 214 radicals
//   npm run generate:azure-audio -- 27 53         # only these radicals
//   npm run generate:azure-audio -- --dry-run 27  # print the SSML, no key needed
//   npm run generate:azure-audio -- --plain 50    # no pinyin hint if unambiguous
//
// Optional: AZURE_VOICE (default zh-CN-YunxiNeural), AZURE_RATE (speaking
// rate, default -20%), OUT (default
// public/audio/radicals). The key is read from the environment only and is
// never printed or written anywhere.
//
// Each radical is one request. The SSML gives its pinyin explicitly (SAPI
// phonemes, e.g. "chang 3"), so the voice says exactly the reading the app
// practises rather than guessing between readings. 60 ms of silence leads
// each clip: some browsers swallow the very start of a clip.
//
// Updates scripts/azure-audio/last-run.json: when and with which voice each
// clip was generated, and the region, as a record of how the audio was made.
// Needs Node 22.18+ (imports app/data/radicals.ts directly).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const require = createRequire(join(root, 'package.json'));
const { convert, pinyin: readingsOf } = require('pinyin-pro');
const { RADICALS } = await import(join(root, 'app/data/radicals.ts'));

const VOICE = process.env.AZURE_VOICE || 'zh-CN-YunxiNeural';
const FORMAT = 'audio-24khz-48kbitrate-mono-mp3'; // as the existing clips
// Speaking rate: single syllables come out short (300–500 ms), which makes the
// tone hard to hear and to check, so they are slowed down. A relative change
// ("-20%") or one of Azure's keywords ("slow", "x-slow", "medium").
const RATE = process.env.AZURE_RATE || '-20%';
if (!/^(?:[+-]\d{1,2}%|x-slow|slow|medium|fast|x-fast|default)$/.test(RATE)) {
  throw new Error(`AZURE_RATE must be like "-20%" or "slow", got "${RATE}"`);
}
const OUT = process.env.OUT || join(root, 'public/audio/radicals');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const plain = args.includes('--plain');
const numbers = args.filter((a) => !a.startsWith('--')).map(Number);
if (numbers.some((n) => !Number.isInteger(n) || n < 1 || n > 214)) {
  throw new Error('Radical numbers must be whole numbers from 1 to 214.');
}
const radicals = numbers.length
  ? RADICALS.filter((r) => numbers.includes(r.number))
  : RADICALS;

/** "chǎng" → "chang 3"; "lǜ" → "lv 4" (SAPI phonemes for zh-CN). */
/**
 * Azure's zh-CN SAPI notation: the pinyin syllable, a space, then the tone
 * ("chǎng" → "chang 3"), with ü as "v" ("nǚ" → "nv 3"), as in Microsoft's
 * example ph="ni 3 hao 3". Azure rejects initials and finals written apart
 * ("n v 3") with HTTP 400.
 */
function sapiPinyin(pinyin) {
  const numbered = convert(pinyin, { format: 'symbolToNum' })
    .replace(/ü/g, 'v')
    .replace(/u:/g, 'v');
  const match = /^([a-z]+)([1-5])$/.exec(numbered);
  if (!match) throw new Error(`Cannot convert pinyin "${pinyin}"`);
  return `${match[1]} ${match[2]}`;
}

const escapeXml = (s) =>
  s.replace(
    /[<>&'"]/g,
    (c) =>
      ({
        '<': '&lt;',
        '>': '&gt;',
        '&': '&amp;',
        "'": '&apos;',
        '"': '&quot;',
      })[c],
  );

/**
 * The radical with its pinyin as a phoneme hint, so the voice says exactly the
 * reading the app practises. With --plain, a character that has only that one
 * reading is sent as plain text instead, read by the voice's own dictionary.
 */
function spoken(radical) {
  const text = escapeXml(radical.character);
  const readings = readingsOf(radical.character, {
    multiple: true,
    type: 'array',
  });
  if (plain && readings.length === 1 && readings[0] === radical.pinyin) {
    return text;
  }
  return `<phoneme alphabet="sapi" ph="${sapiPinyin(radical.pinyin)}">${text}</phoneme>`;
}

function ssml(radical) {
  return [
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="http://www.w3.org/2001/mstts" xml:lang="zh-CN">`,
    `<voice name="${escapeXml(VOICE)}">`,
    `<mstts:silence type="Leading-exact" value="60ms"/>`,
    `<mstts:silence type="Tailing-exact" value="120ms"/>`,
    `<prosody rate="${RATE}">${spoken(radical)}</prosody>`,
    `</voice>`,
    `</speak>`,
  ].join('');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function synthesize(radical, { key, region }) {
  const url = `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`;
  for (let attempt = 1; ; attempt++) {
    // The script needs Node 22.18+ (see the top), where fetch is stable.
    // eslint-disable-next-line n/no-unsupported-features/node-builtins
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': key,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': FORMAT,
        'User-Agent': 'radical-audio-generator',
      },
      body: ssml(radical),
    });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    // Rate limited or a passing server error: wait and retry a few times.
    if ((res.status === 429 || res.status >= 500) && attempt < 5) {
      const wait =
        Number(res.headers.get('retry-after')) * 1000 || 2000 * attempt;
      await sleep(wait);
      continue;
    }
    const detail = (await res.text()).slice(0, 300);
    const hint =
      res.status === 400
        ? ` (Azure rejected the SSML, e.g. an unknown phoneme in ph="${sapiPinyin(radical.pinyin)}")`
        : res.status === 401
          ? ' (check AZURE_SPEECH_KEY and that AZURE_SPEECH_REGION is the resource’s region)'
          : '';
    throw new Error(
      `Radical ${radical.number} ${radical.character}: HTTP ${res.status}${hint} ${detail}`,
    );
  }
}

async function generate() {
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) {
    throw new Error(
      'Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION (from the Speech resource’s "Keys and Endpoint" page).',
    );
  }

  mkdirSync(OUT, { recursive: true });
  const written = [];
  for (const r of radicals) {
    const audio = await synthesize(r, { key, region });
    const file = join(OUT, `${String(r.number).padStart(3, '0')}.mp3`);
    writeFileSync(file, audio);
    written.push(r.number);
    process.stdout.write(
      `\r${written.length}/${radicals.length} ${r.character} ${r.pinyin}   `,
    );
    await sleep(150); // stay well under the request rate limit
  }
  process.stdout.write('\n');

  // Merge into the record, so that regenerating some clips keeps the dates
  // of the others.
  const recordFile = join(here, 'last-run.json');
  const record = existsSync(recordFile)
    ? JSON.parse(readFileSync(recordFile, 'utf8'))
    : {};
  // Older records kept one voice for all clips: { voice, generatedAt,
  // radicals: [...] } or { voice, clips: { n: date } }.
  const clips = {};
  for (const n of record.radicals ?? []) {
    clips[n] = { generatedAt: record.generatedAt, voice: record.voice };
  }
  for (const [n, entry] of Object.entries(record.clips ?? {})) {
    clips[n] =
      typeof entry === 'string'
        ? { generatedAt: entry, voice: record.voice }
        : entry;
  }
  const now = new Date().toISOString();
  for (const n of written) {
    clips[n] = { generatedAt: now, voice: VOICE, rate: RATE };
  }
  // Mixed voices or rates mean a partial run changed only some clips.
  const voices = [...new Set(Object.values(clips).map((c) => c.voice))];
  const rates = [...new Set(Object.values(clips).map((c) => c.rate ?? '0%'))];
  writeFileSync(
    recordFile,
    JSON.stringify(
      {
        // All voices and rates in use; more than one means mixed clips.
        voices,
        rates,
        region,
        outputFormat: FORMAT,
        // Radical number → when and with which voice its clip was generated.
        clips,
      },
      null,
      2,
    ) + '\n',
  );
  console.log(`Wrote ${written.length} clips with ${VOICE} to ${OUT}.`);
  if (voices.length > 1 || rates.length > 1) {
    console.log(
      `Note: the clips now mix voices (${voices.join(', ')}) or rates (${rates.join(', ')}); run all 214 to make them consistent.`,
    );
  }
}

if (dryRun) {
  for (const r of radicals) console.log(`${r.number} ${r.pinyin}\t${ssml(r)}`);
} else {
  await generate();
}
