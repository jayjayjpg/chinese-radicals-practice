import { module, test } from 'qunit';
import { pickMandarinVoice } from 'chinese-radicals-practice/utils/reference-audio';

const voice = (name: string, lang: string) =>
  ({ name, lang }) as SpeechSynthesisVoice;

module('Unit | Utility | reference-audio', function () {
  test('prefers a mainland Mandarin voice', function (assert) {
    const voices = [
      voice('Sin-ji', 'zh-HK'),
      voice('Mei-Jia', 'zh-TW'),
      voice('Tingting', 'zh_CN'),
    ];
    assert.strictEqual(pickMandarinVoice(voices)?.name, 'Tingting');
  });

  test('falls back to Taiwanese Mandarin, never Cantonese', function (assert) {
    assert.strictEqual(
      pickMandarinVoice([voice('Sin-ji', 'zh-HK'), voice('Mei-Jia', 'zh-TW')])
        ?.name,
      'Mei-Jia',
    );
    assert.strictEqual(
      pickMandarinVoice([voice('Sin-ji', 'zh-HK'), voice('Alex', 'en-US')]),
      null,
    );
  });
});
