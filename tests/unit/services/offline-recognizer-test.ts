import { module, test } from 'qunit';
import { setupTest } from 'chinese-radicals-practice/tests/helpers';
import type OfflineRecognizerService from 'chinese-radicals-practice/services/offline-recognizer';

/** Stands in for public/workers/sense-voice-worker.js. */
class FakeWorker {
  posted: unknown[] = [];
  terminated = false;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;

  constructor(public url: string) {}

  postMessage(message: unknown) {
    this.posted.push(message);
  }

  terminate() {
    this.terminated = true;
  }

  /** A message from the worker to the page. */
  send(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }
}

function setUp(owner: { lookup(name: string): unknown }) {
  const service = owner.lookup(
    'service:offline-recognizer',
  ) as OfflineRecognizerService;
  const workers: FakeWorker[] = [];
  service.createWorker = (url) => {
    const worker = new FakeWorker(url);
    workers.push(worker);
    return worker as unknown as Worker;
  };
  return { service, workers };
}

module('Unit | Service | offline-recognizer', function (hooks) {
  setupTest(hooks);

  hooks.beforeEach(() => localStorage.removeItem('sense-voice-enabled'));
  hooks.afterEach(() => localStorage.removeItem('sense-voice-enabled'));

  test('starts idle and does not load without being asked', function (assert) {
    const { service, workers } = setUp(this.owner);
    assert.strictEqual(service.status, 'idle');
    service.loadIfEnabled();
    assert.strictEqual(workers.length, 0, 'no download without opt-in');
  });

  test('loading reports progress, then becomes ready', async function (assert) {
    const { service, workers } = setUp(this.owner);
    const loaded = service.load();
    const worker = workers[0]!;
    assert.strictEqual(service.status, 'loading');
    assert.true(worker.url.endsWith('/workers/sense-voice-worker.js'));
    assert.deepEqual(worker.posted, [
      { type: 'init', baseUrl: '/sherpa-onnx/' },
    ]);

    worker.send({ type: 'progress', loaded: 60, total: 240 });
    assert.strictEqual(service.progress, 0.25);

    worker.send({ type: 'ready', initMs: 400 });
    await loaded;
    assert.strictEqual(service.status, 'ready');
    assert.true(service.wasEnabled, 'the opt-in is remembered');
  });

  test('a remembered opt-in loads on the next visit', function (assert) {
    localStorage.setItem('sense-voice-enabled', '1');
    const { service, workers } = setUp(this.owner);
    service.loadIfEnabled();
    assert.strictEqual(workers.length, 1);
    assert.strictEqual(service.status, 'loading');
  });

  test('recognize sends the samples and resolves with the text', async function (assert) {
    const { service, workers } = setUp(this.owner);
    const loaded = service.load();
    const worker = workers[0]!;
    worker.send({ type: 'ready', initMs: 1 });
    await loaded;

    const samples = new Float32Array([0.1, -0.1]);
    const result = service.recognize(samples, 16000);
    const request = worker.posted[1] as {
      id: number;
      sampleRate: number;
      samples: Float32Array;
    };
    assert.strictEqual(request.sampleRate, 16000);
    assert.strictEqual(request.samples, samples);

    worker.send({
      type: 'result',
      id: request.id,
      text: '滚',
      tokens: ['滚'],
      lang: '<|zh|>',
      decodeMs: 110,
    });
    assert.deepEqual(await result, {
      text: '滚',
      tokens: ['滚'],
      decodeMs: 110,
    });
  });

  test('recognize rejects until the model is ready', async function (assert) {
    const { service } = setUp(this.owner);
    await assert.rejects(
      service.recognize(new Float32Array(1), 16000),
      /not ready/,
    );
  });

  test('a loading failure is shown and can be retried', async function (assert) {
    const { service, workers } = setUp(this.owner);
    const loaded = service.load();
    workers[0]!.send({
      type: 'error',
      message: 'Could not load the offline recognizer files: 404',
    });
    await assert.rejects(loaded, /404/);
    assert.strictEqual(service.status, 'error');
    assert.true(workers[0]!.terminated);
    assert.strictEqual(
      service.error,
      'Could not load the offline recognizer files: 404',
    );

    void service.load();
    assert.strictEqual(workers.length, 2, 'retry starts a fresh worker');
    assert.strictEqual(service.status, 'loading');
    assert.strictEqual(service.error, null);
  });

  test('a failed recognition rejects only that request', async function (assert) {
    const { service, workers } = setUp(this.owner);
    const loaded = service.load();
    const worker = workers[0]!;
    worker.send({ type: 'ready', initMs: 1 });
    await loaded;

    const result = service.recognize(new Float32Array(1), 16000);
    const { id } = worker.posted[1] as { id: number };
    worker.send({ type: 'error', id, message: 'out of memory' });
    await assert.rejects(result, /out of memory/);
    assert.strictEqual(service.status, 'ready');
  });

  test('disable stops the worker, rejects pending work and forgets the opt-in', async function (assert) {
    const { service, workers } = setUp(this.owner);
    const loaded = service.load();
    workers[0]!.send({ type: 'ready', initMs: 1 });
    await loaded;
    const pending = service.recognize(new Float32Array(1), 16000);

    service.disable();
    await assert.rejects(pending, /stopped/);
    assert.true(workers[0]!.terminated);
    assert.strictEqual(service.status, 'idle');
    assert.false(service.wasEnabled);
  });
});
