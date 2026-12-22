import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import {
  PitchTracker,
  type PitchFrame,
} from 'chinese-radicals-practice/utils/pitch-tracker';
import {
  startRecognition,
  type RecognitionResult,
  type RecognitionSession,
} from 'chinese-radicals-practice/utils/speech-recognition';

export interface Recording {
  id: number;
  createdAt: Date;
  durationMs: number;
  blob: Blob;
  /** Object URL for playback in an <audio> element. Revoked when the recording is removed. */
  audioUrl: string;
  pitch: PitchFrame[];
  /** `null` when the browser has no speech recognition. */
  recognition: RecognitionResult | null;
}

interface ActiveSession {
  stream: MediaStream;
  audioContext: AudioContext;
  mediaRecorder: MediaRecorder;
  chunks: Blob[];
  pitchTracker: PitchTracker;
  recognition: RecognitionSession | null;
  startedAt: number;
}

/**
 * Records from the microphone, keeping three things in parallel:
 * the raw audio (for playback), a pitch track (pitchy) and a speech
 * recognition transcript (Web Speech API, zh-CN).
 */
export default class VoiceRecorderService extends Service {
  @tracked isStarting = false;
  @tracked isRecording = false;
  @tracked error: string | null = null;
  @tracked recordings: Recording[] = [];

  #session: ActiveSession | null = null;
  #nextId = 1;

  get isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      !!navigator.mediaDevices?.getUserMedia &&
      typeof MediaRecorder !== 'undefined'
    );
  }

  async start(lang = 'zh-CN'): Promise<void> {
    if (this.#session || this.isStarting) return;
    if (!this.isSupported) {
      this.error = 'This browser cannot record audio.';
      return;
    }

    this.error = null;
    this.isStarting = true;
    let stream: MediaStream | null = null;
    let audioContext: AudioContext | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        // Processing like noise suppression distorts pitch, so turn it off.
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });

      audioContext = new AudioContext();
      const source = audioContext.createMediaStreamSource(stream);
      const pitchTracker = new PitchTracker(audioContext, source);

      const chunks: Blob[] = [];
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.addEventListener('dataavailable', (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      });

      mediaRecorder.start();
      pitchTracker.start();
      const recognition = startRecognition(lang);

      this.#session = {
        stream,
        audioContext,
        mediaRecorder,
        chunks,
        pitchTracker,
        recognition,
        startedAt: performance.now(),
      };
      this.isRecording = true;
    } catch (e) {
      this.error = `Could not start recording: ${e instanceof Error ? e.message : String(e)}`;
      stream?.getTracks().forEach((track) => track.stop());
      void audioContext?.close();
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
      const pitch = session.pitchTracker.stop();
      session.recognition?.stop();

      await recorderStopped;
      session.stream.getTracks().forEach((track) => track.stop());
      await session.audioContext.close();
      const recognition = session.recognition
        ? await session.recognition.result
        : null;

      const blob = new Blob(session.chunks, {
        type: session.mediaRecorder.mimeType,
      });
      const recording: Recording = {
        id: this.#nextId++,
        createdAt: new Date(),
        durationMs,
        blob,
        audioUrl: URL.createObjectURL(blob),
        pitch,
        recognition,
      };

      this.recordings = [recording, ...this.recordings];
      return recording;
    } catch (e) {
      this.error = `Could not finish recording: ${e instanceof Error ? e.message : String(e)}`;
      session.stream.getTracks().forEach((track) => track.stop());
      return null;
    } finally {
      this.isRecording = false;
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
      this.#session.stream.getTracks().forEach((track) => track.stop());
      void this.#session.audioContext.close();
      this.#session = null;
    }
    this.recordings.forEach((r) => URL.revokeObjectURL(r.audioUrl));
  }
}

declare module '@ember/service' {
  interface Registry {
    'voice-recorder': VoiceRecorderService;
  }
}
