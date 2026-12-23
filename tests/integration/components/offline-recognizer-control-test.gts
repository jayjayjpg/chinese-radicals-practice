import { module, test } from 'qunit';
import { setupRenderingTest } from 'chinese-radicals-practice/tests/helpers';
import { click, render } from '@ember/test-helpers';
import OfflineRecognizerControl from 'chinese-radicals-practice/components/offline-recognizer-control';
import type OfflineRecognizerService from 'chinese-radicals-practice/services/offline-recognizer';

module(
  'Integration | Component | offline-recognizer-control',
  function (hooks) {
    setupRenderingTest(hooks);

    hooks.afterEach(() => localStorage.removeItem('sense-voice-enabled'));

    function service(owner: { lookup(name: string): unknown }) {
      const s = owner.lookup(
        'service:offline-recognizer',
      ) as OfflineRecognizerService;
      let loads = 0;
      s.load = () => {
        loads++;
        s.status = 'loading';
        return Promise.resolve();
      };
      return { s, loads: () => loads };
    }

    test('offers the download with its size, and credits the model', async function (assert) {
      const { loads } = service(this.owner);
      await render(<template><OfflineRecognizerControl /></template>);
      assert
        .dom('[data-test-offline-load]')
        .includesText('255 MB', 'size is shown before downloading');
      assert.dom('.credit').includesText('SenseVoice-Small');
      assert.dom('.credit').includesText('Alibaba Group');

      await click('[data-test-offline-load]');
      assert.strictEqual(loads(), 1);
      assert
        .dom('[data-test-offline-recognizer]')
        .hasAttribute('data-test-offline-recognizer', 'loading');
    });

    test('shows download progress', async function (assert) {
      const { s } = service(this.owner);
      s.status = 'loading';
      s.loadedBytes = 60_000_000;
      s.totalBytes = 240_000_000;
      await render(<template><OfflineRecognizerControl /></template>);
      assert.dom('[data-test-offline-recognizer]').includesText('60 of 240 MB');
      assert.dom('[data-test-offline-progress]').hasAttribute('value', '25');
    });

    test('shows errors with a retry button', async function (assert) {
      const { s, loads } = service(this.owner);
      s.status = 'error';
      s.error = 'Could not load the offline recognizer files: 404';
      await render(<template><OfflineRecognizerControl /></template>);
      assert.dom('[data-test-offline-error]').includesText('404');
      await click('[data-test-offline-retry]');
      assert.strictEqual(loads(), 1);
    });

    test('can be turned off when ready', async function (assert) {
      const { s } = service(this.owner);
      s.status = 'ready';
      await render(<template><OfflineRecognizerControl /></template>);
      await click('[data-test-offline-disable]');
      assert.strictEqual(s.status, 'idle');
    });
  },
);
