import { module, test } from 'qunit';
import { pinyin } from 'pinyin-pro';
import { RADICALS } from 'chinese-radicals-practice/data/radicals';

const TONE_MARKS: Record<number, RegExp> = {
  1: /[āēīōūǖ]/,
  2: /[áéíóúǘ]/,
  3: /[ǎěǐǒǔǚ]/,
  4: /[àèìòùǜ]/,
};

module('Unit | Data | radicals', function () {
  test('has all 214 radicals, numbered in order, without duplicates', function (assert) {
    assert.strictEqual(RADICALS.length, 214);
    assert.deepEqual(
      RADICALS.map((r) => r.number),
      Array.from({ length: 214 }, (_, i) => i + 1),
    );
    assert.strictEqual(new Set(RADICALS.map((r) => r.character)).size, 214);
  });

  test('uses CJK Unified Ideographs, not the Kangxi Radicals block', function (assert) {
    const outside = RADICALS.filter((r) => {
      const cp = r.character.codePointAt(0)!;
      return cp < 0x4e00 || cp > 0x9fff;
    });
    assert.deepEqual(outside, []);
  });

  test('tone marks in the pinyin agree with the tone number', function (assert) {
    const wrong = RADICALS.filter((r) => !TONE_MARKS[r.tone]!.test(r.pinyin));
    assert.deepEqual(wrong, []);
  });

  test('speech stand-ins read exactly as the radical', function (assert) {
    // Known, harmless extra readings: 头 tou (only as a suffix), 追 duī (archaic), 脚 jué (literary).
    const ok = new Set(['头', '追', '脚']);
    const wrong = RADICALS.filter(
      (r) => r.say !== r.character && !ok.has(r.say),
    )
      .map((r) => ({
        radical: r.character,
        pinyin: r.pinyin,
        say: r.say,
        readings: pinyin(r.say, { multiple: true, type: 'array' }),
      }))
      .filter(
        ({ pinyin: py, readings }) =>
          readings.length !== 1 || readings[0] !== py,
      );
    assert.deepEqual(wrong, []);
  });
});
