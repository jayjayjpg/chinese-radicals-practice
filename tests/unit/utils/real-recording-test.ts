import { module, test } from 'qunit';
import { applyThresholds } from 'chinese-radicals-practice/utils/pitch-tracker';
import { chooseThresholds } from 'chinese-radicals-practice/utils/voicing';
import {
  analyzeSyllableContour,
  detectTone,
} from 'chinese-radicals-practice/utils/tone';
import {
  FRAMES,
  ORIGINAL_THRESHOLDS,
  TARGET,
} from 'chinese-radicals-practice/tests/fixtures/recording-gun3-quiet-mic';

/**
 * Regression tests on a real recording of 丨 gǔn (tone 3) through a quiet
 * earphone mic. See the fixture for details.
 */
module('Unit | Real recording | gǔn (tone 3), quiet mic', function () {
  test('the original fixed thresholds reproduce the exported result', function (assert) {
    // Also guards the fixture's transcription: these match the export.
    const frames = applyThresholds(FRAMES, ORIGINAL_THRESHOLDS);
    assert.strictEqual(FRAMES.length, 351);
    assert.strictEqual(frames.filter((f) => f.hz !== null).length, 51);

    const contour = analyzeSyllableContour(frames);
    assert.strictEqual(contour.longestRun?.start, 142);
    assert.strictEqual(contour.longestRun?.end, 196);
    assert.strictEqual(
      detectTone(frames, null)?.tone,
      1,
      'the bug: read as tone 1',
    );
  });

  test('a threshold adapted to the background noise keeps the whole syllable', function (assert) {
    const { thresholds, noiseFloor } = chooseThresholds(FRAMES);
    assert.true(noiseFloor! > 0.0008, `noise floor ${noiseFloor}`);
    assert.true(noiseFloor! < 0.0012, `noise floor ${noiseFloor}`);
    assert.true(
      thresholds.minRms < 0.004,
      `volume threshold ${thresholds.minRms}`,
    );

    const frames = applyThresholds(FRAMES, thresholds);
    const run = analyzeSyllableContour(frames).longestRun!;
    // The syllable runs from ≈ 1084 ms to ≈ 1734 ms, not just 1176–1618 ms.
    assert.true(
      run.durationMs > 600,
      `stretch of ${Math.round(run.durationMs)} ms`,
    );
    assert.true(frames[run.start]!.timeMs < 1100);
    assert.true(frames[run.end - 1]!.timeMs > 1700);
  });

  test('with the whole syllable the tone is read as 3', function (assert) {
    const frames = applyThresholds(FRAMES, chooseThresholds(FRAMES).thresholds);
    assert.strictEqual(detectTone(frames, null)?.tone, TARGET.tone);
  });
});
