import { module, test } from 'qunit';
import {
  chooseThresholds,
  estimateNoiseFloor,
  MIN_RMS_FLOOR,
} from 'chinese-radicals-practice/utils/voicing';
import { DEFAULT_THRESHOLDS } from 'chinese-radicals-practice/utils/pitch-tracker';

const withRms = (...levels: number[]) =>
  levels.map((rms, i) => ({ timeMs: i * 16, rawHz: 0, clarity: 0, rms }));

module('Unit | Utility | voicing', function () {
  test('the noise floor is the 20th percentile, ignoring digital silence', function (assert) {
    const frames = withRms(
      0,
      0,
      0,
      ...Array.from({ length: 10 }, (_, i) => (i + 1) / 1000),
    );
    // Non-zero levels 0.001…0.010; 20th percentile → index 2 → 0.003.
    assert.strictEqual(estimateNoiseFloor(frames), 0.003);
  });

  test('too few frames give no noise estimate and the default threshold', function (assert) {
    const frames = withRms(0.001, 0.002, 0.003);
    assert.strictEqual(estimateNoiseFloor(frames), null);
    assert.deepEqual(chooseThresholds(frames), {
      thresholds: { ...DEFAULT_THRESHOLDS },
      noiseFloor: null,
    });
  });

  test('the volume threshold is 3 × noise, within its limits', function (assert) {
    const quiet = withRms(...Array.from({ length: 20 }, () => 0.001));
    assert.strictEqual(chooseThresholds(quiet).thresholds.minRms, 0.003);

    const silent = withRms(...Array.from({ length: 20 }, () => 0.0001));
    assert.strictEqual(
      chooseThresholds(silent).thresholds.minRms,
      MIN_RMS_FLOOR,
      'floor',
    );

    const noisy = withRms(...Array.from({ length: 20 }, () => 0.02));
    assert.strictEqual(
      chooseThresholds(noisy).thresholds.minRms,
      DEFAULT_THRESHOLDS.minRms,
      'never above the default',
    );
  });
});
