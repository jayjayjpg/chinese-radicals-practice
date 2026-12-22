import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import {
  RADICALS,
  type Radical,
} from 'chinese-radicals-practice/data/radicals';
import RadicalGrid from 'chinese-radicals-practice/components/radical-grid';
import RecordingPanel from 'chinese-radicals-practice/components/recording-panel';

export default class PracticePage extends Component {
  @tracked selected: Radical | null = null;

  select = (radical: Radical) => {
    this.selected = radical;
  };

  <template>
    <RecordingPanel @radical={{this.selected}} />
    <h2>The 214 Kangxi radicals</h2>
    <RadicalGrid
      @radicals={{RADICALS}}
      @selected={{this.selected}}
      @onSelect={{this.select}}
    />
  </template>
}
