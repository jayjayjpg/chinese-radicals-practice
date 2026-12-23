import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import config from 'chinese-radicals-practice/config/environment';

/**
 * Offline Mandarin speech recognition with SenseVoice-Small, run by the
 * sherpa-onnx WebAssembly build in a Web Worker
 * (public/workers/sense-voice-worker.js). Works in every browser with Web
 * Workers and WebAssembly, and audio never leaves the device.
 *
 * The model is a large one-time download, so it is opt-in: `load()` starts
 * it, and the choice is remembered so later visits load it automatically
 * (from the browser cache).
 */

export type OfflineRecognizerStatus =
  'unsupported' | 'idle' | 'loading' | 'ready' | 'error';

export interface OfflineRecognition {
  text: string;
  tokens: string[];
  decodeMs: number;
}

/** Approximate one-time download, for the opt-in prompt. */
export const DOWNLOAD_SIZE_MB = 255;

const OPT_IN_KEY = 'sense-voice-enabled';
/** Recognising one short recording takes well under a second. */
const RECOGNIZE_TIMEOUT_MS = 15_000;

type WorkerMessage =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; initMs: number }
  | {
      type: 'result';
      id: number;
      text: string;
      tokens: string[];
      lang: string;
      decodeMs: number;
    }
  | { type: 'error'; id?: number; message: string };

interface Pending {
  resolve: (result: OfflineRecognition) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

function readOptIn(): boolean {
  try {
    return localStorage.getItem(OPT_IN_KEY) === '1';
  } catch {
    return false;
  }
}

function writeOptIn(enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(OPT_IN_KEY, '1');
    else localStorage.removeItem(OPT_IN_KEY);
  } catch {
    // Storage unavailable: the choice just isn't remembered.
  }
}

export default class OfflineRecognizerService extends Service {
  @tracked status: OfflineRecognizerStatus = this.isSupported
    ? 'idle'
    : 'unsupported';
  @tracked loadedBytes = 0;
  @tracked totalBytes = 0;
  @tracked error: string | null = null;

  /** Where the model files are served (see vite.config.mjs). */
  baseUrl = `${config.rootURL}sherpa-onnx/`;
  workerUrl = `${config.rootURL}workers/sense-voice-worker.js`;
  /** Replaceable in tests. */
  createWorker: (url: string) => Worker = (url) => new Worker(url);

  #worker: Worker | null = null;
  #pending = new Map<number, Pending>();
  #nextId = 1;
  #loaded: Promise<void> | null = null;
  #resolveLoaded: (() => void) | null = null;
  #rejectLoaded: ((error: Error) => void) | null = null;

  get isSupported(): boolean {
    return typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined';
  }

  /** Download progress from 0 to 1, or 0 while the size is unknown. */
  get progress(): number {
    return this.totalBytes ? this.loadedBytes / this.totalBytes : 0;
  }

  /** Whether the user turned offline recognition on during an earlier visit. */
  get wasEnabled(): boolean {
    return readOptIn();
  }

  /** Starts loading if the user opted in before. */
  loadIfEnabled(): void {
    if (this.status === 'idle' && this.wasEnabled) void this.load();
  }

  /** Downloads (or loads from cache) and starts the recognizer. */
  load(): Promise<void> {
    if (!this.isSupported) {
      return Promise.reject(
        new Error('This browser has no Web Workers or WebAssembly.'),
      );
    }
    if (this.#loaded && this.status !== 'error') return this.#loaded;

    this.#terminate();
    writeOptIn(true);
    this.status = 'loading';
    this.error = null;
    this.loadedBytes = 0;
    this.totalBytes = 0;
    this.#loaded = new Promise<void>((resolve, reject) => {
      this.#resolveLoaded = resolve;
      this.#rejectLoaded = reject;
    });
    // Callers that ignore the promise should not see unhandled rejections;
    // the failure is shown through `status` and `error`.
    this.#loaded.catch(() => {});

    try {
      const worker = this.createWorker(this.workerUrl);
      this.#worker = worker;
      worker.onmessage = (event: MessageEvent<WorkerMessage>) =>
        this.#onMessage(event.data);
      worker.onerror = (event: ErrorEvent) => {
        event.preventDefault?.();
        this.#fail(
          `Could not start the offline recognizer${event.message ? `: ${event.message}` : '.'}`,
        );
      };
      worker.postMessage({ type: 'init', baseUrl: this.baseUrl });
    } catch (e) {
      this.#fail(e instanceof Error ? e.message : String(e));
    }
    return this.#loaded;
  }

  /** Turns offline recognition off and forgets the opt-in. */
  disable(): void {
    writeOptIn(false);
    this.#terminate();
    this.#loaded = null;
    this.error = null;
    this.status = this.isSupported ? 'idle' : 'unsupported';
  }

  /** Recognises mono samples. Rejects unless the recognizer is ready. */
  recognize(
    samples: Float32Array<ArrayBuffer>,
    sampleRate: number,
  ): Promise<OfflineRecognition> {
    const worker = this.#worker;
    if (this.status !== 'ready' || !worker) {
      return Promise.reject(new Error('The offline recognizer is not ready.'));
    }
    const id = this.#nextId++;
    return new Promise<OfflineRecognition>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error('The offline recognizer took too long.'));
      }, RECOGNIZE_TIMEOUT_MS);
      this.#pending.set(id, { resolve, reject, timer });
      // Transfer the buffer instead of copying it.
      worker.postMessage({ type: 'recognize', id, sampleRate, samples }, [
        samples.buffer,
      ]);
    });
  }

  willDestroy(): void {
    super.willDestroy();
    this.#terminate();
  }

  #onMessage(message: WorkerMessage): void {
    switch (message.type) {
      case 'progress':
        this.loadedBytes = message.loaded;
        this.totalBytes = message.total;
        break;
      case 'ready':
        this.status = 'ready';
        this.#resolveLoaded?.();
        break;
      case 'result': {
        const pending = this.#settle(message.id);
        pending?.resolve({
          text: message.text,
          tokens: message.tokens,
          decodeMs: message.decodeMs,
        });
        break;
      }
      case 'error':
        if (message.id === undefined) this.#fail(message.message);
        else this.#settle(message.id)?.reject(new Error(message.message));
        break;
    }
  }

  #settle(id: number): Pending | undefined {
    const pending = this.#pending.get(id);
    if (pending) {
      clearTimeout(pending.timer);
      this.#pending.delete(id);
    }
    return pending;
  }

  #fail(message: string): void {
    this.status = 'error';
    this.error = message;
    this.#rejectLoaded?.(new Error(message));
    this.#terminate();
  }

  #terminate(): void {
    this.#worker?.terminate();
    this.#worker = null;
    for (const [id, pending] of this.#pending) {
      clearTimeout(pending.timer);
      pending.reject(new Error('The offline recognizer was stopped.'));
      this.#pending.delete(id);
    }
  }
}

declare module '@ember/service' {
  interface Registry {
    'offline-recognizer': OfflineRecognizerService;
  }
}
