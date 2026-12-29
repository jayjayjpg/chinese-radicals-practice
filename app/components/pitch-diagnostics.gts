import Component from '@glimmer/component';
import { cached } from '@glimmer/tracking';
import { on } from '@ember/modifier';
import type { Recording } from 'chinese-radicals-practice/services/voice-recorder';
import {
  ENGINE_NAMES,
  type EngineRecognition,
} from 'chinese-radicals-practice/utils/pronunciation';
import { judgeFrame } from 'chinese-radicals-practice/utils/pitch-tracker';
import {
  diagnosePitch,
  type PitchDiagnosticsReport,
} from 'chinese-radicals-practice/utils/pitch-diagnostics';

interface Signature {
  Args: { recording: Recording };
}

// Chart geometry (SVG user units).
const W = 480;
const PAD_X = 34;
const PITCH = { top: 6, height: 90 };
const CLARITY = { top: 112, height: 36 };
const VOLUME = { top: 164, height: 36 };
const H = 216;
const PITCH_MIN_HZ = 50;
const PITCH_MAX_HZ = 550;

const fixed = (n: number) => n.toFixed(1);
const ms = (n: number) => `${Math.round(n)} ms`;
const num = (n: number, digits = 3) => n.toFixed(digits);
const yesNo = (v: boolean | string | undefined) =>
  v === undefined ? 'unknown' : v === true ? 'on' : v === false ? 'off' : v;
const eq = (a: unknown, b: unknown) => a === b;

interface ChartModel {
  dots: { cx: string; cy: string; voiced: boolean }[];
  band: { x: string; width: string } | null;
  clarityPoints: string;
  clarityThresholdY: string;
  volumePoints: string;
  volumeThresholdY: string;
  volumeMaxLabel: string;
  durationLabel: string;
}

/** "heard 滚 in 0.3 s", "error network", "nothing". */
const engineSummary = (r: EngineRecognition) => {
  const what = r.result.error
    ? `error ${r.result.error}`
    : r.result.bestTranscript
      ? `heard ${r.result.bestTranscript}`
      : 'heard nothing';
  return r.durationMs === undefined
    ? what
    : `${what} in ${(r.durationMs / 1000).toFixed(1)} s`;
};
const engineName = (r: EngineRecognition) => ENGINE_NAMES[r.engine];

export default class PitchDiagnostics extends Component<Signature> {
  chartWidth = W;
  chartHeight = H;
  viewBox = `0 0 ${W} ${H}`;
  labelX = PAD_X - 4;
  rightX = W - PAD_X;
  leftX = PAD_X;
  pitchLabelY = PITCH.top + 10;
  clarityLabelY = CLARITY.top + 10;
  volumeLabelY = VOLUME.top + 10;
  axisY = H - 2;
  bandY = PITCH.top;
  bandHeight = VOLUME.top + VOLUME.height - PITCH.top;

  @cached
  get report(): PitchDiagnosticsReport {
    return diagnosePitch(
      this.args.recording.pitch,
      this.args.recording.diagnostics,
    );
  }

  get setup() {
    return this.args.recording.diagnostics;
  }

  get noiseFloorText(): string {
    const noise = this.setup.noiseFloor;
    return noise === null ? '' : noise.toFixed(4);
  }

  get problems() {
    return this.report.issues.filter((i) => i.severity === 'problem');
  }

  get notes() {
    return this.report.issues.filter((i) => i.severity === 'info');
  }

