import { on } from '@ember/modifier';
import { fn } from '@ember/helper';
import type { TOC } from '@ember/component/template-only';
import type { Radical } from 'chinese-radicals-practice/data/radicals';
import RadicalDetails from 'chinese-radicals-practice/components/radical-details';

interface Signature {
  Args: {
    radicals: readonly Radical[];
    selected: Radical | null;
    onSelect: (radical: Radical) => void;
  };
}

const eq = (a: unknown, b: unknown) => a === b;

const RadicalGrid: TOC<Signature> = <template>
  <ul class="radical-grid" data-test-radical-grid>
    {{#each @radicals key="number" as |radical|}}
      <li>
        <button
          type="button"
          class="radical-tile"
          aria-pressed={{if (eq radical @selected) "true" "false"}}
          data-test-radical-tile={{radical.number}}
          {{on "click" (fn @onSelect radical)}}
        >
          <span class="radical-number">{{radical.number}}</span>
          <span
            class="radical-character"
            lang="zh-CN"
          >{{radical.character}}</span>
          <span class="radical-pinyin">{{radical.pinyin}}</span>
          <span class="radical-tone">tone {{radical.tone}}</span>
          <span class="radical-meaning">{{radical.meaning}}</span>
          <RadicalDetails @radical={{radical}} />
        </button>
      </li>
    {{/each}}
  </ul>
</template>;

export default RadicalGrid;
