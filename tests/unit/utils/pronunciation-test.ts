import { module, test } from 'qunit';
import {
  checkSyllable,
  evaluatePronunciation,
  stripTone,
} from 'chinese-radicals-practice/utils/pronunciation';
import type { RecognitionResult } from 'chinese-radicals-practice/utils/speech-recognition';

const heard = (...alternatives: string[]): RecognitionResult => ({
  results: [alternatives],
  bestTranscript: alternatives[0] ?? '',
});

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
      evaluatePronunciation(target, heard('大'), fallingFrames, 200).passed,
    );
    assert.false(
      evaluatePronunciation(target, heard('他'), fallingFrames, 200).passed,
      'wrong syllable',
    );
    assert.false(
      evaluatePronunciation(
        { pinyin: 'dá', tone: 2 },
        heard('答'),
        fallingFrames,
        200,
      ).passed,
      'wrong tone',
    );
    assert.true(
      evaluatePronunciation(target, null, fallingFrames, 200).passed,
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
      evaluatePronunciation(target, failed('network'), fallingFrames, 200)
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
