// Cuts each radical out of its carrier sentences, checks every take and
// keeps the best one.
//
//   node scripts/radical-audio/cut-and-check.mjs MANIFEST SENTENCE_DIR CUT_DIR REPORT
//
// For every take SENTENCE_DIR/<take>/NNN.wav (see synthesize.py):
//  1. SenseVoice (vendor/sherpa-onnx, see `npm run fetch:sense-voice`)
//     transcribes the sentence; its per-character timestamps locate the
//     radical (first or last character).
//  2. The clip is cut at the quietest 10 ms between the radical and its
//     neighbouring character.
//  3. The cut clip is checked the way the app checks a learner: SenseVoice
//     for the syllable, the app's own rule-based classifier (app/utils/tone.ts)
//     for the tone.
// The best take per radical goes to CUT_DIR/NNN.wav; all results to REPORT. Needs Node 22.18+ and ffmpeg.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
const require = createRequire(path.join(root, 'package.json'));
const { pinyin } = require('pinyin-pro');
const { detectTone, analyzeSyllableContour } = await import(
  path.join(root, 'app/utils/tone.ts')
);
const { VoicePitchDetector } = await import(
  path.join(root, 'app/utils/pitch-detect.ts')
);

const USAGE = `usage:
  cut-and-check.mjs MANIFEST SENTENCE_DIR CUT_DIR REPORT
  cut-and-check.mjs --recheck MANIFEST CLIP_DIR REPORT NUMBERS...`;
const recheck = process.argv[2] === '--recheck';
const args = process.argv.slice(recheck ? 3 : 2);
const [manifestPath] = args;
const [sentenceDir, cutDir, reportPath] = recheck
  ? [null, args[1], args[2]]
  : args.slice(1, 4);
const recheckNumbers = recheck ? args.slice(3).map(Number) : [];
if (!reportPath || (recheck && !recheckNumbers.length)) throw new Error(USAGE);
// The voice's usual pitch for the tone check; measured from the clips when
// not given (only meaningful when all radicals are generated).
const fixedRefHz = process.env.VOICE_REF_HZ
  ? Number(process.env.VOICE_REF_HZ)
  : null;
const radicals = new Map(
  JSON.parse(fs.readFileSync(manifestPath, 'utf8')).map((r) => [r.number, r]),
);

// --- WAV in/out (16-bit mono PCM) ------------------------------------------
function readWav(file) {
  const b = fs.readFileSync(file);
  let o = 12;
  let rate = 0;
  while (o < b.length) {
    const id = b.toString('ascii', o, o + 4);
    const size = b.readUInt32LE(o + 4);
    if (id === 'fmt ') rate = b.readUInt32LE(o + 12);
    if (id === 'data') {
      const samples = new Float32Array(size / 2);
      for (let i = 0; i < samples.length; i++) {
        samples[i] = b.readInt16LE(o + 8 + i * 2) / 32768;
      }
      return { rate, samples };
    }
    o += 8 + size + (size % 2);
  }
  throw new Error(`${file}: no audio data`);
}

function writeWav(file, { rate, samples }) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + samples.length * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); // PCM
  b.writeUInt16LE(1, 22); // mono
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    b.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  fs.writeFileSync(file, b);
}

const tmp = fs.mkdtempSync(
  path.join(path.dirname(path.resolve(cutDir)), '.sv16-'),
);
function to16k(file) {
  const out = path.join(
    tmp,
    `${path.basename(file, '.wav')}-${Math.random()}.wav`,
  );
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-i',
    file,
    '-ar',
    '16000',
    '-ac',
    '1',
    out,
  ]);
  const wav = readWav(out);
  fs.rmSync(out);
  return wav.samples;
}