  @cached
  get chart(): ChartModel {
    const frames = this.args.recording.pitch;
    const t = this.setup.thresholds;
    const t0 = frames[0]?.timeMs ?? 0;
    const duration = Math.max(1, (frames[frames.length - 1]?.timeMs ?? 0) - t0);
    const x = (timeMs: number) =>
      PAD_X + ((timeMs - t0) / duration) * (W - 2 * PAD_X);

    const logMin = Math.log(PITCH_MIN_HZ);
    const logMax = Math.log(PITCH_MAX_HZ);
    const pitchY = (hz: number) => {
      const clamped = Math.min(PITCH_MAX_HZ, Math.max(PITCH_MIN_HZ, hz));
      return (
        PITCH.top +
        PITCH.height * (1 - (Math.log(clamped) - logMin) / (logMax - logMin))
      );
    };
    const clarityY = (c: number) =>
      CLARITY.top + CLARITY.height * (1 - Math.min(1, Math.max(0, c)));
    const volumeMax = Math.max(this.report.peakRms, t.minRms * 3);
    const volumeY = (rms: number) =>
      VOLUME.top + VOLUME.height * (1 - Math.min(1, rms / volumeMax));

    const dots = frames
      .filter((f) => f.rawHz > 0)
      .map((f) => ({
        cx: fixed(x(f.timeMs)),
        cy: fixed(pitchY(f.rawHz)),
        voiced: judgeFrame(f, t).voiced,
      }));

    const run = this.report.contour.longestRun;
    const band = run
      ? {
          x: fixed(x(frames[run.start]!.timeMs)),
          width: fixed(
            Math.max(
              1,
              x(frames[run.end - 1]!.timeMs) - x(frames[run.start]!.timeMs),
            ),
          ),
        }
      : null;

    const line = (y: (f: (typeof frames)[number]) => number) =>
      frames.map((f) => `${fixed(x(f.timeMs))},${fixed(y(f))}`).join(' ');

    return {
      dots,
      band,
      clarityPoints: line((f) => clarityY(f.clarity)),
      clarityThresholdY: fixed(clarityY(t.minClarity)),
      volumePoints: line((f) => volumeY(f.rms)),
      volumeThresholdY: fixed(volumeY(t.minRms)),
      volumeMaxLabel: num(volumeMax),
      durationLabel: ms(duration),
    };
  }

