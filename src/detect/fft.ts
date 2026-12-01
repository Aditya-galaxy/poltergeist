// Radix-2 Cooley-Tukey FFT with Hann window, magnitude spectrum in dB.
// No browser APIs — safe to run in Node test environment.

/** Returns magnitude spectrum in dB (length N/2), Hann-windowed.
 *  N = next power of two ≤ 65536, so we never allocate more than 128 KB of floats.
 *  Formula: 20 * log10(|X[k]| / N)
 */
export function magnitudeSpectrum(
  samples: Float32Array,
  sampleRate: number,
): { magnitudes: Float32Array; binHz: number } {
  if (samples.length < 2) {
    return { magnitudes: new Float32Array(0), binHz: 0 };
  }

  // Pick FFT size: next power of two ≤ 65536
  const N = nextPow2(Math.min(samples.length, 65536));

  // Build real and imaginary arrays; apply Hann window and copy (or truncate/pad)
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const len = Math.min(samples.length, N);
  for (let i = 0; i < len; i++) {
    // Hann window: 0.5 * (1 - cos(2π i / (N-1)))
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
    re[i] = samples[i] * w;
  }
  // im is already zeroed

  fftInPlace(re, im, N);

  // Magnitude spectrum: only the first N/2 bins
  const half = N >> 1;
  const magnitudes = new Float32Array(half);
  for (let k = 0; k < half; k++) {
    const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    // dB: 20 * log10(mag / N), floor at -120 dB to avoid -Infinity
    magnitudes[k] = mag > 0 ? 20 * Math.log10(mag / N) : -120;
  }

  return { magnitudes, binHz: sampleRate / N };
}

/** In-place radix-2 Cooley-Tukey FFT (Decimation-In-Time).
 *  N must be a power of two. re and im are modified in place.
 */
function fftInPlace(re: Float32Array, im: Float32Array, N: number): void {
  // Bit-reverse permutation
  let j = 0;
  for (let i = 1; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let tmp = re[i]; re[i] = re[j]; re[j] = tmp;
      tmp = im[i]; im[i] = im[j]; im[j] = tmp;
    }
  }

  // Butterfly stages
  for (let len = 2; len <= N; len <<= 1) {
    const half = len >> 1;
    const wRe = Math.cos((2 * Math.PI) / len);
    const wIm = -Math.sin((2 * Math.PI) / len); // negative = standard DFT convention
    for (let i = 0; i < N; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < half; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + half] * curRe - im[i + k + half] * curIm;
        const vIm = re[i + k + half] * curIm + im[i + k + half] * curRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + half] = uRe - vRe;
        im[i + k + half] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

/** Largest power of two ≤ n. n must be ≥ 1. */
function nextPow2(n: number): number {
  let p = 1;
  while (p * 2 <= n) p *= 2;
  return p;
}

/** Median of a Float32Array (non-destructive). */
export function median(arr: Float32Array): number {
  if (arr.length === 0) return 0;
  const sorted = Float32Array.from(arr).sort();
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/** Clamp value to [lo, hi]. */
export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** Standard deviation of a plain number array. */
export function stddev(arr: number[]): number {
  if (arr.length === 0) return 0;
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const variance = arr.reduce((a, b) => a + (b - mean) ** 2, 0) / arr.length;
  return Math.sqrt(variance);
}

/** Median of a plain number array. */
export function medianNumbers(arr: number[]): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}
