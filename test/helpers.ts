/** Shared signal synthesis helpers for detector property tests.
 *  Pure functions; no browser APIs.
 */

/** Pure sine tone at the given frequency. */
export function sineTone(
  freq: number,
  durationSec: number,
  sampleRate: number,
  amplitude = 0.5,
): Float32Array {
  const n = Math.round(durationSec * sampleRate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = amplitude * Math.sin((2 * Math.PI * freq * i) / sampleRate);
  }
  return out;
}

/** Sum of harmonics: fundamental + (count-1) overtones at equal amplitude. */
export function harmonics(
  fundamentalHz: number,
  count: number,
  sampleRate: number,
  durationSec: number,
  amplitude = 0.5,
): Float32Array {
  const n = Math.round(durationSec * sampleRate);
  const out = new Float32Array(n);
  for (let h = 1; h <= count; h++) {
    const f = fundamentalHz * h;
    for (let i = 0; i < n; i++) {
      out[i] += amplitude * Math.sin((2 * Math.PI * f * i) / sampleRate);
    }
  }
  return out;
}

/** White noise (uniform [-1, 1] scaled by amplitude). Uses a seeded PRNG
 *  (xorshift32) so tests are reproducible without a true RNG seed parameter.
 */
export function whiteNoise(
  durationSec: number,
  sampleRate: number,
  amplitude = 0.3,
  seed = 0xdeadbeef,
): Float32Array {
  const n = Math.round(durationSec * sampleRate);
  const out = new Float32Array(n);
  let state = seed >>> 0;
  for (let i = 0; i < n; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    out[i] = amplitude * ((state >>> 0) / 0x100000000 * 2 - 1);
  }
  return out;
}

/** Pink (1/f) noise by summing many octave sine-waves at decreasing amplitude.
 *  Strong low-frequency energy, intended to stress the hum local-floor logic.
 */
export function pinkNoise(
  durationSec: number,
  sampleRate: number,
  amplitude = 0.5,
): Float32Array {
  const n = Math.round(durationSec * sampleRate);
  const out = new Float32Array(n);
  // Sum tones at octaves from 20 Hz up to Nyquist/2 with 1/f amplitude rolloff
  let freq = 20;
  let octave = 1;
  while (freq < sampleRate / 4) {
    const a = amplitude / octave;
    for (let i = 0; i < n; i++) {
      out[i] += a * Math.sin((2 * Math.PI * freq * i) / sampleRate);
    }
    freq *= 2;
    octave++;
  }
  // Normalise to avoid clipping
  let peak = 0;
  for (let i = 0; i < n; i++) if (Math.abs(out[i]) > peak) peak = Math.abs(out[i]);
  if (peak > 0) for (let i = 0; i < n; i++) out[i] = (out[i] / peak) * amplitude;
  return out;
}

/** Click train: sharp Gaussian pulses repeating at intervalSec ± jitter fraction.
 *  Uses a simple seeded PRNG so the jitter is deterministic given the same seed.
 *
 *  Returns `{ signal, times }` where `times` are the exact click timestamps in seconds.
 *  Callers that only need the signal can destructure: `const { signal } = clickTrain(...)`.
 */
export function clickTrain(
  intervalSec: number,
  jitter: number,
  count: number,
  sampleRate: number,
  amplitude = 0.9,
  seed = 0xcafebabe,
): { signal: Float32Array; times: number[] } {
  // Estimate required duration
  const totalSec = count * intervalSec * 1.5 + 1;
  const n = Math.round(totalSec * sampleRate);
  const out = new Float32Array(n);

  let state = seed >>> 0;
  const rand = (): number => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };

  // Click width in samples: ~2 ms Gaussian pulse
  const sigma = Math.round(sampleRate * 0.002);
  const halfW = Math.round(3 * sigma);

  const times: number[] = [];
  let t = Math.round(0.1 * sampleRate); // first click at 100 ms
  for (let c = 0; c < count; c++) {
    times.push(t / sampleRate);
    // Add Gaussian pulse at sample t
    for (let d = -halfW; d <= halfW; d++) {
      const s = t + d;
      if (s >= 0 && s < n) {
        out[s] += amplitude * Math.exp(-0.5 * (d / sigma) ** 2);
      }
    }
    // Next click time with jitter
    const variation = jitter > 0 ? (rand() * 2 - 1) * jitter * intervalSec : 0;
    t += Math.round((intervalSec + variation) * sampleRate);
  }
  return { signal: out, times };
}

/** Compute the realised jitter ratio stddev(intervals)/median(intervals) from click times.
 *  Returns 0 for fewer than 2 clicks.
 */
export function realisedJitter(times: number[]): number {
  if (times.length < 2) return 0;
  const intervals: number[] = [];
  for (let i = 1; i < times.length; i++) intervals.push(times[i] - times[i - 1]);
  const sorted = [...intervals].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const med =
    sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];
  if (med <= 0) return 1;
  const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
  const variance =
    intervals.reduce((a, b) => a + (b - mean) ** 2, 0) / intervals.length;
  return Math.sqrt(variance) / med;
}

/** Compute the median inter-click interval from click times.
 *  Returns 0 for fewer than 2 clicks.
 */
export function realisedMedianInterval(times: number[]): number {
  if (times.length < 2) return 0;
  const intervals: number[] = [];
  for (let i = 1; i < times.length; i++) intervals.push(times[i] - times[i - 1]);
  const sorted = [...intervals].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/** Brightness wave: a sinusoidal brightness series at freqHz with ampPct percent amplitude
 *  around a mean value, sampled at the given fps for durationSec seconds.
 */
export function brightnessWave(
  freqHz: number,
  ampPct: number,
  mean: number,
  durationSec: number,
  fps: number,
): { brightness: Float32Array; timestamps: Float32Array } {
  const n = Math.round(durationSec * fps);
  const brightness = new Float32Array(n);
  const timestamps = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / fps;
    timestamps[i] = t;
    brightness[i] = mean + (mean * ampPct / 100) * Math.sin(2 * Math.PI * freqHz * t);
  }
  return { brightness, timestamps };
}

/** Add two Float32Arrays sample-by-sample (pads shorter with zeros). */
export function addSignals(a: Float32Array, b: Float32Array): Float32Array {
  const n = Math.max(a.length, b.length);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (a[i] ?? 0) + (b[i] ?? 0);
  return out;
}
