import { module, test } from 'qunit';
import { setupRenderingTest } from 'chinese-radicals-practice/tests/helpers';
import { click, render } from '@ember/test-helpers';
import RadicalGrid from 'chinese-radicals-practice/components/radical-grid';
import PracticePage from 'chinese-radicals-practice/components/practice-page';
import {
  RADICALS,
  type Radical,
} from 'chinese-radicals-practice/data/radicals';

module('Integration | Component | radical-grid', function (hooks) {
  setupRenderingTest(hooks);

  test('renders a tile per radical with character, pinyin, tone and meaning', async function (assert) {
    const noop = () => {};
    await render(
      <template>
        <RadicalGrid
          @radicals={{RADICALS}}
          @selected={{null}}
          @onSelect={{noop}}
        />
      </template>,
    );

    assert.dom('[data-test-radical-tile]').exists({ count: 214 });
    assert
      .dom('[data-test-radical-tile="85"] .radical-character')
      .hasText('水');
    assert.dom('[data-test-radical-tile="85"] .radical-pinyin').hasText('shuǐ');
    assert.dom('[data-test-radical-tile="85"] .radical-tone').hasText('tone 3');
    assert
      .dom('[data-test-radical-tile="85"] .radical-meaning')
      .hasText('water');
  });

  test('clicking a tile selects it', async function (assert) {
    let picked: Radical | null = null;
    const onSelect = (r: Radical) => (picked = r);
    await render(
      <template>
        <RadicalGrid
          @radicals={{RADICALS}}
          @selected={{null}}
          @onSelect={{onSelect}}
        />
      </template>,
    );

    await click('[data-test-radical-tile="3"]');
    assert.strictEqual((picked as Radical | null)?.character, '丶');
  });

  test('on the practice page, the selected tile drives the recording panel', async function (assert) {
    await render(<template><PracticePage /></template>);
    assert.dom('[data-test-no-selection]').exists();

    await click('[data-test-radical-tile="1"]');
    assert
      .dom('[data-test-radical-tile="1"]')
      .hasAttribute('aria-pressed', 'true');
    assert.dom('[data-test-selected-radical]').includesText('yī');
    assert.dom('[data-test-record-button]').hasText('● Record “yī”');
  });
});