// --- SenseVoice (the WebAssembly build the app uses, run in Node) -----------
const svDir = path.join(root, 'vendor', 'sherpa-onnx');
if (!fs.existsSync(path.join(svDir, 'sherpa-onnx-wasm-main-vad-asr.data'))) {
  throw new Error(
    'vendor/sherpa-onnx is missing: run `npm run fetch:sense-voice` first.',
  );
}
globalThis.Module = {
  locateFile: (p) => path.join(svDir, p),
  print() {},
  printErr() {},
};
const runtimeReady = new Promise((resolve) => {
  globalThis.Module.onRuntimeInitialized = resolve;
});
for (const f of ['sherpa-onnx-online-stream.js', 'sherpa-onnx-asr.js']) {
  globalThis.module = { exports: {} };
  vm.runInThisContext(fs.readFileSync(path.join(svDir, f), 'utf8'), {
    filename: f,
  });
}
delete globalThis.module;
vm.runInThisContext(
  '(function (require, __dirname, __filename, module, exports) { var Module = globalThis.Module;\n' +
    fs.readFileSync(
      path.join(svDir, 'sherpa-onnx-wasm-main-vad-asr.js'),
      'utf8',
    ) +
    '\n})',
  { filename: 'sherpa-onnx-wasm-main-vad-asr.js' },
)(require, svDir, path.join(svDir, 'main.js'), { exports: {} }, {});
await runtimeReady;
const recognizer = new globalThis[Symbol.for('sherpaOnnx.OfflineRecognizer')](
  {
    modelConfig: {
      senseVoice: {
        model: './sense-voice.onnx',
        language: 'zh',
        useInverseTextNormalization: 0,
      },
      tokens: './tokens.txt',
      numThreads: 2,
      debug: 0,
    },
  },
  globalThis.Module,
);
function transcribe(samples16k) {
  const stream = recognizer.createStream();
  stream.acceptWaveform(16000, samples16k);
  recognizer.decode(stream);
  const result = recognizer.getResult(stream);
  stream.free();
  return result;
}

// --- Cutting -----------------------------------------------------------------
function rmsPerHop(samples, hop) {
  const rms = [];
  for (let i = 0; i + hop <= samples.length; i += hop) {
    let e = 0;
    for (let j = i; j < i + hop; j++) e += samples[j] ** 2;
    rms.push(Math.sqrt(e / hop));
  }
  return rms;
}
const quietestBetween = (rms, from, to) => {
  let best = from;
  for (let k = from; k <= to && k < rms.length; k++)
    if (rms[k] < rms[best]) best = k;
  return best;
};

/**
 * Cuts the radical out of its sentence, at the quietest 10 ms between it and
 * its neighbouring character (located by SenseVoice's timestamps).
 */
function cutRadical({ rate, samples }, timestamps, position) {
  const hop = Math.round(rate * 0.01);
  const rms = rmsPerHop(samples, hop);
  const peak = Math.max(...rms);
  const at = (seconds) => Math.round(seconds * 100);
  let start;
  let end;
  if (position === 'end') {
    const from = at(
      Math.max(timestamps.at(-2) + 0.1, timestamps.at(-1) - 0.25),
    );
    start = quietestBetween(rms, from, at(timestamps.at(-1)));
    end = rms.length - 1;
    while (end > start && rms[end] < peak * 0.03) end--;
    end += 8; // let it ring out for 80 ms
  } else {
    end = quietestBetween(rms, at(timestamps[0] + 0.06), at(timestamps[1]));
    start = 0;
    while (start < end && rms[start] < peak * 0.03) start++;
    start = Math.max(0, start - 3);
  }
  const out = samples.slice(start * hop, Math.min(samples.length, end * hop));
  // Short fades against clicks, then normalise the peak to -1 dBFS.
  const fade = Math.round(rate * 0.008);
  for (let i = 0; i < fade; i++) {
    out[i] *= i / fade;
    out[out.length - 1 - i] *= i / fade;
  }
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  const gain = max ? 0.891 / max : 1;
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  return { rate, samples: out };
}

