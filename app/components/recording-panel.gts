import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { service } from '@ember/service';
import { on } from '@ember/modifier';
import type Owner from '@ember/owner';
import type VoiceRecorderService from 'chinese-radicals-practice/services/voice-recorder';
import type OfflineRecognizerService from 'chinese-radicals-practice/services/offline-recognizer';
import OfflineRecognizerControl from 'chinese-radicals-practice/components/offline-recognizer-control';
import type { Recording } from 'chinese-radicals-practice/services/voice-recorder';
import type { Radical } from 'chinese-radicals-practice/data/radicals';
import RecordingResult from 'chinese-radicals-practice/components/recording-result';
import RadicalDetails from 'chinese-radicals-practice/components/radical-details';
import { isSpeechRecognitionSupported } from 'chinese-radicals-practice/utils/speech-recognition';
import {
  hasMandarinVoice,
  playRadical,
  type ReferenceSource,
} from 'chinese-radicals-practice/utils/reference-audio';
import {
  MIN_SAMPLES,
  resetSpeakerPitch,
  speakerSampleCount,
} from 'chinese-radicals-practice/utils/speaker-pitch';

interface Signature {
  Args: {
    /** The radical to practise. Recordings are checked against it. */
    radical: Radical | null;
  };
}

export default class RecordingPanel extends Component<Signature> {
  @service('voice-recorder') declare recorder: VoiceRecorderService;
  @service('offline-recognizer') declare offline: OfflineRecognizerService;

  @tracked mandarinVoiceAvailable = true;
  @tracked isPlayingReference = false;
  @tracked referenceError: string | null = null;
  /** Clip or speech synthesis, once the reference has been played. */
  @tracked referenceSource: ReferenceSource | null = null;
  @tracked calibrationSamples = speakerSampleCount();
  /** Whether the earlier runs of this radical are expanded. */
  @tracked historyOpen = true;

