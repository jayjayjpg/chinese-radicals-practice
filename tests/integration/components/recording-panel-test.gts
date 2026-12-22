import { module, test } from 'qunit';
import { setupRenderingTest } from 'chinese-radicals-practice/tests/helpers';
import { render } from '@ember/test-helpers';
import RecordingPanel from 'chinese-radicals-practice/components/recording-panel';

module('Integration | Component | recording-panel', function (hooks) {
  setupRenderingTest(hooks);

  test('renders a record button and an empty list', async function (assert) {
    await render(<template><RecordingPanel /></template>);

    assert.dom('[data-test-record-button]').hasText('● Record');
    assert.dom('[data-test-recording]').doesNotExist();
  });
});