// --- Checking ----------------------------------------------------------------
// Pitch frames as the browser records them: ~43 ms windows, every 16 ms.
function pitchFrames({ rate, samples }) {
  const win = Math.round(rate * 0.0427);
  const hop = Math.round(rate * 0.016);
  const detector = new VoicePitchDetector(win);
  const frames = [];
  for (let i = 0; i + win <= samples.length; i += hop) {
    const w = samples.subarray(i, i + win);
    let e = 0;
    for (const v of w) e += v * v;
    const rms = Math.sqrt(e / win);
    const [hz, clarity] = detector.findPitch(w, rate);
    // As DEFAULT_THRESHOLDS in app/utils/pitch-tracker.ts.
    const voiced = rms >= 0.01 && clarity >= 0.5 && hz >= 60 && hz <= 500;
    frames.push({
      timeMs: (i / rate) * 1000,
      rawHz: hz,
      clarity,
      rms,
      hz: voiced ? hz : null,
    });
  }
  return frames;
}
const stripTone = (s) => s.normalize('NFD').replace(/[̀́̄̌]/g, '').normalize('NFC');
const heardSyllables = (text) =>
  pinyin(text.replace(/[^一-鿿]/g, ''), {
    toneType: 'none',
    type: 'array',
  }).map((s) => s.replace('v', 'ü'));
const median = (values) => {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};

// --- Report ------------------------------------------------------------------
/** Replaces these radicals' entries in the report, keeping all others. */
function writeReport(updated, refHz, extra = {}) {
  const previous = fs.existsSync(reportPath)
    ? JSON.parse(fs.readFileSync(reportPath, 'utf8'))
    : { summary: {}, clips: [] };
  const byNumber = new Map(previous.clips.map((c) => [c.number, c]));
  for (const c of updated)
    byNumber.set(c.number, { ...byNumber.get(c.number), ...c });
  const clips = [...byNumber.values()].sort((a, b) => a.number - b.number);
  const count = (key) => clips.filter((c) => c[key]).length;
  const summary = {
    ...previous.summary,
    clips: clips.length,
    syllableOk: count('syllableOk'),
    singleSyllable: count('singleSyllable'),
    toneOk: count('toneOk'),
    voiceRefHz: Math.round(refHz ?? previous.summary.voiceRefHz ?? 0),
    ...extra,
  };
  fs.writeFileSync(
    reportPath,
    JSON.stringify({ summary, clips }, null, 2) + '\n',
  );
  console.log(JSON.stringify({ ...summary, takes: undefined }));
}

/** Checks finished clips again (e.g. after shape-tone3.py) and updates the report. */
function recheckClips() {
  const previous = fs.existsSync(reportPath)
    ? JSON.parse(fs.readFileSync(reportPath, 'utf8'))
    : { summary: {} };
  const refHz = fixedRefHz ?? previous.summary.voiceRefHz;
  if (!refHz)
    throw new Error('Set VOICE_REF_HZ: the report has no voice pitch yet.');
  const updated = recheckNumbers.map((number) => {
    const radical = radicals.get(number);
    const file = path.join(cutDir, `${String(number).padStart(3, '0')}.wav`);
    const clip = readWav(file);
    const heard = transcribe(to16k(file)).text;
    const syllables = heardSyllables(heard);
    const frames = pitchFrames(clip);
    const detectedTone = detectTone(frames, refHz)?.tone ?? null;
    return {
      number,
      heard,
      syllableOk: syllables.includes(stripTone(radical.pinyin)),
      singleSyllable: syllables.length === 1,
      detectedTone,
      toneOk: detectedTone === radical.tone,
      durationMs: Math.round((clip.samples.length / clip.rate) * 1000),
      reshaped: true,
    };
  });
  fs.rmSync(tmp, { recursive: true });
  writeReport(updated, refHz);
}

