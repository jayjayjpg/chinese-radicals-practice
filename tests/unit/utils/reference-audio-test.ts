import { module, test } from 'qunit';
import {
  pickMandarinVoice,
  playRadical,
  radicalAudioUrl,
} from 'chinese-radicals-practice/utils/reference-audio';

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

module('Unit | Utility | reference-audio | clips', function () {
  test('each radical has a clip URL, zero-padded', function (assert) {
    assert.strictEqual(radicalAudioUrl(1), '/audio/radicals/001.mp3');
    assert.strictEqual(radicalAudioUrl(214), '/audio/radicals/214.mp3');
  });

  test('plays the clip when it can', async function (assert) {
    const played: string[] = [];
    const source = await playRadical({ number: 27, say: '喊' }, (url) => {
      played.push(url);
      return Promise.resolve();
    });
    assert.strictEqual(source, 'clip');
    assert.deepEqual(played, ['/audio/radicals/027.mp3']);
  });

  test('falls back to speech synthesis when the clip fails', async function (assert) {
    const synth = window.speechSynthesis;
    const original = synth.speak.bind(synth);
    const spoken: string[] = [];
    synth.speak = (u: SpeechSynthesisUtterance) => {
      spoken.push(u.text);
      setTimeout(() => {
        u.onend?.call(u, new Event('end') as SpeechSynthesisEvent);
      }, 0);
    };
    try {
      const source = await playRadical({ number: 27, say: '喊' }, () =>
        Promise.reject(new Error('404')),
      );
      assert.strictEqual(source, 'synthesis');
      assert.deepEqual(spoken, ['喊'], 'speaks the stand-in');
    } finally {
      synth.speak = original;
    }
  });
});
