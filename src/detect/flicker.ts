import { magnitudeSpectrum, median, clamp } from "./fft.ts";
import type { Finding } from "./types.ts";


/** Detects light flicker: a periodic brightness oscillation (2–15 Hz) in a camera feed.
 *
 *  Steps:
 *  1. Darkness guard: reject if mean brightness < 5.
 *  2. Detrend: subtract mean.
 *  3. Resample timestamps → uniform 100 Hz grid, padded to next power of two
 *     so the FFT has predictable bin spacing and needs no internal zero-padding.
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

  // Pad to the next power of two ≥ the natural sample count so the FFT has
  // predictable bin spacing = resampleRate / N (no extra internal zero-padding).
  const naturalLength = Math.max(2, Math.ceil(duration * resampleRate));
  const resampledLength = nextPow2(Math.min(naturalLength, 65536));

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
      resampled[i] = v - mean; // detrend
    }
  }

  // The grid spreads resampledLength points over the capture, so its true rate is resampledLength / duration, not a
  // fixed 100 Hz. Passing 100 Hz here scaled every frequency by (100 * duration / resampledLength): a 5 s capture
  // padded to 1024 points reported a 10 Hz flicker as about 5 Hz.
  const { magnitudes, binHz } = magnitudeSpectrum(resampled, resampledLength / duration);

  if (magnitudes.length === 0 || binHz === 0) {
    return { kind: "flicker", detected: false, confidence: 0, evidence: "" };
  }

  // Search band: 2 Hz up to min(15, fps/2 − 1) Hz.
  // Use round (not ceil) for loBin: with power-of-two N, binHz ≈ 0.098 Hz at N=1024,
  // so round(2/0.098) = 20 → bin 20 = 1.96 Hz ≈ 2 Hz (sub-bin precision).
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

  // A real flicker is a local peak. If the spectrum is still rising just outside the band, the "peak" at the band edge
  // is leakage from a slower (or faster) wave, such as someone's hand moving or the camera adjusting exposure.
  if (
    (peakBin === loBin && peakBin > 0 && magnitudes[peakBin - 1] > peakDb) ||
    (peakBin === hiBin && peakBin + 1 < magnitudes.length && magnitudes[peakBin + 1] > peakDb)
  ) {
    return { kind: "flicker", detected: false, confidence: 0, evidence: "" };
  }

  const subRange = magnitudes.slice(loBin, hiBin + 1);
  const noiseFloor = median(subRange);

  if (peakDb - noiseFloor < 6) {
    return { kind: "flicker", detected: false, confidence: 0, evidence: "" };
  }

  // Amplitude from the energy of the whole Hann main lobe (peak ± 2 bins), not the peak bin alone: a flicker that
  // falls between two bins reads up to ~15 % low in its tallest bin (scalloping loss), which let a 6 % flicker
  // measure under the 5 % threshold. For a Hann window, sum((|X_k|/N)^2) over the lobe = A^2 * 3/32.
  let lobe = 0;
  for (let k = Math.max(0, peakBin - 2); k <= Math.min(magnitudes.length - 1, peakBin + 2); k++) lobe += Math.pow(10, magnitudes[k] / 10);
  const ampLinear = Math.sqrt((32 / 3) * lobe);
  const ampPercent = (ampLinear / mean) * 100;

  if (ampPercent < 5) {
    return { kind: "flicker", detected: false, confidence: 0, evidence: "" };
  }

  // Correct frequency: bin index × Hz-per-bin (from the actual FFT size)
  const peakFreqHz = peakBin * binHz;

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

/** Binary search for the last index where timestamps[i] <= t. Returns -1 if t < first. */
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

/** Mains alias frequency for a signal at f Hz sampled at fps frames/sec. */
function mainsAlias(f: number, fps: number): number {
  return Math.abs(((f + fps / 2) % fps) - fps / 2);
}

/** Smallest power of two ≥ n. */
function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}
