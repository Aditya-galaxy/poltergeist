import { clamp } from "./fft.ts";
import type { Finding } from "./types.ts";

// median and stddev on plain number arrays, local to avoid import cycles
function medianArr(arr: number[]): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function stddevArr(arr: number[]): number {
  if (arr.length === 0) return 0;
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const variance = arr.reduce((a, b) => a + (b - mean) ** 2, 0) / arr.length;
  return Math.sqrt(variance);
}

/** Detects a repeating drip: sharp transient clicks at a steady rhythm (0.3–4 s intervals).
 *
 *  1. Compute RMS energy in non-overlapping 10 ms frames.
 *  2. Threshold = median(rms) × 3.16 (≈ 10 dB amplitude rise).
 *  3. Peak-pick with 100 ms lockout to avoid re-triggering on the same click.
 *  4. Require ≥ 4 clicks, median interval 0.3–4.0 s, jitter ≤ 15 %.
 */
export function detectDrip(samples: Float32Array, sampleRate: number): Finding {
  if (samples.length === 0) {
    return { kind: "drip", detected: false, confidence: 0, evidence: "" };
  }

  const frameSamples = Math.round(sampleRate * 0.01); // 10 ms
  if (frameSamples < 1) {
    return { kind: "drip", detected: false, confidence: 0, evidence: "" };
  }

  const frameCount = Math.floor(samples.length / frameSamples);
  if (frameCount < 1) {
    return { kind: "drip", detected: false, confidence: 0, evidence: "" };
  }

  // Compute RMS per frame
  const rms: number[] = new Array(frameCount) as number[];
  for (let f = 0; f < frameCount; f++) {
    const start = f * frameSamples;
    let sum = 0;
    for (let i = start; i < start + frameSamples; i++) {
      sum += samples[i] * samples[i];
    }
    rms[f] = Math.sqrt(sum / frameSamples);
  }

  const threshold = medianArr(rms) * 3.16;

  // Peak-pick with 100 ms lockout
  const lockoutFrames = Math.round(0.1 / 0.01); // 10 frames
  const clickTimes: number[] = [];
  let lastTrigger = -lockoutFrames;

  for (let f = 0; f < frameCount; f++) {
    if (rms[f] > threshold && f - lastTrigger >= lockoutFrames) {
      clickTimes.push(f * 0.01); // seconds
      lastTrigger = f;
    }
  }

  if (clickTimes.length < 4) {
    return { kind: "drip", detected: false, confidence: 0, evidence: "" };
  }

  // Inter-click intervals
  const intervals: number[] = [];
  for (let i = 1; i < clickTimes.length; i++) {
    intervals.push(clickTimes[i] - clickTimes[i - 1]);
  }

  const medianInterval = medianArr(intervals);

  if (medianInterval < 0.3 || medianInterval > 4.0) {
    return { kind: "drip", detected: false, confidence: 0, evidence: "" };
  }

  const jitter = medianInterval > 0 ? stddevArr(intervals) / medianInterval : 1;

  if (jitter > 0.15) {
    return { kind: "drip", detected: false, confidence: 0, evidence: "" };
  }

  const confidence = clamp(
    ((0.15 - jitter) / 0.15) * 0.7 + (Math.min(clickTimes.length, 10) / 10) * 0.3,
    0,
    1,
  );

  const evidence =
    `~${medianInterval.toFixed(2)} s between drips, ${clickTimes.length} clicks found`;

  return { kind: "drip", detected: true, confidence, evidence };
}
