import { module, test } from 'qunit';
import { setupTest } from 'chinese-radicals-practice/tests/helpers';
import { RADICALS } from 'chinese-radicals-practice/data/radicals';

/**
 * Replaces the browser audio APIs the recorder uses with fakes that log the
 * order of calls, so the start-up sequence can be checked without a mic.
 */
function installFakes({ resumeNeverSettles = false } = {}) {
  const log: string[] = [];
  const w = window as unknown as Record<string, unknown>;
  const md = navigator.mediaDevices as unknown as Record<string, unknown>;
  const saved = {
    AudioContext: w.AudioContext,
    MediaRecorder: w.MediaRecorder,
    SpeechRecognition: w.SpeechRecognition,
    webkitSpeechRecognition: w.webkitSpeechRecognition,
    getUserMedia: Object.getOwnPropertyDescriptor(md, 'getUserMedia'),
  };

  class FakeAudioContext {
    state: AudioContextState = 'suspended';
    sampleRate = 48000;
    constructor() {
      log.push('context-created');
    }
    resume() {
      log.push('resume');
      if (resumeNeverSettles) return new Promise<void>(() => {});
      this.state = 'running';
      return Promise.resolve();
    }
    close() {
      this.state = 'closed';
      return Promise.resolve();
    }
    createMediaStreamSource() {
      return { connect() {} };
    }
    createAnalyser() {
      return { fftSize: 2048, getFloatTimeDomainData() {}, disconnect() {} };
    }
  }

  class FakeMediaRecorder extends EventTarget {
    mimeType = 'audio/webm';
    state = 'inactive';
    start() {
      this.state = 'recording';
    }
    stop() {
      this.state = 'inactive';
      this.dispatchEvent(new Event('stop'));
    }
  }

  const track = {
    label: 'Fake mic',
    readyState: 'live',
    addEventListener() {},
    stop() {
      this.readyState = 'ended';
      log.push('mic-closed');
    },
    getSettings: () => ({
      autoGainControl: true,
      echoCancellation: false,
      noiseSuppression: false,
    }),
  };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };

  w.AudioContext = FakeAudioContext;
  w.MediaRecorder = FakeMediaRecorder;
  w.SpeechRecognition = undefined;
  w.webkitSpeechRecognition = undefined;
  Object.defineProperty(md, 'getUserMedia', {
    configurable: true,
    value: () => {
      log.push('getUserMedia');
      return new Promise((resolve) => setTimeout(() => resolve(stream), 10));
    },
  });

  return {
    log,
    restore() {
      w.AudioContext = saved.AudioContext;
      w.MediaRecorder = saved.MediaRecorder;
      w.SpeechRecognition = saved.SpeechRecognition;
      w.webkitSpeechRecognition = saved.webkitSpeechRecognition;
      if (saved.getUserMedia)
        Object.defineProperty(md, 'getUserMedia', saved.getUserMedia);
      else delete md.getUserMedia;
    },
  };
}

module('Unit | Service | voice-recorder', function (hooks) {
  setupTest(hooks);

  test('resumes the audio context before waiting for the microphone', async function (assert) {
    const fakes = installFakes();
    try {
      const recorder = this.owner.lookup('service:voice-recorder');
      await recorder.start();
      assert.strictEqual(recorder.error, null);
      assert.deepEqual(fakes.log, [
        'context-created',
        'resume',
        'getUserMedia',
      ]);

      const recording = await recorder.stop();
      assert.strictEqual(
        recording?.diagnostics.contextStateAtCreate,
        'suspended',
      );
      assert.strictEqual(
        recording?.diagnostics.contextStateAtTrackingStart,
        'running',
      );
      assert.strictEqual(recording?.diagnostics.micLabel, 'Fake mic');
      assert.true(recording?.diagnostics.micSettings.autoGainControl);
    } finally {
      fakes.restore();
    }
  });

  test('asks for automatic gain but no echo cancellation or noise suppression', async function (assert) {
    const fakes = installFakes();
    const md = navigator.mediaDevices as unknown as {
      getUserMedia: (c: MediaStreamConstraints) => Promise<unknown>;
    };
    const original = md.getUserMedia;
    let asked: MediaStreamConstraints | undefined;
    Object.defineProperty(md, 'getUserMedia', {
      configurable: true,
      value: (c: MediaStreamConstraints) => ((asked = c), original(c)),
    });
    try {
      const recorder = this.owner.lookup('service:voice-recorder');
      await recorder.start();
      await recorder.stop();
      assert.deepEqual(asked?.audio, {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: true,
      });
    } finally {
      fakes.restore();
    }
  });

  test('a resume that never settles does not block recording, and is recorded', async function (assert) {
    const fakes = installFakes({ resumeNeverSettles: true });
    try {
      const recorder = this.owner.lookup('service:voice-recorder');
      await recorder.start();
      assert.true(recorder.isRecording);
      const recording = await recorder.stop();
      assert.strictEqual(
        recording?.diagnostics.contextStateAtTrackingStart,
        'suspended',
      );
      assert.true(
        (recording?.diagnostics.startupMs ?? 0) >= 900,
        'waited about a second',
      );
    } finally {
      fakes.restore();
    }
  });
});

