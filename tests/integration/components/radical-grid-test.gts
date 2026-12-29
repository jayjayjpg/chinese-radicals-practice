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
    assert
      .dom('[data-test-radical-tile="85"] [data-test-radical-variants]')
      .hasText('Also written 氵 氺');
    assert
      .dom('[data-test-radical-tile="85"] [data-test-radical-kangxi]')
      .doesNotExist();
    assert
      .dom('[data-test-radical-tile="85"] [data-test-radical-alternatives]')
      .doesNotExist();
  });

  test('tiles show the mainland form, Kangxi form, radical meaning and other meanings', async function (assert) {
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

    const tile = (n: number) => `[data-test-radical-tile="${n}"]`;
    assert.dom(`${tile(147)} .radical-character`).hasText('见');
    assert.dom(`${tile(147)} .radical-character`).hasAttribute('lang', 'zh-CN');
    assert
      .dom(`${tile(147)} [data-test-radical-kangxi]`)
      .hasText('Kangxi form 見');
    assert
      .dom(`${tile(163)} [data-test-radical-variants]`)
      .hasText('Also written 阝 (on the right)');
    // The radical's meaning is the main one; the everyday word is an
    // alternative, with the same reading (儿) or another (厂).
    assert.dom(`${tile(10)} .radical-pinyin`).hasText('ér');
    assert.dom(`${tile(10)} .radical-meaning`).hasText('legs');
    assert
      .dom(`${tile(10)} [data-test-radical-alternative]`)
      .hasText('ér child; son; -r suffix');
    assert.dom(`${tile(27)} .radical-pinyin`).hasText('hǎn');
    assert.dom(`${tile(27)} .radical-tone`).hasText('tone 3');
    assert.dom(`${tile(27)} .radical-meaning`).hasText('cliff');
    assert
      .dom(`${tile(27)} [data-test-radical-alternatives]`)
      .includesText('Other meanings');
    assert
      .dom(`${tile(27)} [data-test-radical-alternative]`)
      .exists({ count: 2 });
    assert
      .dom(`${tile(27)} [data-test-radical-alternative]`)
      .hasText('chǎng factory; plant; works');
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
