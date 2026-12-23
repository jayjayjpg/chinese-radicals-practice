import { module, test } from 'qunit';
import { setupRenderingTest } from 'chinese-radicals-practice/tests/helpers';
import { click, render, settled } from '@ember/test-helpers';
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

module('Integration | Component | recording-panel | status', function (hooks) {
  setupRenderingTest(hooks);

  test('shows when to speak, and that the microphone stays on', async function (assert) {
    const recorder = this.owner.lookup('service:voice-recorder');
    let released = false;
    recorder.releaseMicrophone = () => {
      released = true;
      recorder.micOpen = false;
    };
    const radical = RADICALS[0]!;
    await render(<template><RecordingPanel @radical={{radical}} /></template>);
    assert.dom('[data-test-recording-status]').doesNotExist();
    assert.dom('[data-test-mic-open]').doesNotExist();

    recorder.isStarting = true;
    await settled();
    assert
      .dom('[data-test-recording-status="starting"]')
      .includesText('wait for “Speak now”');
    assert.dom('[data-test-record-button]').isDisabled();

    recorder.isStarting = false;
    recorder.isRecording = true;
    await settled();
    assert
      .dom('[data-test-recording-status="recording"]')
      .hasText('● Speak now');

    recorder.isRecording = false;
    recorder.micOpen = true;
    await settled();
    assert.dom('[data-test-mic-open]').includesText('stays on for 30 s');

    await click('[data-test-release-mic]');
    assert.true(released);
    assert.dom('[data-test-mic-open]').doesNotExist();
  });
});
