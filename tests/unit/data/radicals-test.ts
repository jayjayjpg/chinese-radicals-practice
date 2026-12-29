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
    assert.strictEqual(new Set(RADICALS.map((r) => r.kangxi)).size, 214);
  });

  test('uses CJK Unified Ideographs, not the Kangxi Radicals block', function (assert) {
    const outside = RADICALS.flatMap((r) => [r.character, r.kangxi]).filter(
      (c) => {
        const cp = c.codePointAt(0)!;
        return [...c].length !== 1 || cp < 0x4e00 || cp > 0x9fff;
      },
    );
    assert.deepEqual(outside, []);
  });

  test('shows the mainland form of traditional radicals', function (assert) {
    const forms = (n: number) => {
      const r = RADICALS[n - 1]!;
      return `${r.kangxi}→${r.character}`;
    };
    assert.deepEqual([47, 63, 140, 147, 159, 191, 195, 212].map(forms), [
      '巛→川',
      '戶→户',
      '艸→草',
      '見→见',
      '車→车',
      '鬥→斗',
      '魚→鱼',
      '龍→龙',
    ]);
    // Only 鬥 shares its mainland form with another radical (斗, 68).
    const shared = RADICALS.filter(
      (r) => RADICALS.filter((o) => o.character === r.character).length > 1,
    ).map((r) => r.number);
    assert.deepEqual(shared, [68, 191]);
  });

  test('variants and alternatives are distinct from the main ones', function (assert) {
    const key = (x: { pinyin: string; meaning: string }) =>
      `${x.pinyin} ${x.meaning}`;
    const wrong = RADICALS.filter(
      (r) =>
        r.variants.some((v) => v.form === r.character || !v.form) ||
        r.alternatives.some((x) => !x.meaning || key(x) === key(r)) ||
        new Set(r.alternatives.map(key)).size !== r.alternatives.length,
    );
    assert.deepEqual(wrong, []);
  });

  test('practises the radical, listing the everyday word as an alternative', function (assert) {
    const summary = (n: number) => {
      const r = RADICALS[n - 1]!;
      return [r, ...r.alternatives]
        .map((x) => `${x.pinyin} ${x.meaning}`)
        .join(' | ');
    };
    // A different reading of the character.
    assert.strictEqual(
      summary(27),
      'hǎn cliff | chǎng factory; plant; works | ān hut (in names, = 庵)',
    );
    assert.strictEqual(
      summary(53),
      'yǎn shelter on a cliff | guǎng wide; broad; vast | ān hut (in names, = 庵)',
    );
    assert.strictEqual(
      summary(16),
      'jī small table | jǐ how many; a few; several | jī almost (几乎)',
    );
    assert.strictEqual(
      summary(205),
      'měng frog | mǐn to strive (in 黾勉 mǐnmiǎn)',
    );
    // The same reading with another meaning.
    assert.strictEqual(summary(10), 'ér legs | ér child; son; -r suffix');
    assert.strictEqual(summary(181), 'yè head; leaf | yè page');
    // The radical's meaning is the everyday one: nothing to add.
    assert.strictEqual(summary(85), 'shuǐ water');
  });

  test('every reading is one pinyin-pro also knows for the character', function (assert) {
    // pinyin-pro lacks some radical names (厂 hǎn, 广 yǎn, 爿 qiáng) and the
    // neutral-tone suffix 子 zi; Wiktionary has them all.
    const ok = new Set(['厂 hǎn', '广 yǎn', '爿 qiáng', '子 zi']);
    const unknown = RADICALS.flatMap((r) => {
      const known = pinyin(r.character, { multiple: true, type: 'array' });
      return [r.pinyin, ...r.alternatives.map((x) => x.pinyin)]
        .filter((p) => !known.includes(p))
        .map((p) => `${r.character} ${p}`);
    }).filter((x) => !ok.has(x));
    assert.deepEqual(unknown, []);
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
