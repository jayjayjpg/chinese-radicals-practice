import { module, test } from 'qunit';
import { setupRenderingTest } from 'chinese-radicals-practice/tests/helpers';
import { render } from '@ember/test-helpers';
import PitchDiagnostics from 'chinese-radicals-practice/components/pitch-diagnostics';
import RecordingPanel from 'chinese-radicals-practice/components/recording-panel';
import type { Recording } from 'chinese-radicals-practice/services/voice-recorder';
import type { PitchFrame } from 'chinese-radicals-practice/utils/pitch-tracker';
import { RADICALS } from 'chinese-radicals-practice/data/radicals';
import { evaluatePronunciation } from 'chinese-radicals-practice/utils/pronunciation';
import {
  frames,
  setup,
  silence,
} from 'chinese-radicals-practice/tests/helpers/pitch-frames';

function fakeRecording(pitch: PitchFrame[], diagnostics = setup()): Recording {
  const target = RADICALS[0]!; // 一 yī
  return {
    id: 1,
    createdAt: new Date(),
    durationMs: 1000,
    blob: new Blob(),
    audioUrl: '',
    pitch,
    recognition: null,
    target,
    evaluation: evaluatePronunciation(target, null, pitch, null),
    diagnostics,
  };
}

module('Integration | Component | pitch-diagnostics', function (hooks) {
  setupRenderingTest(hooks);

  test('a healthy recording shows no problems and the chart', async function (assert) {
    const rec = fakeRecording([
      ...silence(10),
      ...frames(20, {}, { fromMs: 160 }),
      ...silence(10, { fromMs: 480 }),
    ]);
    await render(<template><PitchDiagnostics @recording={{rec}} /></template>);

    assert.dom('[data-test-diagnostics-ok]').exists();
    assert.dom('[data-test-diagnostics-checks]').includesText('40');
    assert.dom('.diagnostics-chart circle.voiced').exists({ count: 20 });
    assert.dom('.diagnostics-chart rect.run').exists();
    assert.dom('[data-test-diagnostics-contour]').includesText('usable');
  });

  test('a silent recording lists problems', async function (assert) {
    const rec = fakeRecording(
      frames(40, { rawHz: 0, clarity: 0, rms: 0 }),
      setup({ contextStateAtTrackingStart: 'suspended' }),
    );
    await render(<template><PitchDiagnostics @recording={{rec}} /></template>);

    // Paused context + silence; "no check passed" is left out as redundant.
    assert.dom('[data-test-diagnostics-problems] li').exists({ count: 2 });
    assert.dom('[data-test-diagnostics-problems]').includesText('suspended');
    assert
      .dom('[data-test-diagnostics-contour]')
      .includesText('no-voiced-frames');
  });

  test('the panel opens diagnostics automatically when no syllable was found', async function (assert) {
    const recorder = this.owner.lookup('service:voice-recorder');
    recorder.recordings = [
      fakeRecording(frames(40, { clarity: 0.5 })),
      {
        ...fakeRecording([
          ...silence(5),
          ...frames(20, {}, { fromMs: 80 }),
          ...silence(5, { fromMs: 400 }),
        ]),
        id: 2,
      },
    ];
    const radical = RADICALS[0]!;
    await render(<template><RecordingPanel @radical={{radical}} /></template>);

    const details = [
      ...document.querySelectorAll<HTMLDetailsElement>(
        '[data-test-diagnostics-toggle]',
      ),
    ];
    assert.strictEqual(details.length, 2);
    assert.true(details[0]!.open, 'failed recording: open');
    assert.false(details[1]!.open, 'usable recording: closed');
  });
});
