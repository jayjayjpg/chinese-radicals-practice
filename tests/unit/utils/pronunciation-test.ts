import { module, test } from 'qunit';
import {
  checkSyllable,
  combineSyllableChecks,
  evaluatePronunciation,
  stripTone,
  type EngineRecognition,
  type RecognitionEngine,
} from 'chinese-radicals-practice/utils/pronunciation';
import type { RecognitionResult } from 'chinese-radicals-practice/utils/speech-recognition';

const heard = (...alternatives: string[]): RecognitionResult => ({
  results: [alternatives],
  bestTranscript: alternatives[0] ?? '',
});

/** One engine's result, as evaluatePronunciation takes it. */
const by = (
  result: RecognitionResult,
  engine: RecognitionEngine = 'web-speech',
): EngineRecognition[] => [{ engine, result }];

// Falls one octave (12 semitones) over the syllable: a clear tone 4.
const fallingFrames = Array.from({ length: 30 }, (_, i) => {
  const hz = 260 * 2 ** -(i / 29);
  return { timeMs: i * 16, hz, rawHz: hz, clarity: 0.95, rms: 0.1 };
});

module('Unit | Utility | pronunciation', function () {
  test('stripTone removes tone marks but keeps ü', function (assert) {
    assert.strictEqual(stripTone('hǎn'), 'han');
    assert.strictEqual(stripTone('nǚ'), 'nü');
    assert.strictEqual(stripTone('lv'), 'lü');
  });

  test('a homophone counts as the right syllable', function (assert) {
    const check = checkSyllable({ pinyin: 'hǎn', tone: 3 }, heard('喊'));
    assert.strictEqual(check.status, 'match');
    assert.strictEqual(check.matchedCharacter, '喊');
    assert.strictEqual(check.recognizerTone, 3);
  });

  test('the syllable can match inside a longer phrase or a later alternative', function (assert) {
    assert.strictEqual(
      checkSyllable({ pinyin: 'nǚ', tone: 3 }, heard('男', '女人')).status,
      'match',
    );
  });

  test('a different syllable is a mismatch', function (assert) {
    assert.strictEqual(
      checkSyllable({ pinyin: 'zhǔ', tone: 3 }, heard('组')).status,
      'mismatch',
    );
  });

  test('silence and missing recognition are reported separately', function (assert) {
    assert.strictEqual(
      checkSyllable({ pinyin: 'yī', tone: 1 }, heard()).status,
      'not-heard',
    );
    assert.strictEqual(
      checkSyllable({ pinyin: 'yī', tone: 1 }, null).status,
      'unavailable',
    );
  });

  test('passes only when syllable and tone both match', function (assert) {
    const target = { pinyin: 'dà', tone: 4 as const };
    assert.true(
      evaluatePronunciation(target, by(heard('大')), fallingFrames, 200).passed,
    );
    assert.false(
      evaluatePronunciation(target, by(heard('他')), fallingFrames, 200).passed,
      'wrong syllable',
    );
    assert.false(
      evaluatePronunciation(
        { pinyin: 'dá', tone: 2 },
        by(heard('答')),
        fallingFrames,
        200,
      ).passed,
      'wrong tone',
    );
    assert.true(
      evaluatePronunciation(target, [], fallingFrames, 200).passed,
      'tone only, without recognition',
    );
  });
});

module('Unit | Utility | pronunciation | recognition errors', function () {
  const failed = (error: string): RecognitionResult => ({
    results: [],
    bestTranscript: '',
    error,
  });

  test('a recognition error is reported, not counted as a wrong syllable', function (assert) {
    const check = checkSyllable({ pinyin: 'gǔn', tone: 3 }, failed('network'));
    assert.strictEqual(check.status, 'error');
    assert.strictEqual(check.error, 'network');
  });

  test('with a recognition error, the tone alone decides', function (assert) {
    const target = { pinyin: 'dà', tone: 4 as const };
    assert.true(
      evaluatePronunciation(target, by(failed('network')), fallingFrames, 200)
        .passed,
    );
  });

  test('an error after something was recognised still compares the syllable', function (assert) {
    const partial = {
      results: [['他']],
      bestTranscript: '他',
      error: 'network',
    };
    assert.strictEqual(
      checkSyllable({ pinyin: 'dà', tone: 4 }, partial).status,
      'mismatch',
    );
  });
});

module('Unit | Utility | pronunciation | several engines', function () {
  const target = { pinyin: 'gǔn', tone: 3 as const };
  const failed: RecognitionResult = {
    results: [],
    bestTranscript: '',
    error: 'network',
  };

  test('the syllable counts if any engine heard it', function (assert) {
    const ev = evaluatePronunciation(
      target,
      [
        { engine: 'sense-voice', result: heard('棍') },
        { engine: 'web-speech', result: heard('滚') },
      ],
      [],
      null,
    );
    assert.strictEqual(ev.syllable.status, 'match');
    assert.strictEqual(ev.syllable.engine, 'sense-voice', '棍 is gùn: a match');
    assert.deepEqual(
      ev.syllables.map((c) => c.engine),
      ['sense-voice', 'web-speech'],
    );
  });

  test('a wrong syllable from one engine beats an error from the other', function (assert) {
    const ev = evaluatePronunciation(
      target,
      [
        { engine: 'sense-voice', result: heard('他') },
        { engine: 'web-speech', result: failed },
      ],
      [],
      null,
    );
    assert.strictEqual(ev.syllable.status, 'mismatch');
    assert.strictEqual(ev.syllable.engine, 'sense-voice');
  });

  test('an offline answer replaces a failed online one', function (assert) {
    const ev = evaluatePronunciation(
      target,
      [
        { engine: 'sense-voice', result: heard('滚') },
        { engine: 'web-speech', result: failed },
      ],
      [],
      null,
    );
    assert.strictEqual(ev.syllable.status, 'match');
    assert.strictEqual(ev.syllables[1]?.status, 'error', 'still recorded');
  });

  test('on a tie the preferred (first) engine decides', function (assert) {
    const check = combineSyllableChecks([
      checkSyllable(target, heard('他'), 'sense-voice'),
      checkSyllable(target, heard('大'), 'web-speech'),
    ]);
    assert.strictEqual(check.engine, 'sense-voice');
    assert.strictEqual(check.heard, '他');
  });

  test('no engine means the syllable is unavailable', function (assert) {
    const check = combineSyllableChecks([]);
    assert.strictEqual(check.status, 'unavailable');
    assert.strictEqual(check.engine, null);
  });
});
