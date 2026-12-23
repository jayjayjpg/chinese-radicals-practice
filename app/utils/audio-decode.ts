/** Sample rate SenseVoice (and most speech recognition models) expects. */
export const RECOGNIZER_SAMPLE_RATE = 16_000;

/**
 * Decodes a recording (WebM/Opus in Chrome and Firefox, MP4/AAC in Safari)
 * into mono samples at `sampleRate`. The browser does the resampling:
 * decodeAudioData converts to the sample rate of the context it runs on.
 */
export async function decodeToMono(
  blob: Blob,
  sampleRate = RECOGNIZER_SAMPLE_RATE,
): Promise<Float32Array<ArrayBuffer>> {
  const encoded = await blob.arrayBuffer();
  const context = new OfflineAudioContext(1, 1, sampleRate);
  const buffer = await context.decodeAudioData(encoded);

  if (buffer.numberOfChannels === 1) {
    return new Float32Array(buffer.getChannelData(0));
  }
  const mono = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c);
    for (let i = 0; i < mono.length; i++) {
      mono[i]! += channel[i]! / buffer.numberOfChannels;
    }
  }
  return mono;
}
