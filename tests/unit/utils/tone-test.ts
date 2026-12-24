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

  test('a long low part with a small late rise is a third tone', function (assert) {
    // Like the reference clips and natural speech: down to the bottom early,
    // stays there, and the rise at the end is faint or cut short.
    const lowThenFaintRise = shape([-6, -8, -8, -8, -8, -8, -8, -6], 40);
    assert.strictEqual(
      classifyTone(lowThenFaintRise, -7.5),
      3,
      'with a speaker reference',
    );
    assert.strictEqual(
      classifyTone(
        lowThenFaintRise.map((v) => v + 7.5),
        0,
      ),
      3,
      'without one (relative to its own median)',
    );
  });

  test('a rise that starts early or climbs high stays a second tone', function (assert) {
    assert.strictEqual(
      classifyTone(shape([-5, -6, -4, -1, 2], 40), -2),
      2,
      'leaves the bottom early',
    );
    assert.strictEqual(
      classifyTone(shape([-5, -5.5, -5.5, -5.5, -5, -2, 1.5], 40), -4),
      2,
      'stays low, then rises well above the usual pitch',
    );
  });

  test('a falling contour that levels off at the bottom stays a fourth tone', function (assert) {
    assert.strictEqual(classifyTone(shape([4, 0, -3, -3.5], 40), 0), 4);
  });

  test('with a speaker reference, the level decides between similar shapes', function (assert) {
    // A fall that ends at the bottom: from below the usual pitch it is a
    // third tone (natives often skip the rise), from above it a fourth.
    const lowFall = shape([-3, -5, -8, -9], 40);
    assert.strictEqual(
      classifyTone(lowFall, -6.5, true),
      3,
      'low fall, with reference',
    );
    assert.strictEqual(
      classifyTone(shape([4, 2, -1, -2], 40), 1, true),
      4,
      'high fall',
    );
    assert.strictEqual(
      classifyTone(
        lowFall.map((v) => v + 6.5),
        0,
        false,
      ),
      4,
      'without a reference, the same low fall reads as a fall',
    );

    // High with a quick upward scoop at the start is a first tone.
    const scoop = shape([1, 3.5, 4, 4, 4, 4, 4], 40);
    assert.strictEqual(
      classifyTone(scoop, 3.8, true),
      1,
      'scoop, with reference',
    );
    // A real second tone rising from low to high stays a second tone.
    assert.strictEqual(classifyTone(shape([0, 6]), 3, true), 2, 'big rise');
    assert.strictEqual(
      classifyTone(shape([-6, -5, -3, 0, 2], 40), -3.5, true),
      2,
      'low start that rises a lot',
    );
  });

  test('a rise after a clear initial fall is a third tone', function (assert) {
    // Lowest point at 30 %, so position alone would say tone 2; the fall of
    // over 2 semitones before it says tone 3.
    const dip = shape([-4, -7, -6, -4, -2, -1], 40);
    assert.strictEqual(classifyTone(dip, -4.5, true), 3);
    assert.strictEqual(
      classifyTone(
        dip.map((v) => v + 4.5),
        0,
        false,
      ),
      3,
    );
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

  test('a wide third tone keeps the top of its rise', function (assert) {
    // Mostly at -8, rising to +1: 9 semitones above the median, not an octave
    // error, so it must not be dropped.
    const st = shape([-6, -8, -8, -8, -8, -8, -4, 1, 1, 1], 50);
    const contour = extractSyllableContour(framesFromSemitones(st))!;
    const top = Math.max(...contour.map((hz) => 12 * Math.log2(hz / 200)));
    assert.true(top > -1, `highest kept frame at ${top.toFixed(1)} st`);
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
