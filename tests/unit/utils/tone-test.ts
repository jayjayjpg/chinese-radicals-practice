import { module, test } from 'qunit';
import {
  analyzeSyllableContour,
  classifyTone,
  detectTone,
  extractSyllableContour,
} from 'chinese-radicals-practice/utils/tone';
import type { PitchFrame } from 'chinese-radicals-practice/utils/pitch-tracker';

/** Builds a voiced contour, in semitones, by interpolating between shape points. */
function shape(points: number[], n = 30): number[] {
  return Array.from({ length: n }, (_, i) => {
    const x = (i / (n - 1)) * (points.length - 1);
    const j = Math.min(Math.floor(x), points.length - 2);
    return points[j]! + (points[j + 1]! - points[j]!) * (x - j);
  });
}

const framesFromSemitones = (st: number[], refHz = 200): PitchFrame[] => [
  { timeMs: 0, hz: null, rawHz: 0, clarity: 0, rms: 0 },
  ...st.map((s, i) => {
    const hz = refHz * 2 ** (s / 12);
    return { timeMs: (i + 1) * 16, hz, rawHz: hz, clarity: 0.95, rms: 0.1 };
  }),
  { timeMs: 999, hz: null, rawHz: 0, clarity: 0, rms: 0 },
];

module('Unit | Utility | tone', function () {
  test('classifies idealised tone shapes', function (assert) {
    assert.strictEqual(classifyTone(shape([6, 6]), 6), 1, 'high flat');
    assert.strictEqual(classifyTone(shape([0, 6]), 3), 2, 'rising');
    assert.strictEqual(classifyTone(shape([-3, -6, 0]), -4), 3, 'dipping');
    assert.strictEqual(classifyTone(shape([6, -6]), 0), 4, 'falling');
    assert.strictEqual(classifyTone(shape([-5, -5.5]), -5), 3, 'low flat');
  });

  test('detectTone uses the speaker reference to tell low from high flat', function (assert) {
    const lowFlat = framesFromSemitones(shape([-5, -5.5]), 200);
    assert.strictEqual(
      detectTone(lowFlat, 200)?.tone,
      3,
      'low relative to the speaker',
    );
    assert.strictEqual(
      detectTone(lowFlat, null)?.tone,
      1,
      'without a reference, flat reads as tone 1',
    );
  });

  test('too little voiced sound gives no contour', function (assert) {
    assert.strictEqual(
      extractSyllableContour(framesFromSemitones([0, 0, 0])),
      null,
    );
    assert.strictEqual(detectTone([], 200), null);
  });

  test('octave jumps are dropped', function (assert) {
    const st = shape([0, 0]);
    st[10] = 12;
    const contour = extractSyllableContour(framesFromSemitones(st))!;
    assert.true(contour.every((hz) => hz < 300));
  });
});

module('Unit | Utility | tone | analyzeSyllableContour', function () {
  const voiced = (n: number, from = 0) =>
    Array.from({ length: n }, (_, i) => ({
      timeMs: (from + i) * 16,
      hz: 200,
      rawHz: 200,
      clarity: 0.95,
      rms: 0.1,
    }));
  const gap = (n: number, from = 0) =>
    Array.from({ length: n }, (_, i) => ({
      timeMs: (from + i) * 16,
      hz: null,
      rawHz: 0,
      clarity: 0,
      rms: 0,
    }));

  test('reports no voiced frames', function (assert) {
    const a = analyzeSyllableContour(gap(10));
    assert.strictEqual(a.failure, 'no-voiced-frames');
    assert.strictEqual(a.longestRun, null);
  });

  test('short gaps stay inside one run, long gaps split it', function (assert) {
    const bridged = analyzeSyllableContour([
      ...voiced(5),
      ...gap(3, 5),
      ...voiced(5, 8),
    ]);
    assert.strictEqual(bridged.runCount, 1);
    assert.strictEqual(bridged.longestRun?.voicedFrames, 10);

    const split = analyzeSyllableContour([
      ...voiced(5),
      ...gap(4, 5),
      ...voiced(6, 9),
    ]);
    assert.strictEqual(split.runCount, 2);
    assert.deepEqual(split.longestRun, {
      start: 9,
      end: 15,
      voicedFrames: 6,
      durationMs: 80,
    });
    assert.strictEqual(split.failure, 'run-too-short');
  });

  test('a long enough run gives a contour', function (assert) {
    const a = analyzeSyllableContour([...gap(2), ...voiced(20, 2)]);
    assert.strictEqual(a.failure, null);
    assert.strictEqual(a.afterTrim, 16);
    assert.strictEqual(a.contour?.length, 16);
  });
});
