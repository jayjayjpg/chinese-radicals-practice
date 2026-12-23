/* global importScripts */
/**
 * Runs SenseVoice speech recognition (sherpa-onnx WebAssembly build) off the
 * main thread. A classic worker, because the emscripten build is loaded with
 * importScripts.
 *
 * Messages in:
 *   { type: 'init', baseUrl }                      load the runtime and model
 *   { type: 'recognize', id, sampleRate, samples } samples: Float32Array, mono
 * Messages out:
 *   { type: 'progress', loaded, total }            model download progress (bytes)
 *   { type: 'ready', initMs }
 *   { type: 'result', id, text, tokens, lang, decodeMs }
 *   { type: 'error', id?, message }                without id: loading failed
 */
let recognizer = null;
let lastPercent = -1;

const post = (message) => self.postMessage(message);
const errorText = (e) => (e && e.message) || String(e);

self.onmessage = (event) => {
  const message = event.data;
  if (message.type === 'init') init(message.baseUrl);
  else if (message.type === 'recognize') recognize(message);
};

function init(baseUrl) {
  if (self.Module) return;
  self.Module = {
    locateFile: (path) => baseUrl + path,
    setStatus(status) {
      const m = /\((\d+)\/(\d+)\)/.exec(status);
      if (!m) return;
      const loaded = Number(m[1]);
      const total = Number(m[2]);
      // The loader reports every network chunk (thousands of times); pass on
      // whole percents only.
      const percent = Math.floor((loaded / total) * 100);
      if (percent === lastPercent) return;
      lastPercent = percent;
      post({ type: 'progress', loaded, total });
    },
    print() {},
    printErr() {},
    onAbort(what) {
      post({
        type: 'error',
        message: `The offline recognizer stopped: ${errorText(what)}`,
      });
    },
    onRuntimeInitialized() {
      try {
        const t0 = performance.now();
        const OfflineRecognizer =
          self[Symbol.for('sherpaOnnx.OfflineRecognizer')];
        recognizer = new OfflineRecognizer(
          {
            modelConfig: {
              senseVoice: {
                model: './sense-voice.onnx',
                // Mandarin only; inverse text normalisation is for numbers
                // and dates, irrelevant for single syllables.
                language: 'zh',
                useInverseTextNormalization: 0,
              },
              tokens: './tokens.txt',
              numThreads: 1,
              debug: 0,
            },
          },
          self.Module,
        );
        post({ type: 'ready', initMs: performance.now() - t0 });
      } catch (e) {
        post({
          type: 'error',
          message: `Could not start the offline recognizer: ${errorText(e)}`,
        });
      }
    },
  };

  try {
    importScripts(
      baseUrl + 'sherpa-onnx-online-stream.js',
      baseUrl + 'sherpa-onnx-asr.js',
      baseUrl + 'sherpa-onnx-wasm-main-vad-asr.js',
    );
  } catch (e) {
    post({
      type: 'error',
      message: `Could not load the offline recognizer files: ${errorText(e)}`,
    });
  }
}

function recognize({ id, sampleRate, samples }) {
  if (!recognizer) {
    post({
      type: 'error',
      id,
      message: 'The offline recognizer is not ready.',
    });
    return;
  }
  let stream = null;
  try {
    const t0 = performance.now();
    stream = recognizer.createStream();
    stream.acceptWaveform(sampleRate, samples);
    recognizer.decode(stream);
    const result = recognizer.getResult(stream);
    post({
      type: 'result',
      id,
      text: result.text || '',
      tokens: result.tokens || [],
      lang: result.lang || '',
      decodeMs: performance.now() - t0,
    });
  } catch (e) {
    post({ type: 'error', id, message: errorText(e) });
  } finally {
    if (stream) stream.free();
  }
}