module('Unit | Service | voice-recorder | microphone reuse', function (hooks) {
  setupTest(hooks);

  test('the microphone stays open and is reused by the next recording', async function (assert) {
    const fakes = installFakes();
    try {
      const recorder = this.owner.lookup('service:voice-recorder');
      await recorder.start();
      const first = await recorder.stop();
      assert.true(recorder.micOpen, 'still open after the first recording');
      assert.false(first?.diagnostics.micReused);

      await recorder.start();
      const second = await recorder.stop();
      assert.true(second?.diagnostics.micReused);
      assert.true(
        (second?.diagnostics.startupMs ?? Infinity) < 50,
        'no start-up wait',
      );
      assert.strictEqual(
        fakes.log.filter((e) => e === 'getUserMedia').length,
        1,
        'the microphone was opened once',
      );
      recorder.releaseMicrophone();
    } finally {
      fakes.restore();
    }
  });

  test('the microphone is released after the idle time', async function (assert) {
    const fakes = installFakes();
    try {
      const recorder = this.owner.lookup('service:voice-recorder');
      recorder.micIdleReleaseMs = 20;
      await recorder.start();
      await recorder.stop();
      assert.true(recorder.micOpen);

      await new Promise((resolve) => setTimeout(resolve, 60));
      assert.false(recorder.micOpen);
      assert.true(fakes.log.includes('mic-closed'));
    } finally {
      fakes.restore();
    }
  });

  test('releaseMicrophone closes it now, but not during a recording', async function (assert) {
    const fakes = installFakes();
    try {
      const recorder = this.owner.lookup('service:voice-recorder');
      await recorder.start();
      recorder.releaseMicrophone();
      assert.true(recorder.micOpen, 'kept while recording');

      await recorder.stop();
      recorder.releaseMicrophone();
      assert.false(recorder.micOpen);
      assert.true(fakes.log.includes('mic-closed'));

      await recorder.start();
      const next = await recorder.stop();
      assert.false(next?.diagnostics.micReused, 'reopened after release');
      recorder.releaseMicrophone();
    } finally {
      fakes.restore();
    }
  });

  test('recordings are judged with thresholds adapted to their noise', async function (assert) {
    const fakes = installFakes();
    try {
      const recorder = this.owner.lookup('service:voice-recorder');
      await recorder.start();
      await new Promise((resolve) => setTimeout(resolve, 300));
      const recording = await recorder.stop();
      // The fake analyser delivers digital silence: no noise to measure, so
      // the default volume threshold applies.
      assert.strictEqual(recording?.diagnostics.noiseFloor, null);
      assert.strictEqual(recording?.diagnostics.thresholds.minRms, 0.01);
      assert.true(recording!.pitch.every((f) => f.hz === null));
      recorder.releaseMicrophone();
    } finally {
      fakes.restore();
    }
  });

  test('with the offline model ready, SenseVoice checks the syllable', async function (assert) {
    const fakes = installFakes();
    try {
      const offline = this.owner.lookup('service:offline-recognizer');
      offline.status = 'ready';
      let gotRate = 0;
      offline.recognize = (_samples, sampleRate) => {
        gotRate = sampleRate;
        return Promise.resolve({ text: '滚', tokens: ['滚'], decodeMs: 90 });
      };
      const recorder = this.owner.lookup('service:voice-recorder');
      recorder.decodeAudio = () => Promise.resolve(new Float32Array(1600));

      const target = { ...RADICALS[0]!, pinyin: 'gǔn', tone: 3 as const };
      await recorder.start(target);
      const recording = await recorder.stop();

      assert.strictEqual(gotRate, 16000, 'resampled for the model');
      assert.deepEqual(
        recording?.recognitions.map((r) => r.engine),
        ['sense-voice'],
        'no Web Speech in this (faked) browser',
      );
      assert.strictEqual(recording?.evaluation?.syllable.status, 'match');
      assert.strictEqual(recording?.evaluation?.syllable.engine, 'sense-voice');
      recorder.releaseMicrophone();
    } finally {
      fakes.restore();
    }
  });

  test('an offline failure is reported as "couldn\'t check", not a wrong syllable', async function (assert) {
    const fakes = installFakes();
    try {
      const offline = this.owner.lookup('service:offline-recognizer');
      offline.status = 'ready';
      const recorder = this.owner.lookup('service:voice-recorder');
      recorder.decodeAudio = () =>
        Promise.reject(new Error('EncodingError: undecodable'));

      await recorder.start(RADICALS[0]);
      const recording = await recorder.stop();

      assert.strictEqual(recording?.evaluation?.syllable.status, 'error');
      assert.strictEqual(
        recording?.evaluation?.syllable.error,
        'offline-failed',
      );
      recorder.releaseMicrophone();
    } finally {
      fakes.restore();
    }
  });

  test('without the offline model, recordings are not decoded', async function (assert) {
    const fakes = installFakes();
    try {
      const recorder = this.owner.lookup('service:voice-recorder');
      let decoded = false;
      recorder.decodeAudio = () => {
        decoded = true;
        return Promise.resolve(new Float32Array(0));
      };
      await recorder.start(RADICALS[0]);
      const recording = await recorder.stop();
      assert.false(decoded);
      assert.deepEqual(recording?.recognitions, []);
      assert.strictEqual(recording?.evaluation?.syllable.status, 'unavailable');
      recorder.releaseMicrophone();
    } finally {
      fakes.restore();
    }
  });
});
