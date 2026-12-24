import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { service } from '@ember/service';
import { on } from '@ember/modifier';
import { fn } from '@ember/helper';
import type Owner from '@ember/owner';
import type VoiceRecorderService from 'chinese-radicals-practice/services/voice-recorder';
import type OfflineRecognizerService from 'chinese-radicals-practice/services/offline-recognizer';
import OfflineRecognizerControl from 'chinese-radicals-practice/components/offline-recognizer-control';
import {
  ENGINE_NAMES,
  type RecognitionEngine,
  type SyllableCheck,
} from 'chinese-radicals-practice/utils/pronunciation';
import type { Recording } from 'chinese-radicals-practice/services/voice-recorder';
import type { Radical } from 'chinese-radicals-practice/data/radicals';
import PitchDiagnostics from 'chinese-radicals-practice/components/pitch-diagnostics';
import { summarizePitch } from 'chinese-radicals-practice/utils/pitch-tracker';
import { toPinyin } from 'chinese-radicals-practice/utils/pinyin';
import {
  describeRecognitionError,
  isSpeechRecognitionSupported,
} from 'chinese-radicals-practice/utils/speech-recognition';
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
import {
  TONE_DESCRIPTIONS,
  type Tone,
} from 'chinese-radicals-practice/utils/tone';

interface Signature {
  Args: {
    /** The radical to practise. Recordings are checked against it. */
    radical: Radical | null;
  };
}

/** Open the debug view straight away when no syllable could be found. */
const tonelessResult = (r: Recording) =>
  r.evaluation?.tone.status === 'not-heard';

const recognitionErrorText = (code: string | null) =>
  code ? describeRecognitionError(code) : '';

const engineName = (engine: RecognitionEngine | null) =>
  engine ? ENGINE_NAMES[engine] : '';
/** The other engines' checks, shown when more than one engine listened. */
const otherChecks = (all: SyllableCheck[], deciding: SyllableCheck) =>
  all.filter((c) => c !== deciding);

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const eq = (a: unknown, b: unknown) => a === b;
const toneName = (tone: Tone | null) =>
  tone ? `tone ${tone} (${TONE_DESCRIPTIONS[tone]})` : '';
const pinyinOf = (text: string) => toPinyin(text).join(' ');

const pitchSummaryOf = (r: Recording) => {
  const s = summarizePitch(r.pitch);
  if (s.medianHz === null) return `no voiced frames (${s.totalFrames} sampled)`;
  return `${s.voicedFrames}/${s.totalFrames} voiced frames, median ${Math.round(s.medianHz)} Hz`;
};

// --- pitch sparkline -------------------------------------------------------
const W = 160;
const H = 48;
const RANGE = 9; // semitones above/below the speaker's usual pitch
const yOf = (st: number) =>
  H / 2 - (Math.max(-RANGE, Math.min(RANGE, st)) / RANGE) * (H / 2 - 2);
const points = (values: readonly number[]) =>
  values
    .map(
      (v, i) =>
        `${((i / Math.max(1, values.length - 1)) * W).toFixed(1)},${yOf(v).toFixed(1)}`,
    )
    .join(' ');
// Target shapes in Chao tone letters (1 lowest … 5 highest), 3 semitones per step.
const TONE_SHAPES: Record<Tone, number[]> = {
  1: [5, 5],
  2: [3, 5],
  3: [2, 1, 4],
  4: [5, 1],
};
const targetPoints = (tone: Tone) =>
  points(TONE_SHAPES[tone].map((c) => (c - 3) * 3));

export default class RecordingPanel extends Component<Signature> {
  @service('voice-recorder') declare recorder: VoiceRecorderService;
  @service('offline-recognizer') declare offline: OfflineRecognizerService;

  @tracked mandarinVoiceAvailable = true;
  @tracked isPlayingReference = false;
  @tracked referenceError: string | null = null;
  /** Clip or speech synthesis, once the reference has been played. */
  @tracked referenceSource: ReferenceSource | null = null;
  @tracked calibrationSamples = speakerSampleCount();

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

  releaseMicrophone = () => this.recorder.releaseMicrophone();

  get micIdleSeconds(): number {
    return Math.round(this.recorder.micIdleReleaseMs / 1000);
  }

