import { magnitudeSpectrum, median, clamp } from "./fft.ts";
import type { Finding } from "./types.ts";

// A real coil whine must be audible — well above floating-point noise floor.
// At -60 dB absolute, the signal is 1/1000th of full scale; below that it is not real.
const MIN_ABS_DB = -60;

/** Detects coil whine: a narrow, steady high-frequency tone (8–18 kHz).
 *
 *  Peak must be ≥ 20 dB above the local floor, and the -6 dB bandwidth
 *  must be ≤ 500 Hz. The upper bound is capped at min(18000, sampleRate/2 − 1000)
 *  so we never read past Nyquist on 44.1 kHz devices.
 */
export function detectWhine(samples: Float32Array, sampleRate: number): Finding {
  const { magnitudes, binHz } = magnitudeSpectrum(samples, sampleRate);

  if (magnitudes.length === 0 || binHz === 0) {
    return { kind: "whine", detected: false, confidence: 0, evidence: "" };
  }

  const maxHz = Math.min(18000, sampleRate / 2 - 1000);
  const loHz = 8000;

  if (maxHz <= loHz) {
    // Sample rate too low to have an 8 kHz range
    return { kind: "whine", detected: false, confidence: 0, evidence: "" };
  }

  const loBin = Math.round(loHz / binHz);
  const hiBin = Math.min(Math.round(maxHz / binHz), magnitudes.length - 1);

  if (loBin >= hiBin) {
    return { kind: "whine", detected: false, confidence: 0, evidence: "" };
  }

  // Find peak in the 8 kHz–maxHz band
  let peakBin = loBin;
  let peakDb = magnitudes[loBin];
  for (let k = loBin + 1; k <= hiBin; k++) {
    if (magnitudes[k] > peakDb) {
      peakDb = magnitudes[k];
      peakBin = k;
    }
  }

  // Reject sub-threshold absolute levels (floating-point noise, not real signals)
  if (peakDb < MIN_ABS_DB) {
    return { kind: "whine", detected: false, confidence: 0, evidence: "" };
  }

  const subRange = magnitudes.slice(loBin, hiBin + 1);
  const localFloor = median(subRange);

  const aboveFloor = peakDb - localFloor;
  if (aboveFloor < 20) {
    return { kind: "whine", detected: false, confidence: 0, evidence: "" };
  }

  // -6 dB bandwidth: walk left and right until magnitude drops below peakDb − 6
  const threshold6dB = peakDb - 6;
  let leftBin = peakBin;
  while (leftBin > loBin && magnitudes[leftBin - 1] >= threshold6dB) leftBin--;
  let rightBin = peakBin;
  while (rightBin < hiBin && magnitudes[rightBin + 1] >= threshold6dB) rightBin++;

  const bandwidth = (rightBin - leftBin) * binHz;

  if (bandwidth > 500) {
    return { kind: "whine", detected: false, confidence: 0, evidence: "" };
  }

  const confidence = clamp(
    (aboveFloor - 20) / 20 + (1 - bandwidth / 500) * 0.3,
    0,
    1,
  );

  const freqKHz = ((peakBin * binHz) / 1000).toFixed(2);
  const evidence = `${freqKHz} kHz, ${aboveFloor.toFixed(1)} dB above local floor`;

  return { kind: "whine", detected: true, confidence, evidence };
}
