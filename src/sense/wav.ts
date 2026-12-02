// WAV encoder: downsample Float32 PCM to 16 kHz mono, write a standard RIFF
// PCM WAV (16-bit little-endian). Used to build the clip sent to the Spirit Box.

const TARGET_RATE = 16_000;

/** Encode a mono Float32Array at `sourceSampleRate` to a 16 kHz 16-bit WAV.
 *  Downsampling uses linear interpolation; upsampling is not expected but works.
 */
export function encodeWav(samples: Float32Array, sourceSampleRate: number): Uint8Array {
  const resampled = resample(samples, sourceSampleRate, TARGET_RATE);
  return buildWav(resampled, TARGET_RATE);
}

// ---------------------------------------------------------------------------
// Linear-interpolation resampler
// ---------------------------------------------------------------------------

function resample(input: Float32Array, fromRate: number, toRate: number): Int16Array {
  if (fromRate === toRate) return toInt16(input);

  const ratio = fromRate / toRate;
  const outLen = Math.floor(input.length / ratio);
  const out = new Int16Array(outLen);

  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const lo = Math.floor(pos);
    const hi = Math.min(lo + 1, input.length - 1);
    const frac = pos - lo;
    const sample = (input[lo]! * (1 - frac) + input[hi]! * frac);
    out[i] = clampInt16(sample);
  }
  return out;
}

function toInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    out[i] = clampInt16(input[i]!);
  }
  return out;
}

function clampInt16(x: number): number {
  const v = Math.round(x * 32767);
  return Math.max(-32768, Math.min(32767, v));
}

// ---------------------------------------------------------------------------
// RIFF/WAV header writer
// ---------------------------------------------------------------------------

function buildWav(pcm: Int16Array, sampleRate: number): Uint8Array {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const dataSize = pcm.length * 2; // 2 bytes per sample
  const fileSize = 36 + dataSize;  // 36 = header size before 'data' chunk content

  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);

  // RIFF chunk descriptor
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, fileSize, true);        // ChunkSize = file size - 8
  writeAscii(view, 8, "WAVE");

  // fmt sub-chunk
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);             // Subchunk1Size: 16 for PCM
  view.setUint16(20, 1, true);              // AudioFormat: 1 = PCM
  view.setUint16(22, numChannels, true);    // NumChannels
  view.setUint32(24, sampleRate, true);     // SampleRate
  view.setUint32(28, byteRate, true);       // ByteRate
  view.setUint16(32, blockAlign, true);     // BlockAlign
  view.setUint16(34, bitsPerSample, true);  // BitsPerSample

  // data sub-chunk
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);       // Subchunk2Size

  // PCM samples
  for (let i = 0; i < pcm.length; i++) {
    view.setInt16(44 + i * 2, pcm[i]!, true);
  }

  return new Uint8Array(buf);
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}