  <template>
    <section class="recording-panel" data-test-recording-panel>
      {{#unless this.recorder.isSupported}}
        <p class="warning" data-test-unsupported>This browser cannot record
          audio.</p>
      {{/unless}}
      {{#if this.noRecognizer}}
        <p class="warning" data-test-no-speech>
          This browser has no speech recognition of its own, so only the tone is
          checked. Download the speech model below to check syllables too.
        </p>
      {{/if}}
      <OfflineRecognizerControl />

      {{#if @radical}}
        <div class="selected-radical" data-test-selected-radical>
          <span
            class="radical-character"
            lang="zh"
          >{{@radical.character}}</span>
          <span>
            <strong>{{@radical.pinyin}}</strong>
            · tone
            {{@radical.tone}}
            ·
            {{@radical.meaning}}
            (radical
            {{@radical.number}})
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
          <span class="meta" data-test-voice-credit>Computer-generated voice (<a
              href="https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh"
            >Kokoro</a>).</span>
        {{/if}}
        {{#if this.usesStandIn}}
          <span class="meta" data-test-stand-in>Reads
            <span lang="zh">{{@radical.say}}</span>, which sounds the same.</span>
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
        <p class="recording-status live" data-test-recording-status="recording">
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

      <ol class="recordings" data-test-recordings>
        {{#each this.recorder.recordings key="id" as |rec|}}
          <li data-test-recording>
            {{#if rec.evaluation}}
              {{#let rec.evaluation as |ev|}}
                <p
                  class="verdict {{if ev.passed 'ok' 'bad'}}"
                  data-test-verdict
                >
                  {{if ev.passed "✓ Well said:" "✗ Not quite:"}}
                  <span lang="zh">{{rec.target.character}}</span>
                  {{ev.target.pinyin}}
                  (tone
                  {{ev.target.tone}})
                </p>
                <dl>
                  <dt>Syllable</dt>
                  <dd data-test-syllable={{ev.syllable.status}}>
                    {{#if (eq ev.syllable.status "match")}}
                      <span class="ok">✓</span>
                      heard
                      <span lang="zh">{{ev.syllable.heard}}</span>
                      ({{pinyinOf ev.syllable.heard}})
                    {{else if (eq ev.syllable.status "mismatch")}}
                      <span class="bad">✗</span>
                      heard
                      <span lang="zh">{{ev.syllable.heard}}</span>
                      ({{pinyinOf ev.syllable.heard}})
                    {{else if (eq ev.syllable.status "not-heard")}}
                      <span class="bad">✗</span>
                      nothing recognised, try again a little louder
                    {{else if (eq ev.syllable.status "error")}}
                      not checked:
                      {{recognitionErrorText ev.syllable.error}}
                    {{else}}
                      not checked in this browser
                    {{/if}}
                    {{#if ev.syllable.engine}}
                      <span class="meta" data-test-syllable-engine>·
                        {{engineName ev.syllable.engine}}</span>
                    {{/if}}
                    {{#each (otherChecks ev.syllables ev.syllable) as |other|}}
                      <span
                        class="meta other-engine"
                        data-test-other-engine={{other.engine}}
                      >
                        {{engineName other.engine}}:
                        {{#if (eq other.status "error")}}
                          {{recognitionErrorText other.error}}
                        {{else if other.heard}}
                          heard
                          <span lang="zh">{{other.heard}}</span>
                          ({{pinyinOf other.heard}})
                        {{else}}
                          nothing recognised
                        {{/if}}
                      </span>
                    {{/each}}
                  </dd>
                  <dt>Tone</dt>
                  <dd data-test-tone={{ev.tone.status}}>
                    {{#if (eq ev.tone.status "match")}}
                      <span class="ok">✓</span>
                      {{toneName ev.tone.detected}}
                    {{else if (eq ev.tone.status "mismatch")}}
                      <span class="bad">✗</span>
                      sounded like
                      {{toneName ev.tone.detected}}, expected
                      {{toneName ev.target.tone}}
                    {{else}}
                      <span class="bad">✗</span>
                      not enough voiced sound, hold the syllable a little longer
                    {{/if}}
                    {{#if ev.tone.semitones.length}}
                      <svg
                        class="contour"
                        viewBox="0 0 160 48"
                        width="160"
                        height="48"
                        role="img"
                        aria-label="Your pitch (solid) against the target tone shape (dashed)"
                      >
                        <polyline
                          class="target"
                          points={{targetPoints ev.target.tone}}
                        />
                        <polyline
                          class="spoken"
                          points={{points ev.tone.semitones}}
                        />
                      </svg>
                    {{/if}}
                  </dd>
                </dl>
              {{/let}}
            {{else}}
              <p class="verdict">Free recording (no radical selected)</p>
              <dl>
                <dt>Heard</dt>
                {{#each rec.recognitions as |r|}}
                  <dd>
                    {{#if r.result.bestTranscript}}
                      <span lang="zh">{{r.result.bestTranscript}}</span>
                      ({{pinyinOf r.result.bestTranscript}})
                    {{else if r.result.error}}
                      {{recognitionErrorText r.result.error}}
                    {{else}}
                      nothing recognised
                    {{/if}}
                    <span class="meta">· {{engineName r.engine}}</span>
                  </dd>
                {{else}}
                  <dd>no speech recognition available</dd>
                {{/each}}
              </dl>
            {{/if}}

            {{! The user's own short recording has nothing to caption. }}
            {{! template-lint-disable require-media-caption }}
            <audio controls src={{rec.audioUrl}}></audio>
            <p class="meta">{{seconds rec.durationMs}}
              ·
              {{pitchSummaryOf rec}}</p>
            <details
              class="diagnostics"
              open={{tonelessResult rec}}
              data-test-diagnostics-toggle
            >
              <summary>Diagnostics</summary>
              <PitchDiagnostics @recording={{rec}} />
            </details>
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