  speechSupported = isSpeechRecognitionSupported();
  minSamples = MIN_SAMPLES;

  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);
    void hasMandarinVoice().then((ok) => {
      if (!this.isDestroying) this.mandarinVoiceAvailable = ok;
    });
  }

  get buttonLabel(): string {
    if (this.recorder.isStarting) return 'Opening microphone…';
    if (this.recorder.isRecording) return '■ Stop';
    return this.args.radical
      ? `● Record “${this.args.radical.pinyin}”`
      : '● Record';
  }

  get usedSynthesis(): boolean {
    return this.referenceSource === 'synthesis';
  }

  /**
   * True when speech synthesis read a same-sounding common character instead
   * (the clips say the radical itself).
   */
  get usesStandIn(): boolean {
    const r = this.args.radical;
    return this.usedSynthesis && !!r && r.say !== r.character;
  }

  /** True when neither recogniser can check the syllable. */
  get noRecognizer(): boolean {
    return !this.speechSupported && this.offline.status !== 'ready';
  }

  get isCalibrated(): boolean {
    return this.calibrationSamples >= MIN_SAMPLES;
  }

  toggle = async () => {
    if (this.recorder.isRecording) {
      await this.recorder.stop();
      if (!this.isDestroying) this.calibrationSamples = speakerSampleCount();
    } else {
      await this.recorder.start(this.args.radical);
    }
  };

  playReference = async () => {
    const radical = this.args.radical;
    if (!radical) return;
    this.referenceError = null;
    this.isPlayingReference = true;
    try {
      const source = await playRadical(radical);
      if (!this.isDestroying) this.referenceSource = source;
    } catch (e) {
      if (!this.isDestroying) {
        this.referenceError = e instanceof Error ? e.message : String(e);
      }
    } finally {
      if (!this.isDestroying) this.isPlayingReference = false;
    }
  };

  resetCalibration = () => {
    resetSpeakerPitch();
    this.calibrationSamples = 0;
  };

  remove = (recording: Recording) => this.recorder.remove(recording);

  toggleHistory = () => {
    this.historyOpen = !this.historyOpen;
  };

  /**
   * Runs of the selected radical, newest first; free recordings when no
   * radical is selected. Runs of other radicals stay in memory but are not
   * shown, so selecting a tile starts with a clean slate.
   */
  get runs(): Recording[] {
    const number = this.args.radical?.number ?? null;
    return this.recorder.recordings.filter(
      (r) => (r.target?.number ?? null) === number,
    );
  }

  get latest(): Recording | null {
    return this.runs[0] ?? null;
  }

  get previous(): Recording[] {
    return this.runs.slice(1);
  }

  releaseMicrophone = () => this.recorder.releaseMicrophone();

  get micIdleSeconds(): number {
    return Math.round(this.recorder.micIdleReleaseMs / 1000);
  }

  <template>
    <section class="recording-panel" data-test-recording-panel>
      <div class="panel-main">
        {{#unless this.recorder.isSupported}}
          <p class="warning" data-test-unsupported>This browser cannot record
            audio.</p>
        {{/unless}}
        {{#if this.noRecognizer}}
          <p class="warning" data-test-no-speech>
            This browser has no speech recognition of its own, so only the tone
            is checked. Download the speech model below to check syllables too.
          </p>
        {{/if}}
        <OfflineRecognizerControl />

        {{#if @radical}}
          <div class="selected-radical" data-test-selected-radical>
            <span
              class="radical-character"
              lang="zh-CN"
            >{{@radical.character}}</span>
            <span class="selected-radical-text">
              <span>
                <strong>{{@radical.pinyin}}</strong>
                · tone
                {{@radical.tone}}
                ·
                {{@radical.meaning}}
                (radical
                {{@radical.number}})
              </span>
              <RadicalDetails @radical={{@radical}} />
            </span>
          </div>

          <button
            type="button"
            data-test-play-reference
            disabled={{this.isPlayingReference}}
            {{on "click" this.playReference}}
          >▶ Hear it</button>
          {{#if this.usedSynthesis}}
            <span class="meta" data-test-reference-fallback>The recorded clip
              could not be played, so your browser's voice spoke instead.</span>
            {{#unless this.mandarinVoiceAvailable}}
              <span class="warning">No Mandarin voice found on this device; the
                reference may sound wrong.</span>
            {{/unless}}
          {{else}}
            <span class="meta" data-test-voice-credit>Synthetic voice:
              <a
                href="https://learn.microsoft.com/azure/ai-services/speech-service/text-to-speech"
              >Microsoft Azure AI Speech</a>.</span>
          {{/if}}
          {{#if this.usesStandIn}}
            <span class="meta" data-test-stand-in>Reads
              <span lang="zh-CN">{{@radical.say}}</span>, which sounds the same.</span>
          {{/if}}
          {{#if this.referenceError}}
            <p class="error">{{this.referenceError}}</p>
          {{/if}}
        {{else}}
          <p data-test-no-selection>Pick a radical below, listen to it, then
            record yourself saying it.</p>
        {{/if}}

        <button
          type="button"
          class="primary {{if this.recorder.isRecording 'is-recording'}}"
          data-test-record-button
          disabled={{this.recorder.isStarting}}
          {{on "click" this.toggle}}
        >
          {{this.buttonLabel}}
        </button>

        {{#if this.recorder.isStarting}}
          <p class="recording-status" data-test-recording-status="starting">
            Opening the microphone… wait for “Speak now”.
          </p>
        {{else if this.recorder.isRecording}}
          <p
            class="recording-status live"
            data-test-recording-status="recording"
          >
            ● Speak now
          </p>
        {{else if this.recorder.micOpen}}
          <p class="mic-status" data-test-mic-open>
            The microphone stays on for
            {{this.micIdleSeconds}}
            s between recordings, so the next one starts instantly.
            <button
              type="button"
              class="link"
              data-test-release-mic
              {{on "click" this.releaseMicrophone}}
            >Turn it off now</button>
          </p>
        {{/if}}

        <p class="calibration">
          {{#if this.isCalibrated}}
            Your voice range is calibrated.
          {{else}}
            Calibrating your voice range ({{this.calibrationSamples}}/{{this.minSamples}}
            recordings): until then a low, flat tone 3 may be read as tone 1.
          {{/if}}
          <button
            type="button"
            class="link"
            {{on "click" this.resetCalibration}}
          >Reset</button>
        </p>

        {{#if this.recorder.error}}
          <p class="error" data-test-error>{{this.recorder.error}}</p>
        {{/if}}

        {{#if this.latest}}
          <div class="latest-result" data-test-latest-result>
            <h3>Latest result</h3>
            <RecordingResult
              @recording={{this.latest}}
              @latest={{true}}
              @onDelete={{this.remove}}
            />
          </div>
        {{/if}}
      </div>

      <aside class="panel-history" data-test-history>
        <button
          type="button"
          class="history-toggle"
          aria-expanded={{if this.historyOpen "true" "false"}}
          aria-controls="practice-history"
          data-test-history-toggle
          {{on "click" this.toggleHistory}}
        >
          <span aria-hidden="true">{{if this.historyOpen "▾" "▸"}}</span>
          Previous runs
          {{#if @radical}}of
            <span lang="zh-CN">{{@radical.character}}</span>{{/if}}
          ({{this.previous.length}})
        </button>
        {{#if this.historyOpen}}
          <div id="practice-history">
            {{#if this.previous.length}}
              <ol class="recordings" data-test-recordings>
                {{#each this.previous key="id" as |rec|}}
                  <li>
                    <RecordingResult
                      @recording={{rec}}
                      @onDelete={{this.remove}}
                    />
                  </li>
                {{/each}}
              </ol>
            {{else}}
              <p class="meta" data-test-no-history>Earlier runs of this radical
                will appear here.</p>
            {{/if}}
          </div>
        {{/if}}
      </aside>
    </section>
  </template>
}
