import { module, test } from 'qunit';
import { RADICALS } from 'chinese-radicals-practice/data/radicals';
import { radicalAudioUrl } from 'chinese-radicals-practice/utils/reference-audio';

module('Unit | Reference audio files', function () {
  test('every radical has a generated clip', async function (assert) {
    const missing: string[] = [];
    await Promise.all(
      RADICALS.map(async (r) => {
        const response = await fetch(radicalAudioUrl(r.number), {
          method: 'HEAD',
        });
        const type = response.headers.get('content-type') ?? '';
        // A missing file would get the app's index.html instead.
        if (!response.ok || !type.startsWith('audio/')) {
          missing.push(`${r.number} ${r.character}`);
        }
      }),
    );
    assert.deepEqual(missing, [], 'run `npm run generate:radical-audio`');
  });
});
