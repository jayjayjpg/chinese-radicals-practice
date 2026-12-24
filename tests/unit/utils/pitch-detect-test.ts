import { module, test } from 'qunit';
import { VoicePitchDetector } from 'chinese-radicals-practice/utils/pitch-detect';

const RATE = 48000;
const SIZE = 2048;

/** A voice-like tone (8 harmonics) whose pitch glides from `fromHz` to `toHz`. */
function tone(fromHz: number, toHz = fromHz, noise = 0): Float32Array {
  const x = new Float32Array(SIZE);
  let phase = 0;
  let seed = 1;
  const random = () =>
    ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < SIZE; i++) {
    phase += (2 * Math.PI * (fromHz + ((toHz - fromHz) * i) / SIZE)) / RATE;
    let s = 0;
    for (let h = 1; h <= 8; h++) s += Math.sin(h * phase) / h;
    x[i] = 0.3 * s + noise * random();
  }
  return x;
}

module('Unit | Utility | pitch-detect', function () {
  test('finds the pitch of steady voices across the range', function (assert) {
    const detector = new VoicePitchDetector(SIZE);
    for (const hz of [80, 120, 200, 300, 450]) {
      const [found, clarity] = detector.findPitch(tone(hz), RATE);
      assert.true(
        Math.abs(found - hz) / hz < 0.01,
        `${hz} Hz: ${found.toFixed(1)}`,
      );
      assert.true(clarity > 0.9, `${hz} Hz clarity ${clarity.toFixed(2)}`);
    }
  });

  test('follows a fast glide instead of reporting a window-long period', function (assert) {
    // A fourth tone can fall this fast. pitchy's own findPitch reports about
    // 27 Hz with clarity 0.93 here, because it also searches lags near the
    // window length.
    const detector = new VoicePitchDetector(SIZE);
    for (const [from, to, noise] of [
      [300, 240, 0],
      [300, 220, 0.1],
      [250, 200, 0.05],
    ] as const) {
      const [found, clarity] = detector.findPitch(tone(from, to, noise), RATE);
      const between = found >= to && found <= from;
      assert.true(between, `${from}->${to} Hz: ${found.toFixed(1)} Hz`);
      assert.true(clarity >= 0.5, `clarity ${clarity.toFixed(2)}`);
    }
  });

  test('only reports pitches inside the given range', function (assert) {
    const detector = new VoicePitchDetector(SIZE);
    const [found] = detector.findPitch(tone(200), RATE, 60, 150);
    const inRange = found === 0 || (found >= 60 && found <= 150);
    assert.true(inRange, `${found} Hz`);
  });

  test('silence has no pitch', function (assert) {
    const detector = new VoicePitchDetector(SIZE);
    assert.deepEqual(detector.findPitch(new Float32Array(SIZE), RATE), [0, 0]);
  });
});
