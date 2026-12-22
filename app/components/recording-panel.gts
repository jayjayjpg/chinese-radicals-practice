import Component from '@glimmer/component';
import { service } from '@ember/service';
import { on } from '@ember/modifier';
import { fn } from '@ember/helper';
import type VoiceRecorderService from 'chinese-radicals-practice/services/voice-recorder';
import type { Recording } from 'chinese-radicals-practice/services/voice-recorder';
import { summarizePitch } from 'chinese-radicals-practice/utils/pitch-tracker';
import { toPinyin } from 'chinese-radicals-practice/utils/pinyin';
import { isSpeechRecognitionSupported } from 'chinese-radicals-practice/utils/speech-recognition';

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

const transcriptOf = (r: Recording) => r.recognition?.bestTranscript ?? '';

const pinyinOf = (r: Recording) => toPinyin(transcriptOf(r)).join(' ');

const alternativesOf = (r: Recording) =>
  (r.recognition?.results ?? []).map((alts) => alts.join(' / ')).join(' · ');

const pitchSummaryOf = (r: Recording) => {
  const s = summarizePitch(r.pitch);
  if (s.medianHz === null) return `no voiced frames (${s.totalFrames} sampled)`;
  return `${s.voicedFrames}/${s.totalFrames} voiced frames, median ${Math.round(s.medianHz)} Hz, range ${Math.round(s.minHz!)}–${Math.round(s.maxHz!)} Hz`;
};

export default class RecordingPanel extends Component {
  @service('voice-recorder') declare recorder: VoiceRecorderService;

  speechSupported = isSpeechRecognitionSupported();

  get buttonLabel(): string {
    if (this.recorder.isStarting) return 'Starting…';
    return this.recorder.isRecording ? '■ Stop' : '● Record';
  }

  toggle = () => {
    if (this.recorder.isRecording) {
      void this.recorder.stop();
    } else {
      void this.recorder.start();
    }
  };

  remove = (recording: Recording) => this.recorder.remove(recording);

  <template>
    <section class="recording-panel">
      {{#unless this.recorder.isSupported}}
        <p class="warning" data-test-unsupported>This browser cannot record
          audio.</p>
      {{/unless}}
      {{#unless this.speechSupported}}
        <p class="warning" data-test-no-speech>
          No speech recognition in this browser (try Chrome, Edge or Safari).
          Audio and pitch are still recorded.
        </p>
      {{/unless}}

      <button
        type="button"
        data-test-record-button
        disabled={{this.recorder.isStarting}}
        {{on "click" this.toggle}}
      >
        {{this.buttonLabel}}
      </button>

      {{#if this.recorder.error}}
        <p class="error" data-test-error>{{this.recorder.error}}</p>
      {{/if}}

      <ol class="recordings" data-test-recordings>
        {{#each this.recorder.recordings key="id" as |rec|}}
          <li data-test-recording>
            {{! The user's own short recording has nothing to caption. }}
            {{! template-lint-disable require-media-caption }}
            <audio controls src={{rec.audioUrl}}></audio>
            <dl>
              <dt>Length</dt>
              <dd>{{seconds rec.durationMs}}</dd>
              <dt>Heard</dt>
              <dd>
                {{#if rec.recognition}}
                  {{#if (transcriptOf rec)}}
                    {{transcriptOf rec}}
                    ({{pinyinOf rec}})
                    <div class="alternatives">{{alternativesOf rec}}</div>
                  {{else}}
                    nothing recognised
                  {{/if}}
                  {{#if rec.recognition.error}}
                    <span class="error">error: {{rec.recognition.error}}</span>
                  {{/if}}
                {{else}}
                  not available
                {{/if}}
              </dd>
              <dt>Pitch</dt>
              <dd>{{pitchSummaryOf rec}}</dd>
            </dl>
            <button
              type="button"
              {{on "click" (fn this.remove rec)}}
            >Delete</button>
          </li>
        {{/each}}
      </ol>
    </section>
  </template>
}
