import type { TOC } from '@ember/component/template-only';
import type { Radical } from 'chinese-radicals-practice/data/radicals';

interface Signature {
  Args: { radical: Radical };
}

const differs = (a: unknown, b: unknown) => a !== b;

/**
 * What a radical looks like and means beyond its own reading and meaning:
 * its Kangxi form (if the mainland form differs), other modern forms, and
 * the character's other meanings as a word. Only phrasing content (spans),
 * so it can sit inside a tile's button.
 */
const RadicalDetails: TOC<Signature> = <template>
  {{#if (differs @radical.kangxi @radical.character)}}
    <span class="radical-kangxi" data-test-radical-kangxi>Kangxi form
      <span lang="zh-CN">{{@radical.kangxi}}</span></span>
  {{/if}}
  {{#if @radical.variants.length}}
    <span class="radical-variants" data-test-radical-variants>Also written
      {{#each @radical.variants as |variant|}}
        <span class="radical-variant"><span
            lang="zh-CN"
          >{{variant.form}}</span>{{#if variant.note}}
            ({{variant.note}}){{/if}}</span>
      {{/each}}
    </span>
  {{/if}}
  {{#if @radical.alternatives.length}}
    <span class="radical-alternatives" data-test-radical-alternatives>
      <span class="radical-alternatives-label">Other meanings</span>
      {{#each @radical.alternatives as |alternative|}}
        <span class="radical-alternative" data-test-radical-alternative><strong
          >{{alternative.pinyin}}</strong>
          {{alternative.meaning}}</span>
      {{/each}}
    </span>
  {{/if}}
</template>;

export default RadicalDetails;
