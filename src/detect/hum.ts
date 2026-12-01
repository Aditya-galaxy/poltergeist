import { magnitudeSpectrum, median, clamp } from "./fft.ts";
import type { Finding } from "./types.ts";

// Any real signal worth reporting must exceed this absolute dB level.
// Prevents sub-threshold spectral leakage from appearing "above floor" when the
// floor itself is at -140 dB (pure silence / near-silence recordings).
const MIN_ABS_DB = -60;

/** Detects mains hum at 50 Hz or 60 Hz with harmonics.
 *
 *  Path A: fundamental ≥ 15 dB above local floor AND ≥ 1 harmonic ≥ 10 dB above floor.
 *  Path B: ≥ 2 harmonics each ≥ 12 dB above floor (handles phone low-frequency roll-off).
 *
 *  Returns the single winner (50 or 60 Hz); never reports both.
 */
export function detectHum(samples: Float32Array, sampleRate: number): Finding {
  const { magnitudes, binHz } = magnitudeSpectrum(samples, sampleRate);

  if (magnitudes.length === 0 || binHz === 0) {
    return { kind: "hum", detected: false, confidence: 0, evidence: "" };
  }

  // Local floor: median of bins in 30–400 Hz range (avoids quiet high-frequency bins
  // pulling the whole-spectrum median down and causing false positives).
  const floorLo = Math.round(30 / binHz);
  const floorHi = Math.min(Math.round(400 / binHz), magnitudes.length - 1);
  const floorSlice = magnitudes.slice(floorLo, floorHi + 1);
  const localFloor = median(floorSlice);

  interface Candidate {
    f0: number;
    score: number;
    aboveFloor0: number;
    harmonicsConfirmed: number[];
  }

  const candidates: Candidate[] = [];

  for (const f0 of [50, 60]) {
    const k0 = Math.round(f0 / binHz);
    if (k0 <= 0 || k0 >= magnitudes.length) continue;

    const peak0 = peakAround(magnitudes, k0, 1);
    const aboveFloor0 = peak0 - localFloor;

    // Check harmonics: 2×f0 and 3×f0
    const harmonicFreqs = [2 * f0, 3 * f0];
    const harmonicsAbove10: number[] = [];
    const harmonicsAbove12: number[] = [];
    const confirmedHarmonicFreqs: number[] = [];

    for (const fh of harmonicFreqs) {
      const kh = Math.round(fh / binHz);
      if (kh <= 0 || kh >= magnitudes.length) continue;
      const peakH = peakAround(magnitudes, kh, 2);
      const aboveH = peakH - localFloor;
      // Require absolute minimum to avoid false positives from sub-noise leakage
      if (peakH >= MIN_ABS_DB && aboveH >= 10) {
        harmonicsAbove10.push(fh);
        confirmedHarmonicFreqs.push(fh);
      }
      if (peakH >= MIN_ABS_DB && aboveH >= 12) harmonicsAbove12.push(fh);
    }

    // Path A: strong fundamental + at least one harmonic ≥ 10 dB
    let scoreA = 0;
    if (peak0 >= MIN_ABS_DB && aboveFloor0 >= 15 && harmonicsAbove10.length >= 1) {
      scoreA = clamp(aboveFloor0 / 30 + harmonicsAbove10.length / 2, 0, 1);
    }

    // Path B: two harmonics each ≥ 12 dB (phone roll-off — no visible fundamental)
    let scoreB = 0;
    if (harmonicsAbove12.length >= 2) {
      scoreB = clamp(harmonicsAbove12.length * 0.4, 0, 0.8);
      // For Path B, include harmonics in the confirmed list even if fundamental is weak
      for (const fh of harmonicFreqs) {
        const kh = Math.round(fh / binHz);
        if (kh <= 0 || kh >= magnitudes.length) continue;
        const peakH = peakAround(magnitudes, kh, 2);
        if (peakH >= MIN_ABS_DB && peakH - localFloor >= 12 && !confirmedHarmonicFreqs.includes(fh)) {
          confirmedHarmonicFreqs.push(fh);
        }
      }
    }

    const score = Math.max(scoreA, scoreB);
    if (score > 0) {
      candidates.push({ f0, score, aboveFloor0, harmonicsConfirmed: confirmedHarmonicFreqs });
    }
  }

  if (candidates.length === 0) {
    return { kind: "hum", detected: false, confidence: 0, evidence: "" };
  }

  // Single winner: highest score; ties go to 50 Hz (first evaluated)
  candidates.sort((a, b) => b.score - a.score);
  const winner = candidates[0];

  const evidence =
    `${winner.f0} Hz, ${winner.aboveFloor0.toFixed(1)} dB above floor` +
    (winner.harmonicsConfirmed.length > 0
      ? `; harmonics at ${winner.harmonicsConfirmed.join(", ")} Hz`
      : "");

  return {
    kind: "hum",
    detected: true,
    confidence: winner.score,
    evidence,
  };
}

/** Peak magnitude within ±radius bins of centre, clamped to array bounds. */
function peakAround(mag: Float32Array, centre: number, radius: number): number {
  const lo = Math.max(0, centre - radius);
  const hi = Math.min(mag.length - 1, centre + radius);
  let peak = -Infinity;
  for (let i = lo; i <= hi; i++) {
    if (mag[i] > peak) peak = mag[i];
  }
  return peak;
}
