import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { encodeWav } from "../src/sense/wav.ts";

const TARGET_RATE = 16_000;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function readAscii(view: DataView, offset: number, len: number): string {
  let s = "";
  for (let i = 0; i < len; i++) s += String.fromCharCode(view.getUint8(offset + i));
  return s;
}

/** Generate a mono sine tone at `freq` Hz, `duration` seconds, `sampleRate` Hz. */
function sineTone(freq: number, duration: number, sampleRate: number): Float32Array {
  const n = Math.round(duration * sampleRate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = Math.sin((2 * Math.PI * freq * i) / sampleRate);
  }
  return out;
}

/** Count zero-crossings (positive-going) in a DataView of 16-bit LE PCM samples. */
function countZeroCrossings(view: DataView, pcmOffset: number, numSamples: number): number {
  let crossings = 0;
  let prev = view.getInt16(pcmOffset, true);
  for (let i = 1; i < numSamples; i++) {
    const curr = view.getInt16(pcmOffset + i * 2, true);
    if (prev < 0 && curr >= 0) crossings++;
    prev = curr;
  }
  return crossings;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("encodeWav", () => {
  it("produces a valid RIFF/WAVE header", () => {
    const samples = new Float32Array(TARGET_RATE); // 1 s of silence at 16 kHz
    const wav = encodeWav(samples, TARGET_RATE);
    const view = new DataView(wav.buffer);

    assert.equal(readAscii(view, 0, 4), "RIFF");
    assert.equal(readAscii(view, 8, 4), "WAVE");
    assert.equal(readAscii(view, 12, 4), "fmt ");
    assert.equal(view.getUint32(16, true), 16, "fmt chunk size");
    assert.equal(view.getUint16(20, true), 1, "PCM audio format");
    assert.equal(view.getUint16(22, true), 1, "mono");
    assert.equal(view.getUint32(24, true), TARGET_RATE, "sample rate");
    assert.equal(view.getUint16(34, true), 16, "bits per sample");
    assert.equal(readAscii(view, 36, 4), "data");
  });

  it("produces the correct byte length for a 1 s 48 kHz input", () => {
    // 1 s at 48 kHz = 48000 samples → downsampled to 16000 samples
    const sourceSamples = new Float32Array(48_000);
    const wav = encodeWav(sourceSamples, 48_000);

    const expectedPcmSamples = 16_000;
    const expectedDataBytes = expectedPcmSamples * 2;        // 16-bit
    const expectedFileBytes  = 44 + expectedDataBytes;       // 44-byte header

    assert.equal(wav.byteLength, expectedFileBytes,
      `expected ${expectedFileBytes} bytes, got ${wav.byteLength}`);

    // Verify ChunkSize field (file size - 8)
    const view = new DataView(wav.buffer);
    assert.equal(view.getUint32(4, true), expectedFileBytes - 8, "ChunkSize field");
    // Verify data sub-chunk size field
    assert.equal(view.getUint32(40, true), expectedDataBytes, "data chunk size field");
  });

  it("preserves a 440 Hz tone through downsampling (zero-crossing count within 2 %)", () => {
    // 440 Hz at 48 kHz for 1 s → should become ~440 Hz at 16 kHz
    const freq = 440;
    const duration = 1;
    const srcRate = 48_000;

    const samples = sineTone(freq, duration, srcRate);
    const wav = encodeWav(samples, srcRate);
    const view = new DataView(wav.buffer);

    const numSamples = view.getUint32(40, true) / 2; // data bytes / 2 bytes per sample
    const crossings = countZeroCrossings(view, 44, numSamples);

    // Expected positive-going zero-crossings for 440 Hz over 1 s ≈ 440
    const expected = freq * duration;
    const tolerance = 0.02; // 2 %
    const lo = Math.floor(expected * (1 - tolerance));
    const hi = Math.ceil(expected * (1 + tolerance));

    assert.ok(
      crossings >= lo && crossings <= hi,
      `440 Hz tone: expected ${lo}–${hi} zero-crossings, got ${crossings}`
    );
  });
});
