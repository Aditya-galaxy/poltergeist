import { magnitudeSpectrum, median, clamp } from "./fft.ts";
import type { Finding } from "./types.ts";

// Hann window coherent gain = 0.5 (sum of window / N).
// For a one-sided real FFT, the amplitude of a tone at bin k is:
//   |X[k]| / N  =  A * Hann_CG  =  A * 0.5
// so the true amplitude is  A = (|X[k]| / N) / 0.5  = 2 * 10^(peakDb/20).
// We also multiply by 2 for the one-sided (positive-frequency only) spectrum,
// giving a total Hann correction factor of 4.
// Using this factor makes the detected ampPercent match the true signal amplitude.
const HANN_CORRECTION = 4;

/** Detects light flicker: a periodic brightness oscillation (2–15 Hz) in a camera feed.
 *
 *  Steps:
 *  1. Darkness guard: reject if mean brightness < 5.
 *  2. Detrend: subtract mean.
 *  3. Resample timestamps → uniform 100 Hz grid via linear interpolation.
 *  4. FFT with sampleRate=100; search 2–min(15, fps/2−1) Hz.
 *  5. Peak must be ≥ 6 dB above noise floor and ≥ 5 % amplitude relative to mean.
 *  6. Mains alias check: halve confidence if peak is within 0.5 Hz of an alias
 *     of 100 Hz or 120 Hz at the camera fps.
 */
export function detectFlicker(
  brightness: Float32Array,
  timestamps: Float32Array,
  fps: number,
): Finding {
  if (brightness.length < 2 || timestamps.length < 2) {
    return { kind: "flicker", detected: false, confidence: 0, evidence: "" };
  }

  const mean =
    brightness.reduce((acc, v) => acc + v, 0) / brightness.length;

  // Darkness guard
  if (mean < 5) {
    return { kind: "flicker", detected: false, confidence: 0, evidence: "" };
  }

  // Resample to uniform 100 Hz grid
  const resampleRate = 100;
  const tStart = timestamps[0];
  const tEnd = timestamps[timestamps.length - 1];
  const duration = tEnd - tStart;

  if (duration <= 0) {
    return { kind: "flicker", detected: false, confidence: 0, evidence: "" };
  }

  const resampledLength = Math.max(2, Math.floor(duration * resampleRate));
  const resampled = new Float32Array(resampledLength);

  for (let i = 0; i < resampledLength; i++) {
    const t = tStart + (i / resampledLength) * duration;
    const idx = findInterpolationIndex(timestamps, t);
    if (idx < 0) {
      resampled[i] = brightness[0] - mean;
    } else if (idx >= timestamps.length - 1) {
      resampled[i] = brightness[timestamps.length - 1] - mean;
    } else {
      const t0 = timestamps[idx];
      const t1 = timestamps[idx + 1];
      const frac = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
      const v = brightness[idx] + frac * (brightness[idx + 1] - brightness[idx]);
      resampled[i] = v - mean; // detrend (subtract mean)
    }
  }

  const { magnitudes, binHz } = magnitudeSpectrum(resampled, resampleRate);

  if (magnitudes.length === 0 || binHz === 0) {
    return { kind: "flicker", detected: false, confidence: 0, evidence: "" };
  }

  // Search band: 2 Hz up to min(15, fps/2 − 1) Hz
  const maxSearchHz = Math.min(15, fps / 2 - 1);
  if (maxSearchHz < 2) {
    return { kind: "flicker", detected: false, confidence: 0, evidence: "" };
  }

  const loBin = Math.max(1, Math.round(2 / binHz));
  const hiBin = Math.min(Math.round(maxSearchHz / binHz), magnitudes.length - 1);

  if (loBin > hiBin) {
    return { kind: "flicker", detected: false, confidence: 0, evidence: "" };
  }

  // Find peak in search band
  let peakBin = loBin;
  let peakDb = magnitudes[loBin];
  for (let k = loBin + 1; k <= hiBin; k++) {
    if (magnitudes[k] > peakDb) {
      peakDb = magnitudes[k];
      peakBin = k;
    }
  }

  const subRange = magnitudes.slice(loBin, hiBin + 1);
  const noiseFloor = median(subRange);

  if (peakDb - noiseFloor < 6) {
    return { kind: "flicker", detected: false, confidence: 0, evidence: "" };
  }

  // Amplitude: apply Hann correction factor so the percentage reflects the true signal level.
  // 10^(peakDb/20) gives |X[k]|/N; multiply by HANN_CORRECTION (4) to recover the
  // original sine amplitude.
  const ampLinear = HANN_CORRECTION * Math.pow(10, peakDb / 20);
  const ampPercent = (ampLinear / mean) * 100;

  if (ampPercent < 5) {
    return { kind: "flicker", detected: false, confidence: 0, evidence: "" };
  }

  const peakFreqHz = (peakBin * resampleRate) / resampledLength;

  // Mains alias check
  const alias100 = mainsAlias(100, fps);
  const alias120 = mainsAlias(120, fps);
  const isAlias =
    Math.abs(peakFreqHz - alias100) < 0.5 ||
    Math.abs(peakFreqHz - alias120) < 0.5;

  if (isAlias) {
    const confidence = clamp((ampPercent - 5) / 20, 0, 1) * 0.5;
    const evidence =
      `${peakFreqHz.toFixed(1)} Hz flicker, ${ampPercent.toFixed(1)} % amplitude — may be normal mains ripple seen by the camera`;
    return { kind: "flicker", detected: true, confidence, evidence };
  }

  const confidence = clamp((ampPercent - 5) / 20, 0, 1);
  const evidence =
    `${peakFreqHz.toFixed(1)} Hz flicker, ${ampPercent.toFixed(1)} % amplitude`;

  return { kind: "flicker", detected: true, confidence, evidence };
}

/** Binary search for the last index where timestamps[i] <= t. */
function findInterpolationIndex(timestamps: Float32Array, t: number): number {
  let lo = 0;
  let hi = timestamps.length - 1;
  if (t <= timestamps[0]) return -1;
  if (t >= timestamps[hi]) return hi;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (timestamps[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Mains alias frequency for a signal at f Hz sampled at fps frames/sec.
 *  alias = |(f + fps/2) mod fps − fps/2|
 */
function mainsAlias(f: number, fps: number): number {
  return Math.abs(((f + fps / 2) % fps) - fps / 2);
}
