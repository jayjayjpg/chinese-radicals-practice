import { module, test } from 'qunit';
import { setupApplicationTest } from 'chinese-radicals-practice/tests/helpers';
import { visit } from '@ember/test-helpers';

module('Acceptance | offline recognizer', function (hooks) {
  setupApplicationTest(hooks);

  let originalWorker: typeof Worker;
  let workers: string[];

  hooks.beforeEach(function () {
    localStorage.setItem('sense-voice-enabled', '1');
    originalWorker = window.Worker;
    workers = [];
    // Replaces the browser's Worker (instead of stubbing the service) so the
    // service is created as in the real app: lazily, during rendering.
    window.Worker = class {
      constructor(url: string) {
        workers.push(url);
      }
      postMessage() {}
      terminate() {}
    } as unknown as typeof Worker;
  });

  hooks.afterEach(function () {
    window.Worker = originalWorker;
    localStorage.removeItem('sense-voice-enabled');
  });

  test('a remembered opt-in starts loading without breaking rendering', async function (assert) {
    await visit('/');

    assert.strictEqual(workers.length, 1, 'the model starts loading once');
    assert
      .dom('[data-test-offline-recognizer]')
      .hasAttribute('data-test-offline-recognizer', 'loading');
    assert.dom('[data-test-record-button]').exists('the page rendered');
  });
});