  /** Saves everything needed to re-analyse this recording offline as JSON. */
  download = () => {
    const rec = this.args.recording;
    const data = {
      exportedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      target: rec.target
        ? {
            character: rec.target.character,
            pinyin: rec.target.pinyin,
            tone: rec.target.tone,
          }
        : null,
      durationMs: rec.durationMs,
      setup: rec.diagnostics,
      report: this.report,
      recognitions: rec.recognitions,
      evaluation: rec.evaluation,
      frames: rec.pitch,
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `recording-${rec.id}${rec.target ? `-${rec.target.pinyin}` : ''}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  <template>
    <div class="pitch-diagnostics" data-test-diagnostics>
      {{#if this.problems.length}}
        <ul class="issues" data-test-diagnostics-problems>
          {{#each this.problems as |issue|}}
            <li class="bad">{{issue.message}}</li>
          {{/each}}
        </ul>
      {{else}}
        <p class="ok" data-test-diagnostics-ok>No problems found in the pitch
          pipeline.</p>
      {{/if}}
      {{#if this.notes.length}}
        <ul class="issues notes">
          {{#each this.notes as |issue|}}
            <li>{{issue.message}}</li>
          {{/each}}
        </ul>
      {{/if}}

      <svg
        class="diagnostics-chart"
        viewBox={{this.viewBox}}
        width={{this.chartWidth}}
        height={{this.chartHeight}}
        role="img"
        aria-label="Per-check pitch, clarity and volume over time, with thresholds"
      >
        {{#if this.chart.band}}
          <rect
            class="run"
            x={{this.chart.band.x}}
            y={{this.bandY}}
            width={{this.chart.band.width}}
            height={{this.bandHeight}}
          />
        {{/if}}

        <text x={{this.labelX}} y={{this.pitchLabelY}} class="lane">pitch</text>
        {{#each this.chart.dots as |dot|}}
          <circle
            class={{if dot.voiced "voiced" "rejected"}}
            cx={{dot.cx}}
            cy={{dot.cy}}
            r="1.8"
          />
        {{/each}}

        <text
          x={{this.labelX}}
          y={{this.clarityLabelY}}
          class="lane"
        >clarity</text>
        <line
          class="threshold"
          x1={{this.leftX}}
          x2={{this.rightX}}
          y1={{this.chart.clarityThresholdY}}
          y2={{this.chart.clarityThresholdY}}
        />
        <polyline class="clarity" points={{this.chart.clarityPoints}} />

        <text
          x={{this.labelX}}
          y={{this.volumeLabelY}}
          class="lane"
        >volume</text>
        <line
          class="threshold"
          x1={{this.leftX}}
          x2={{this.rightX}}
          y1={{this.chart.volumeThresholdY}}
          y2={{this.chart.volumeThresholdY}}
        />
        <polyline class="volume" points={{this.chart.volumePoints}} />

        <text x={{this.leftX}} y={{this.axisY}} class="axis">0 ms</text>
        <text
          x={{this.rightX}}
          y={{this.axisY}}
          class="axis end"
        >{{this.chart.durationLabel}}</text>
      </svg>
      <p class="legend">
        Dots: pitchy's estimate per check (red = passed every threshold, grey =
        rejected; 50–550 Hz, log scale). Dashed lines: thresholds. Shaded: the
        longest voiced stretch, used as the syllable. Volume scale tops out at
        {{this.chart.volumeMaxLabel}}.
      </p>

      <dl class="diagnostics-facts">
        <dt>Checks</dt>
        <dd data-test-diagnostics-checks>
          {{this.report.frames}}
          over
          {{ms this.report.durationMs}}
          (about
          {{num this.report.framesPerSecond 0}}/s)
        </dd>
        <dt>Passed</dt>
        <dd>{{this.report.voiced}}</dd>
        <dt>Rejected</dt>
        <dd>
          too quiet
          {{this.report.tooQuiet}}
          · unclear
          {{this.report.unclear}}
          · out of range
          {{this.report.outOfRange}}
          <span class="muted">(a check can fail several)</span>
        </dd>
        <dt>Peaks</dt>
        <dd>
          volume
          {{num this.report.peakRms}}
          (min
          {{num this.setup.thresholds.minRms 4}}) · clarity when loud
          {{num this.report.peakClarityWhenLoud 2}}
          (min
          {{this.setup.thresholds.minClarity}})
        </dd>
        <dt>Volume threshold</dt>
        <dd data-test-diagnostics-threshold>
          {{#if this.noiseFloorText}}
            {{num this.setup.thresholds.minRms 4}}, from background noise
            {{this.noiseFloorText}}
          {{else}}
            {{num this.setup.thresholds.minRms 4}}
            (default: too short to measure the background noise)
          {{/if}}
        </dd>
        <dt>Syllable</dt>
        <dd data-test-diagnostics-contour>
          {{#if this.report.contour.longestRun}}
            longest stretch
            {{this.report.contour.longestRun.voicedFrames}}
            checks ({{ms this.report.longestRunMs}}) of
            {{this.report.contour.runCount}}
            · after cleaning
            {{this.report.contour.afterTrim}}
          {{else}}
            no voiced stretch
          {{/if}}
          {{#if (eq this.report.contour.failure null)}}
            <span class="ok">· usable</span>
          {{else}}
            <span class="bad">· {{this.report.contour.failure}}</span>
          {{/if}}
        </dd>
        <dt>Audio</dt>
        <dd>
          context
          {{this.setup.contextStateAtCreate}}
          →
          {{this.setup.contextStateAtTrackingStart}}
          ·
          {{this.setup.sampleRate}}
          Hz · window
          {{this.setup.windowSize}}
          · ready
          {{ms this.setup.startupMs}}
          after the click
          {{if
            this.setup.micReused
            "(microphone already open)"
            "(microphone opened)"
          }}
        </dd>
        <dt>Microphone</dt>
        <dd>
          {{if this.setup.micLabel this.setup.micLabel "unnamed"}}
          · auto gain
          {{yesNo this.setup.micSettings.autoGainControl}}
          · echo cancellation
          {{yesNo this.setup.micSettings.echoCancellation}}
          · noise suppression
          {{yesNo this.setup.micSettings.noiseSuppression}}
        </dd>
        <dt>Recognition</dt>
        <dd data-test-diagnostics-recognition>
          {{#each @recording.recognitions as |r|}}
            <span class="engine">{{engineName r}}:
              <span lang="zh-CN">{{engineSummary r}}</span></span>
          {{else}}
            no speech recogniser listened
          {{/each}}
        </dd>
      </dl>

      <button
        type="button"
        data-test-diagnostics-download
        {{on "click" this.download}}
      >Download data (JSON)</button>
    </div>
  </template>
}
