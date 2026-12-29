import type { TOC } from '@ember/component/template-only';
import { on } from '@ember/modifier';
import { fn } from '@ember/helper';
import type { Recording } from 'chinese-radicals-practice/services/voice-recorder';
import PitchDiagnostics from 'chinese-radicals-practice/components/pitch-diagnostics';
import { summarizePitch } from 'chinese-radicals-practice/utils/pitch-tracker';
import { toPinyin } from 'chinese-radicals-practice/utils/pinyin';
import { describeRecognitionError } from 'chinese-radicals-practice/utils/speech-recognition';
import {
  ENGINE_NAMES,
  type RecognitionEngine,
  type SyllableCheck,
} from 'chinese-radicals-practice/utils/pronunciation';
import {
  TONE_DESCRIPTIONS,
  type Tone,
} from 'chinese-radicals-practice/utils/tone';

interface Signature {
  Args: {
    recording: Recording;
    /** The most recent run: shown larger than earlier ones. */
    latest?: boolean;
    onDelete: (recording: Recording) => void;
  };
  Element: HTMLDivElement;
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

/** One practice run: verdict, syllable and tone checks, pitch, playback. */
const RecordingResult: TOC<Signature> = <template>
  <div
    class="recording-result {{if @latest 'latest'}}"
    data-test-recording
    ...attributes
  >
    {{#if @recording.evaluation}}
      {{#let @recording.evaluation as |ev|}}
        <p class="verdict {{if ev.passed 'ok' 'bad'}}" data-test-verdict>
          {{if ev.passed "✓ Well said:" "✗ Not quite:"}}
          <span lang="zh-CN">{{@recording.target.character}}</span>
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
              <span lang="zh-CN">{{ev.syllable.heard}}</span>
              ({{pinyinOf ev.syllable.heard}})
            {{else if (eq ev.syllable.status "mismatch")}}
              <span class="bad">✗</span>
              heard
              <span lang="zh-CN">{{ev.syllable.heard}}</span>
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
                  <span lang="zh-CN">{{other.heard}}</span>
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
                <polyline class="spoken" points={{points ev.tone.semitones}} />
              </svg>
            {{/if}}
          </dd>
        </dl>
      {{/let}}
    {{else}}
      <p class="verdict">Free recording (no radical selected)</p>
      <dl>
        <dt>Heard</dt>
        {{#each @recording.recognitions as |r|}}
          <dd>
            {{#if r.result.bestTranscript}}
              <span lang="zh-CN">{{r.result.bestTranscript}}</span>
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
    <audio controls src={{@recording.audioUrl}}></audio>
    <p class="meta">{{seconds @recording.durationMs}}
      ·
      {{pitchSummaryOf @recording}}</p>
    <details
      class="diagnostics"
      open={{tonelessResult @recording}}
      data-test-diagnostics-toggle
    >
      <summary>Diagnostics</summary>
      <PitchDiagnostics @recording={{@recording}} />
    </details>
    <button
      type="button"
      {{on "click" (fn @onDelete @recording)}}
    >Delete</button>
  </div>
</template>;

export default RecordingResult;