// --- Takes ---------------------------------------------------------------------
function cutAndCheckTakes() {
  const takes = JSON.parse(
    fs.readFileSync(path.join(sentenceDir, 'takes.json'), 'utf8'),
  );
  const work = path.join(tmp, 'takes');
  fs.mkdirSync(work);
  const candidates = []; // every take of every radical
  for (const take of takes) {
    const dir = path.join(sentenceDir, take.id);
    for (const file of fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.wav'))
      .sort()) {
      const radical = radicals.get(parseInt(file, 10));
      if (!radical) continue;
      const full = transcribe(to16k(path.join(dir, file)));
      const candidate = {
        number: radical.number,
        take: take.id,
        sentence: full.text,
      };
      candidates.push(candidate);
      if (!full.timestamps || full.timestamps.length < 2) {
        candidate.problem = 'could not locate the radical in the sentence';
        continue;
      }
      const clip = cutRadical(
        readWav(path.join(dir, file)),
        full.timestamps,
        take.position,
      );
      candidate.file = path.join(work, `${take.id}-${file}`);
      writeWav(candidate.file, clip);
      const heard = transcribe(to16k(candidate.file)).text;
      const syllables = heardSyllables(heard);
      Object.assign(candidate, {
        heard,
        syllableOk: syllables.includes(stripTone(radical.pinyin)),
        singleSyllable: syllables.length === 1,
        durationMs: Math.round((clip.samples.length / clip.rate) * 1000),
        frames: pitchFrames(clip),
      });
    }
  }

  // The voice's usual pitch, as the app calibrates a speaker.
  const refHz =
    fixedRefHz ??
    median(
      candidates
        .filter((c) => c.frames)
        .map((c) => median(c.frames.filter((f) => f.hz).map((f) => f.hz)))
        .filter(Boolean),
    );
  for (const c of candidates) {
    if (!c.frames) continue;
    const radical = radicals.get(c.number);
    c.detectedTone = detectTone(c.frames, refHz)?.tone ?? null;
    c.toneOk = c.detectedTone === radical.tone;
    c.toneProblem = analyzeSyllableContour(c.frames).failure;
    delete c.frames;
  }

  // Best take per radical: right syllable first, then right tone, then no
  // stray sounds; ties go to the earlier carrier.
  const takeById = new Map(takes.map((t) => [t.id, t]));
  const preferred = (c) =>
    takeById.get(c.take).preferForTones?.includes(radicals.get(c.number).tone);
  const score = (c) =>
    (c.syllableOk ? 4 : 0) +
    (c.toneOk ? 3 : 0) +
    (c.singleSyllable ? 2 : 0) +
    (preferred(c) ? 1 : 0);
  fs.mkdirSync(cutDir, { recursive: true });
  const clips = [];
  for (const radical of radicals.values()) {
    const mine = candidates.filter(
      (c) => c.number === radical.number && c.file,
    );
    if (!mine.length) continue;
    const best = mine.reduce((a, b) => (score(b) > score(a) ? b : a));
    fs.copyFileSync(
      best.file,
      path.join(cutDir, `${String(radical.number).padStart(3, '0')}.wav`),
    );
    clips.push({
      number: radical.number,
      character: radical.character,
      pinyin: radical.pinyin,
      tone: radical.tone,
      take: best.take,
      heard: best.heard,
      syllableOk: best.syllableOk,
      singleSyllable: best.singleSyllable,
      detectedTone: best.detectedTone,
      toneOk: best.toneOk,
      durationMs: best.durationMs,
      otherTakes: mine
        .filter((c) => c !== best)
        .map(({ take, heard, detectedTone }) => ({
          take,
          heard,
          detectedTone,
        })),
    });
  }
  fs.rmSync(tmp, { recursive: true });
  writeReport(
    clips.map((c) => ({ ...c, reshaped: false })),
    refHz,
    {
      takes: Object.fromEntries(takes.map((t) => [t.id, t.text])),
    },
  );
}

if (recheck) recheckClips();
else cutAndCheckTakes();
