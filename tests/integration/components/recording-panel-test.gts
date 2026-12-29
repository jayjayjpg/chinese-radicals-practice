import { module, test } from 'qunit';
import { setupRenderingTest } from 'chinese-radicals-practice/tests/helpers';
import { click, render, settled } from '@ember/test-helpers';
import RecordingPanel from 'chinese-radicals-practice/components/recording-panel';
import {
  RADICALS,
  type Radical,
} from 'chinese-radicals-practice/data/radicals';
import PracticePage from 'chinese-radicals-practice/components/practice-page';
import type { Recording } from 'chinese-radicals-practice/services/voice-recorder';
import { evaluatePronunciation } from 'chinese-radicals-practice/utils/pronunciation';
import {
  frames,
  setup,
  silence,
} from 'chinese-radicals-practice/tests/helpers/pitch-frames';

/** A finished run of `target` (a level tone, nothing recognised). */
function run(id: number, target: Radical): Recording {
  const pitch = [
    ...silence(5),
    ...frames(20, {}, { fromMs: 80 }),
    ...silence(5, { fromMs: 400 }),
  ];
  return {
    id,
    createdAt: new Date(),
    durationMs: 1000,
    blob: new Blob(),
    audioUrl: '',
    pitch,
    recognitions: [],
    target,
    evaluation: evaluatePronunciation(target, [], pitch, null),
    diagnostics: setup(),
  };
}

module('Integration | Component | recording-panel', function (hooks) {
  setupRenderingTest(hooks);

  test('without a radical it asks the user to pick one', async function (assert) {
    await render(<template><RecordingPanel @radical={{null}} /></template>);

    assert.dom('[data-test-no-selection]').exists();
    assert.dom('[data-test-record-button]').hasText('● Record');
    assert.dom('[data-test-recording]').doesNotExist();
  });

  test('with a radical it offers the reference audio and a targeted recording', async function (assert) {
    const radical = RADICALS[26]!; // 厂 hǎn "cliff", everyday chǎng
    await render(<template><RecordingPanel @radical={{radical}} /></template>);

    assert.dom('[data-test-selected-radical]').includesText('厂');
    assert.dom('[data-test-selected-radical]').includesText('hǎn');
    assert.dom('[data-test-selected-radical]').includesText('cliff');
    assert
      .dom('[data-test-selected-radical] [data-test-radical-alternatives]')
      .includesText('chǎng factory');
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

module('Integration | Component | recording-panel | runs', function (hooks) {
  setupRenderingTest(hooks);

  test('the latest run is shown large, earlier runs of the radical on the side', async function (assert) {
    const [yi, gun] = [RADICALS[0]!, RADICALS[1]!];
    const recorder = this.owner.lookup('service:voice-recorder');
    // Newest first, as the service keeps them.
    recorder.recordings = [run(4, yi), run(3, gun), run(2, yi), run(1, yi)];
    await render(<template><RecordingPanel @radical={{yi}} /></template>);

    assert
      .dom('[data-test-latest-result] [data-test-recording]')
      .exists({ count: 1 })
      .hasClass('latest');
    assert
      .dom('[data-test-history] [data-test-recording]')
      .exists({ count: 2 });
    assert.dom('[data-test-history] .latest').doesNotExist();
    assert
      .dom('[data-test-history-toggle]')
      .includesText('Previous runs of 一 (2)');
    assert.dom('[data-test-recording]').exists({ count: 3 }, 'not the 丨 run');
  });

  test('the earlier runs can be collapsed and expanded', async function (assert) {
    const yi = RADICALS[0]!;
    const recorder = this.owner.lookup('service:voice-recorder');
    recorder.recordings = [run(2, yi), run(1, yi)];
    await render(<template><RecordingPanel @radical={{yi}} /></template>);

    assert
      .dom('[data-test-history-toggle]')
      .hasAttribute('aria-expanded', 'true');
    await click('[data-test-history-toggle]');
    assert
      .dom('[data-test-history-toggle]')
      .hasAttribute('aria-expanded', 'false');
    assert.dom('[data-test-history] [data-test-recording]').doesNotExist();
    assert.dom('[data-test-latest-result] [data-test-recording]').exists();
    await click('[data-test-history-toggle]');
    assert
      .dom('[data-test-history] [data-test-recording]')
      .exists({ count: 1 });
  });

  test('selecting another tile shows only that radical’s runs', async function (assert) {
    const [yi, gun] = [RADICALS[0]!, RADICALS[1]!];
    const recorder = this.owner.lookup('service:voice-recorder');
    recorder.recordings = [run(2, yi), run(1, yi)];
    await render(<template><PracticePage /></template>);

    await click('[data-test-radical-tile="1"]');
    assert.dom('[data-test-recording]').exists({ count: 2 });

    await click('[data-test-radical-tile="2"]');
    assert.dom('[data-test-recording]').doesNotExist();
    assert.dom('[data-test-latest-result]').doesNotExist();
    assert.dom('[data-test-no-history]').exists();

    // A new run of 丨 becomes the latest result; 一's runs stay out of view.
    recorder.recordings = [run(3, gun), ...recorder.recordings];
    await settled();
    assert.dom('[data-test-latest-result]').includesText('丨');
    assert.dom('[data-test-recording]').exists({ count: 1 });
  });
});
