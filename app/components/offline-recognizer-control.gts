import Component from '@glimmer/component';
import { service } from '@ember/service';
import { on } from '@ember/modifier';
import type OfflineRecognizerService from 'chinese-radicals-practice/services/offline-recognizer';
import { DOWNLOAD_SIZE_MB } from 'chinese-radicals-practice/services/offline-recognizer';

const mb = (bytes: number) => Math.round(bytes / 1_000_000);
const eq = (a: unknown, b: unknown) => a === b;

/**
 * Opt-in for on-device speech recognition (SenseVoice): a large one-time
 * download, so the user starts it, sees its progress and can turn it off.
 */
export default class OfflineRecognizerControl extends Component {
  @service('offline-recognizer') declare offline: OfflineRecognizerService;

  sizeMb = DOWNLOAD_SIZE_MB;

  get percent(): number {
    return Math.round(this.offline.progress * 100);
  }

  get loadedMb(): number {
    return mb(this.offline.loadedBytes);
  }

  get totalMb(): number {
    return mb(this.offline.totalBytes);
  }

  load = () => {
    void this.offline.load();
  };

  disable = () => this.offline.disable();

  <template>
    <div
      class="offline-recognizer"
      data-test-offline-recognizer={{this.offline.status}}
    >
      {{#if (eq this.offline.status "idle")}}
        <p>
          Check syllables on this device: works in every browser, without the
          internet, and your voice never leaves your computer.
          <button
            type="button"
            data-test-offline-load
            {{on "click" this.load}}
          >Download speech model (about {{this.sizeMb}} MB, once)</button>
        </p>
      {{else if (eq this.offline.status "loading")}}
        <p>
          {{#if this.offline.totalBytes}}
            Downloading the speech model…
            {{this.loadedMb}}
            of
            {{this.totalMb}}
            MB
            <progress
              max="100"
              value={{this.percent}}
              data-test-offline-progress
            >{{this.percent}}%</progress>
          {{else}}
            Starting the speech model…
          {{/if}}
          <button
            type="button"
            class="link"
            {{on "click" this.disable}}
          >Cancel</button>
        </p>
      {{else if (eq this.offline.status "ready")}}
        <p>
          Syllables are checked on this device.
          <button
            type="button"
            class="link"
            data-test-offline-disable
            {{on "click" this.disable}}
          >Turn off</button>
        </p>
      {{else if (eq this.offline.status "error")}}
        <p class="error" data-test-offline-error>
          {{this.offline.error}}
          <button
            type="button"
            data-test-offline-retry
            {{on "click" this.load}}
          >Try again</button>
          <button type="button" class="link" {{on "click" this.disable}}>Turn
            off</button>
        </p>
      {{/if}}

      {{#unless (eq this.offline.status "unsupported")}}
        <p class="meta credit">
          On-device recognition uses the
          <a
            href="https://huggingface.co/FunAudioLLM/SenseVoiceSmall"
          >SenseVoice-Small</a>
          model by Alibaba Group (FunAudioLLM), run with
          <a href="https://github.com/k2-fsa/sherpa-onnx">sherpa-onnx</a>.
        </p>
      {{/unless}}
    </div>
  </template>
}
