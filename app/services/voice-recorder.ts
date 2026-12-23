import Service, { service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import {
  applyThresholds,
  PitchTracker,
  type PitchFrame,
  type PitchThresholds,
} from 'chinese-radicals-practice/utils/pitch-tracker';
import { chooseThresholds } from 'chinese-radicals-practice/utils/voicing';
import {
  OFFLINE_RECOGNITION_FAILED,
  startRecognition,
  type RecognitionResult,
  type RecognitionSession,
} from 'chinese-radicals-practice/utils/speech-recognition';
import {
  decodeToMono,
  RECOGNIZER_SAMPLE_RATE,
} from 'chinese-radicals-practice/utils/audio-decode';
import type OfflineRecognizerService from 'chinese-radicals-practice/services/offline-recognizer';
import type { Radical } from 'chinese-radicals-practice/data/radicals';
import {
  evaluatePronunciation,
  type EngineRecognition,
  type Evaluation,
} from 'chinese-radicals-practice/utils/pronunciation';
import {
  addSpeakerSample,
  speakerReferenceHz,
} from 'chinese-radicals-practice/utils/speaker-pitch';

/** How long to wait for a paused audio context to resume before tracking anyway. */
const RESUME_TIMEOUT_MS = 1000;

/** How the audio pipeline was set up for one recording, for the debug view. */
export interface RecordingDiagnostics {
  /** Audio context state at the click (when created, or when reused). */
  contextStateAtCreate: AudioContextState;
  /** Audio context state when pitch tracking began. Anything but "running" means silent frames. */
  contextStateAtTrackingStart: AudioContextState;
  sampleRate: number;
  /** Milliseconds from the click until pitch tracking began (mic permission, device start-up). */
  startupMs: number;
  /** Whether the microphone was still open from an earlier recording (so no start-up wait). */
  micReused: boolean;
  /** The microphone's label, as the browser reports it. */
  micLabel: string;
  /** What the browser actually applied, which can differ from what was asked for. */
  micSettings: Pick<
    MediaTrackSettings,
    | 'autoGainControl'
    | 'echoCancellation'
    | 'noiseSuppression'
    | 'sampleRate'
    | 'channelCount'
  >;
  /** The thresholds this recording was judged with (volume adapted to its noise). */
  thresholds: PitchThresholds;
  /** Background noise measured in this recording, or `null` if too short to tell. */
  noiseFloor: number | null;
  windowSize: number;
}

export interface Recording {
  id: number;
  createdAt: Date;
  durationMs: number;
  blob: Blob;
  /** Object URL for playback in an <audio> element. Revoked when the recording is removed. */
  audioUrl: string;
  pitch: PitchFrame[];
  /**
   * What each speech recogniser heard, in order of preference: SenseVoice
   * (when its model is loaded), then the browser's Web Speech API (when it
   * has one). Empty when neither could listen.
   */
  recognitions: EngineRecognition[];
  /** The radical selected when recording started, if any. */
  target: Radical | null;
  /** Pronunciation check against `target`; `null` without a target. */
  evaluation: Evaluation | null;
  diagnostics: RecordingDiagnostics;
}

/** A microphone kept open between recordings. */
interface OpenMic {
  stream: MediaStream;
  audioContext: AudioContext;
  source: MediaStreamAudioSourceNode;
}

interface ActiveSession {
  mediaRecorder: MediaRecorder;
  chunks: Blob[];
  pitchTracker: PitchTracker;
  recognition: RecognitionSession | null;
  target: Radical | null;
  startedAt: number;
  diagnostics: Omit<RecordingDiagnostics, 'thresholds' | 'noiseFloor'>;
}

const timeout = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Records from the microphone, keeping three things in parallel:
 * the raw audio (for playback), a pitch track (pitchy) and a speech
 * recognition transcript (Web Speech API, zh-CN). When the offline
 * recognizer is loaded, the finished audio is also transcribed on the
 * device with SenseVoice, which works in every browser.
 * When started with a target radical, the recording is checked against it.
 *
 * Opening a microphone can take seconds, so it stays open between
 * recordings and is released after `micIdleReleaseMs` without recording,
 * when the tab is hidden, or on request.
 */
export default class VoiceRecorderService extends Service {
  @service('offline-recognizer') declare offline: OfflineRecognizerService;

  @tracked isStarting = false;
  @tracked isRecording = false;
  @tracked error: string | null = null;
  @tracked recordings: Recording[] = [];
  /** True while the microphone is open (recording, or waiting for the next one). */
  @tracked micOpen = false;

  /** How long the microphone stays open after a recording. */
  micIdleReleaseMs = 30_000;
  /** Turns a recording into mono samples for the offline recognizer. Replaceable in tests. */
  decodeAudio: (
    blob: Blob,
    sampleRate: number,
  ) => Promise<Float32Array<ArrayBuffer>> = decodeToMono;

  #mic: OpenMic | null = null;
  #session: ActiveSession | null = null;
  #releaseTimer: ReturnType<typeof setTimeout> | null = null;
  #nextId = 1;

  get isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      !!navigator.mediaDevices?.getUserMedia &&
      typeof MediaRecorder !== 'undefined'
    );
  }

  async start(target: Radical | null = null, lang = 'zh-CN'): Promise<void> {
    if (this.#session || this.isStarting) return;
    if (!this.isSupported) {
      this.error = 'This browser cannot record audio.';
      return;
    }

    this.error = null;
    this.isStarting = true;
    this.#cancelRelease();
    const clickedAt = performance.now();

    try {
      const reusable = this.#liveMic();
      let mic: OpenMic;
      let contextStateAtCreate: AudioContextState;
      if (reusable) {
        mic = reusable;
        contextStateAtCreate = mic.audioContext.state;
        if (mic.audioContext.state !== 'running') {
          // Still inside the click, so the browser allows resuming.
          await Promise.race([
            mic.audioContext.resume().catch(() => {}),
            timeout(RESUME_TIMEOUT_MS),
          ]);
        }
      } else {
        ({ mic, contextStateAtCreate } = await this.#openMic());
      }

      const pitchTracker = new PitchTracker(mic.audioContext, mic.source);
      const chunks: Blob[] = [];
      const mediaRecorder = new MediaRecorder(mic.stream);
      mediaRecorder.addEventListener('dataavailable', (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      });

      mediaRecorder.start();
      pitchTracker.start();
      const recognition = startRecognition(lang);
      const startedAt = performance.now();

      const track = mic.stream.getAudioTracks()[0];
      const settings = track?.getSettings() ?? {};

      this.#session = {
        mediaRecorder,
        chunks,
        pitchTracker,
        recognition,
        target,
        startedAt,
        diagnostics: {
          contextStateAtCreate,
          contextStateAtTrackingStart: mic.audioContext.state,
          sampleRate: mic.audioContext.sampleRate,
          startupMs: startedAt - clickedAt,
          micReused: reusable !== null,
          micLabel: track?.label ?? '',
          micSettings: {
            autoGainControl: settings.autoGainControl,
            echoCancellation: settings.echoCancellation,
            noiseSuppression: settings.noiseSuppression,
            sampleRate: settings.sampleRate,
            channelCount: settings.channelCount,
          },
          windowSize: pitchTracker.windowSize,
        },
      };
      this.isRecording = true;
    } catch (e) {
      this.error = `Could not start recording: ${e instanceof Error ? e.message : String(e)}`;
      this.releaseMicrophone();
    } finally {
      this.isStarting = false;
    }
  }

  async stop(): Promise<Recording | null> {
    const session = this.#session;
    if (!session) return null;
    this.#session = null;

    const durationMs = performance.now() - session.startedAt;
    const recorderStopped = new Promise<void>((resolve) =>
      session.mediaRecorder.addEventListener('stop', () => resolve(), {
        once: true,
      }),
    );

    try {
      session.mediaRecorder.stop();
      const raw = session.pitchTracker.stop();
      session.recognition?.stop();

      await recorderStopped;
      this.#scheduleRelease();
      const blob = new Blob(session.chunks, {
        type: session.mediaRecorder.mimeType,
      });

      // Both recognisers listen to the same recording, in parallel.
      const [offline, online] = await Promise.all([
        this.#recognizeOffline(blob),
        this.#webSpeechResult(session.recognition),
      ]);
      const recognitions = [offline, online].filter(
        (r): r is EngineRecognition => r !== null,
      );

      // Judge voicing with a volume threshold adapted to this recording's noise.
      const { thresholds, noiseFloor } = chooseThresholds(raw);
      const pitch = applyThresholds(raw, thresholds);

      // Evaluate against the speaker's usual pitch *before* adding this
      // recording to it, then remember this recording's pitch.
      const evaluation = session.target
        ? evaluatePronunciation(
            session.target,
            recognitions,
            pitch,
            speakerReferenceHz(),
          )
        : null;
      if (evaluation?.tone.medianHz) addSpeakerSample(evaluation.tone.medianHz);

      const recording: Recording = {
        id: this.#nextId++,
        createdAt: new Date(),
        durationMs,
        blob,
        audioUrl: URL.createObjectURL(blob),
        pitch,
        recognitions,
        target: session.target,
        evaluation,
        diagnostics: { ...session.diagnostics, thresholds, noiseFloor },
      };

      this.recordings = [recording, ...this.recordings];
      return recording;
    } catch (e) {
      this.error = `Could not finish recording: ${e instanceof Error ? e.message : String(e)}`;
      this.releaseMicrophone();
      return null;
    } finally {
      this.isRecording = false;
    }
  }

  /** Closes the microphone now. Does nothing while recording. */
  releaseMicrophone(): void {
    if (this.#session) return;
    this.#cancelRelease();
    const mic = this.#mic;
    this.#mic = null;
    this.micOpen = false;
    document.removeEventListener('visibilitychange', this.#onVisibilityChange);
    if (mic) {
      mic.stream.getTracks().forEach((track) => track.stop());
      void mic.audioContext.close().catch(() => {});
    }
  }

  remove(recording: Recording): void {
    URL.revokeObjectURL(recording.audioUrl);
    this.recordings = this.recordings.filter((r) => r !== recording);
  }

  willDestroy(): void {
    super.willDestroy();
    if (this.#session) {
      this.#session.pitchTracker.stop();
      this.#session.recognition?.stop();
      if (this.#session.mediaRecorder.state !== 'inactive') {
        this.#session.mediaRecorder.stop();
      }
      this.#session = null;
    }
    this.releaseMicrophone();
    this.recordings.forEach((r) => URL.revokeObjectURL(r.audioUrl));
  }

  async #webSpeechResult(
    session: RecognitionSession | null,
  ): Promise<EngineRecognition | null> {
    if (!session) return null;
    return { engine: 'web-speech', result: await session.result };
  }

  /** Transcribes the recording with SenseVoice, if its model is loaded. */
  async #recognizeOffline(blob: Blob): Promise<EngineRecognition | null> {
    if (this.offline.status !== 'ready') return null;
    const startedAt = performance.now();
    let result: RecognitionResult;
    try {
      const samples = await this.decodeAudio(blob, RECOGNIZER_SAMPLE_RATE);
      const { text } = await this.offline.recognize(
        samples,
        RECOGNIZER_SAMPLE_RATE,
      );
      const transcript = text.trim();
      result = {
        results: transcript ? [[transcript]] : [],
        bestTranscript: transcript,
      };
    } catch (e) {
      console.warn('Offline speech recognition failed:', e);
      result = {
        results: [],
        bestTranscript: '',
        error: OFFLINE_RECOGNITION_FAILED,
      };
    }
    return {
      engine: 'sense-voice',
      result,
      durationMs: performance.now() - startedAt,
    };
  }

  /** The open microphone, if its track is still live and its context usable. */
  #liveMic(): OpenMic | null {
    const mic = this.#mic;
    if (!mic) return null;
    const live = mic.stream
      .getAudioTracks()
      .some((track) => track.readyState === 'live');
    if (live && mic.audioContext.state !== 'closed') return mic;
    this.releaseMicrophone();
    return null;
  }

  /**
   * Opens the microphone. Must be called synchronously from the click:
   * the audio context is created and resumed *before* the first await,
   * while the click still counts as a user gesture. Browsers keep audio
   * contexts created later (e.g. after waiting for mic permission) paused,
   * and a paused context feeds the pitch tracker silence.
   */
  async #openMic(): Promise<{
    mic: OpenMic;
    contextStateAtCreate: AudioContextState;
  }> {
    const audioContext = new AudioContext();
    const contextStateAtCreate = audioContext.state;
    const resumed = audioContext.resume().catch(() => {});

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          // Echo cancellation and noise suppression filter the signal and can
          // distort pitch, so they stay off. Automatic gain only changes
          // loudness, which helps quiet microphones.
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: true,
        },
      });
      await Promise.race([resumed, timeout(RESUME_TIMEOUT_MS)]);
      const source = audioContext.createMediaStreamSource(stream);

      const mic = { stream, audioContext, source };
      this.#mic = mic;
      this.micOpen = true;
      document.addEventListener('visibilitychange', this.#onVisibilityChange);
      for (const track of stream.getAudioTracks()) {
        // E.g. the device was unplugged.
        track.addEventListener('ended', () => {
          if (this.#mic === mic) this.releaseMicrophone();
        });
      }
      return { mic, contextStateAtCreate };
    } catch (e) {
      stream?.getTracks().forEach((track) => track.stop());
      void audioContext.close().catch(() => {});
      throw e;
    }
  }

  #onVisibilityChange = () => {
    if (document.hidden) this.releaseMicrophone();
  };

  #scheduleRelease(): void {
    this.#cancelRelease();
    this.#releaseTimer = setTimeout(
      () => this.releaseMicrophone(),
      this.micIdleReleaseMs,
    );
  }

  #cancelRelease(): void {
    if (this.#releaseTimer !== null) clearTimeout(this.#releaseTimer);
    this.#releaseTimer = null;
  }
}

declare module '@ember/service' {
  interface Registry {
    'voice-recorder': VoiceRecorderService;
  }
}
