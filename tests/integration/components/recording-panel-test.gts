import { module, test } from 'qunit';
import { setupRenderingTest } from 'chinese-radicals-practice/tests/helpers';
import { render } from '@ember/test-helpers';
import RecordingPanel from 'chinese-radicals-practice/components/recording-panel';
import { RADICALS } from 'chinese-radicals-practice/data/radicals';

module('Integration | Component | recording-panel', function (hooks) {
  setupRenderingTest(hooks);

  test('without a radical it asks the user to pick one', async function (assert) {
    await render(<template><RecordingPanel @radical={{null}} /></template>);

    assert.dom('[data-test-no-selection]').exists();
    assert.dom('[data-test-record-button]').hasText('● Record');
    assert.dom('[data-test-recording]').doesNotExist();
  });

  test('with a radical it offers the reference audio and a targeted recording', async function (assert) {
    const radical = RADICALS[26]!; // 厂 hǎn
    await render(<template><RecordingPanel @radical={{radical}} /></template>);

    assert.dom('[data-test-selected-radical]').includesText('厂');
    assert.dom('[data-test-selected-radical]').includesText('hǎn');
    assert.dom('[data-test-play-reference]').exists();
    assert.dom('[data-test-record-button]').hasText('● Record “hǎn”');
  });
});
