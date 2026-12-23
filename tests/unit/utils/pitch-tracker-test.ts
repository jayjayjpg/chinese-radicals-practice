import { module, test } from 'qunit';
import { summarizePitch } from 'chinese-radicals-practice/utils/pitch-tracker';

const frame = (hz: number | null) => ({
  timeMs: 0,
  hz,
  rawHz: hz ?? 0,
  clarity: 1,
  rms: 0.1,
});

module('Unit | Utility | pitch-tracker', function () {
  test('summarizePitch ignores unvoiced frames', function (assert) {
    const s = summarizePitch([
      frame(null),
      frame(200),
      frame(100),
      frame(300),
      frame(null),
    ]);
    assert.deepEqual(s, {
      totalFrames: 5,
      voicedFrames: 3,
      medianHz: 200,
      minHz: 100,
      maxHz: 300,
    });
  });

  test('summarizePitch with an even count averages the middle two', function (assert) {
    assert.strictEqual(summarizePitch([frame(100), frame(200)]).medianHz, 150);
  });

  test('summarizePitch with no voiced frames', function (assert) {
    const s = summarizePitch([frame(null)]);
    assert.strictEqual(s.voicedFrames, 0);
    assert.strictEqual(s.medianHz, null);
  });
});
