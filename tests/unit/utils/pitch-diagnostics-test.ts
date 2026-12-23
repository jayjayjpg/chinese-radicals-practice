import { module, test } from 'qunit';
import { diagnosePitch } from 'chinese-radicals-practice/utils/pitch-diagnostics';
import {
  frames,
  setup,
  silence,
} from 'chinese-radicals-practice/tests/helpers/pitch-frames';

const problems = (r: ReturnType<typeof diagnosePitch>) =>
  r.issues.filter((i) => i.severity === 'problem').map((i) => i.message);

module('Unit | Utility | pitch-diagnostics', function () {
  test('a clean syllable between silences reports no problems', function (assert) {
    const r = diagnosePitch(
      [
        ...silence(10),
        ...frames(20, {}, { fromMs: 160 }),
        ...silence(10, { fromMs: 480 }),
      ],
      setup(),
    );
    assert.deepEqual(problems(r), []);
    assert.strictEqual(r.voiced, 20);
    assert.strictEqual(r.contour.failure, null);
    assert.strictEqual(Math.round(r.framesPerSecond), 63);
  });

  test('a paused audio context and pure silence are both called out', function (assert) {
    const r = diagnosePitch(
      frames(40, { rawHz: 0, clarity: 0, rms: 0 }),
      setup({
        contextStateAtCreate: 'suspended',
        contextStateAtTrackingStart: 'suspended',
      }),
    );
    const p = problems(r);
    assert.true(
      p.some((m) => m.includes('"suspended"')),
      'context state',
    );
    assert.true(
      p.some((m) => m.includes('received silence the whole time')),
      'silence',
    );
  });

  test('a voice just above the volume threshold is flagged', function (assert) {
    const r = diagnosePitch(
      [
        ...silence(10),
        ...frames(5, { rms: 0.012 }, { fromMs: 160 }),
        ...frames(20, { rms: 0.008 }, { fromMs: 240 }),
      ],
      setup(),
    );
    assert.true(
      problems(r).some((m) => m.includes('barely above the volume threshold')),
    );
    assert.strictEqual(r.tooQuiet, 30);
  });

  test('loud but unclear checks are flagged with the best clarity seen', function (assert) {
    const r = diagnosePitch(frames(30, { clarity: 0.6 }), setup());
    const p = problems(r);
    assert.true(
      p.some(
        (m) => m.includes('30 of 30 loud-enough checks') && m.includes('0.60'),
      ),
    );
    assert.true(
      p.some((m) => m.includes('No check passed all three thresholds')),
    );
  });

  test('a syllable split by clarity dips is explained', function (assert) {
    // 5 voiced, 5 unclear, 5 voiced: two runs, neither long enough.
    const split = [
      ...frames(5),
      ...frames(5, { clarity: 0.5 }, { fromMs: 80 }),
      ...frames(5, {}, { fromMs: 160 }),
    ];
    const r = diagnosePitch(split, setup());
    assert.strictEqual(r.contour.failure, 'run-too-short');
    assert.strictEqual(r.contour.runCount, 2);
    assert.true(problems(r).some((m) => m.includes('split into 2 stretches')));
  });

  test('throttled checks are flagged', function (assert) {
    const r = diagnosePitch(frames(30, {}, { stepMs: 33 }), setup());
    assert.true(problems(r).some((m) => m.includes('pitch checks per second')));
  });

  test('speech already loud at the first check suggests a cut-off start', function (assert) {
    const r = diagnosePitch(
      [...frames(20), ...silence(10, { fromMs: 320 })],
      setup(),
    );
    const notes = r.issues
      .filter((i) => i.severity === 'info')
      .map((i) => i.message);
    assert.true(
      notes.some((m) =>
        m.includes('start of the syllable may have been cut off'),
      ),
    );
    assert.false(notes.some((m) => m.includes('end of the syllable')));
  });
});

module('Unit | Utility | pitch-diagnostics | start-up', function () {
  const clean = () => [
    ...silence(10),
    ...frames(20, {}, { fromMs: 160 }),
    ...silence(10, { fromMs: 480 }),
  ];

  test('a slow first start-up is flagged', function (assert) {
    const r = diagnosePitch(clean(), setup({ startupMs: 1876 }));
    assert.true(
      problems(r).some(
        (m) => m.includes('took 1876 ms to start') && m.includes('Speak now'),
      ),
    );
  });

  test('a quick start with a reused microphone is fine', function (assert) {
    const r = diagnosePitch(clean(), setup({ startupMs: 15, micReused: true }));
    assert.deepEqual(problems(r), []);
  });
});
