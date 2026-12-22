import { module, test } from 'qunit';
import {
  hanOnly,
  toPinyin,
  toTonelessPinyin,
  toToneNumbers,
} from 'chinese-radicals-practice/utils/pinyin';

module('Unit | Utility | pinyin', function () {
  test('hanOnly strips punctuation and Latin text', function (assert) {
    assert.strictEqual(hanOnly('你好！hello 。'), '你好');
  });

  test('converts characters to pinyin', function (assert) {
    assert.deepEqual(toPinyin('你好'), ['nǐ', 'hǎo']);
    assert.deepEqual(toTonelessPinyin('中国'), ['zhong', 'guo']);
    assert.deepEqual(toToneNumbers('中国'), [1, 2]);
  });

  test('homophones share toneless pinyin', function (assert) {
    assert.deepEqual(toTonelessPinyin('是'), toTonelessPinyin('事'));
  });

  test('empty or non-Chinese input gives no syllables', function (assert) {
    assert.deepEqual(toPinyin(''), []);
    assert.deepEqual(toTonelessPinyin('hello'), []);
  });
});
