import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fc from "fast-check";
import { detectFlicker } from "../src/detect/flicker.ts";
import { brightnessWave } from "./helpers.ts";

const MEAN = 128;
const DUR = 10; // seconds
const fr = Math.fround;

describe("detectFlicker", () => {
  // Detects 2–15 Hz brightness wave at high fps.
  // Use freq min=2.5 to stay clear of the FFT bin boundary at ~1.9 Hz:
  // the 2 Hz bin starts at 1.953 Hz; a signal at exactly 2.0 Hz falls right on that
  // bin, but Hann leakage means signals as low as 1.9 Hz also land there.
  // Starting at 2.5 Hz gives a full bin of clearance.
  it("detects 2–15 Hz brightness wave at high fps (120)", () => {
    fc.assert(
      fc.property(
        fc.float({ min: fr(2.5), max: fr(15), noNaN: true }),
        fc.float({ min: fr(6), max: fr(50), noNaN: true }),
        (freq, ampPct) => {
          const { brightness, timestamps } = brightnessWave(freq, ampPct, MEAN, DUR, 120);
          const result = detectFlicker(brightness, timestamps, 120);
          assert.ok(
            result.detected,
            `expected detected=true for ${freq.toFixed(2)} Hz, ${ampPct.toFixed(1)} %, evidence: ${result.evidence}`,
          );
          return true;
        },
      ),
      { numRuns: 30 },
    );
  });

  it("detects at fps-limited band edge (14 Hz at fps=30, maxSearch=14)", () => {
    // maxSearchHz = min(15, 30/2 − 1) = 14 exactly
    const freq = 14;
    const { brightness, timestamps } = brightnessWave(freq, 25, MEAN, DUR, 30);
    const result = detectFlicker(brightness, timestamps, 30);
    assert.ok(
      result.detected,
      `expected detected=true for ${freq} Hz at fps=30, evidence: ${result.evidence}`,
    );
  });

  it("rejects brightness wave below 2 Hz", () => {
    // Use max=1.85 to stay clear of the ~1.9 Hz region where Hann spectral leakage
    // from the 2 Hz FFT bin bleeds over. Signals at ≤ 1.85 Hz are reliably rejected.
    fc.assert(
      fc.property(fc.float({ min: fr(0.1), max: fr(1.85), noNaN: true }), (freq) => {
        const { brightness, timestamps } = brightnessWave(freq, 20, MEAN, DUR, 120);
        const result = detectFlicker(brightness, timestamps, 120);
        assert.ok(
          !result.detected,
          `expected detected=false for ${freq.toFixed(2)} Hz, evidence: ${result.evidence}`,
        );
        return true;
      }),
      { numRuns: 20 },
    );
  });

  it("rejects brightness wave above fps/2−1 (above search band)", () => {
    // At fps=120, maxSearchHz = min(15, 59) = 15. A 60 Hz wave (fps/2) is above search band.
    const fps = 120;
    const freq = fps / 2; // 60 Hz
    const { brightness, timestamps } = brightnessWave(freq, 20, MEAN, DUR, fps);
    const result = detectFlicker(brightness, timestamps, fps);
    assert.ok(
      !result.detected,
      `expected detected=false for ${freq} Hz at fps=${fps}, evidence: ${result.evidence}`,
    );
  });

  it("rejects amplitude < 5%", () => {
    // Use max=4.5 to stay comfortably below the 5 % threshold after Hann correction
    fc.assert(
      fc.property(fc.float({ min: fr(0.1), max: fr(4.5), noNaN: true }), (ampPct) => {
        const { brightness, timestamps } = brightnessWave(8, ampPct, MEAN, DUR, 120);
        const result = detectFlicker(brightness, timestamps, 120);
        assert.ok(
          !result.detected,
          `expected detected=false for ampPct=${ampPct.toFixed(2)} %, evidence: ${result.evidence}`,
        );
        return true;
      }),
      { numRuns: 20 },
    );
  });

  it("rejects constant brightness (flat signal)", () => {
    const brightness = new Float32Array(DUR * 30).fill(MEAN);
    const timestamps = Float32Array.from({ length: DUR * 30 }, (_, i) => i / 30);
    const result = detectFlicker(brightness, timestamps, 30);
    assert.ok(!result.detected, `expected detected=false for flat signal`);
  });

  it("rejects too-dark scene (mean brightness < 5)", () => {
    const { brightness, timestamps } = brightnessWave(8, 20, 2, DUR, 120);
    const result = detectFlicker(brightness, timestamps, 120);
    assert.ok(!result.detected, `expected detected=false for dark scene, evidence: ${result.evidence}`);
  });

  it("mains alias detected with halved confidence (100 Hz aliased at fps=30)", () => {
    // alias(100, 30) = |(100 + 15) mod 30 − 15| = |115 mod 30 − 15| = |25 − 15| = 10 Hz
    const fps = 30;
    const aliasFreq = Math.abs(((100 + fps / 2) % fps) - fps / 2); // 10 Hz
    const { brightness, timestamps } = brightnessWave(aliasFreq, 30, MEAN, DUR, fps);
    const result = detectFlicker(brightness, timestamps, fps);
    assert.ok(result.detected, `expected detected=true for mains alias, evidence: ${result.evidence}`);
    assert.ok(
      result.confidence <= 0.5,
      `expected confidence ≤ 0.5 for mains alias, got ${result.confidence}, evidence: ${result.evidence}`,
    );
    assert.ok(
      result.evidence.includes("mains ripple"),
      `expected "mains ripple" in evidence, got: ${result.evidence}`,
    );
  });

  it("confidence is always in [0, 1]", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(null).map(() => {
            const brightness = new Float32Array(DUR * 30).fill(MEAN);
            const timestamps = Float32Array.from({ length: DUR * 30 }, (_, i) => i / 30);
            return { brightness, timestamps, fps: 30 };
          }),
          fc.float({ min: fr(2), max: fr(15), noNaN: true }).map((f) => {
            const { brightness, timestamps } = brightnessWave(f, 20, MEAN, DUR, 120);
            return { brightness, timestamps, fps: 120 };
          }),
          fc.float({ min: fr(0.1), max: fr(1.9), noNaN: true }).map((f) => {
            const { brightness, timestamps } = brightnessWave(f, 20, MEAN, DUR, 30);
            return { brightness, timestamps, fps: 30 };
          }),
        ),
        ({ brightness, timestamps, fps }) => {
          const result = detectFlicker(brightness, timestamps, fps);
          assert.ok(
            result.confidence >= 0 && result.confidence <= 1,
            `confidence out of range: ${result.confidence}`,
          );
          return true;
        },
      ),
      { numRuns: 50 },
    );
  });
});

// Found in the browser, not by the original properties: they only used 10 s captures, where resampling to a
// power-of-two grid happened to be ~2 % off. Real captures stop early or drop frames, so the length varies.
describe("detectFlicker reports the true frequency for any capture length", () => {
  it("finds a 3–9 Hz flicker within 0.3 Hz for 4–10 s captures at 24–60 fps", () => {
    fc.assert(
      fc.property(
        fc.float({ min: fr(3), max: fr(9), noNaN: true }),
        fc.float({ min: fr(4), max: fr(10), noNaN: true }),
        fc.integer({ min: 24, max: 60 }),
        (freq, dur, fps) => {
          fc.pre(freq < fps / 2 - 1);
          const { brightness, timestamps } = brightnessWave(freq, 20, MEAN, dur, fps);
          const f = detectFlicker(brightness, timestamps, fps);
          assert.ok(f.detected, `not detected: ${freq.toFixed(2)} Hz, ${dur.toFixed(1)} s, ${fps} fps`);
          const reported = parseFloat(f.evidence);
          // The mains-alias rule may legitimately relabel; the frequency must still be right.
          assert.ok(Math.abs(reported - freq) <= 0.3, `reported ${reported} Hz for ${freq.toFixed(2)} Hz (${dur.toFixed(1)} s, ${fps} fps)`);
          return true;
        },
      ),
      { numRuns: 60 },
    );
  });

  it("works on camera-scale brightness (0–255) from a dim light", () => {
    const { brightness, timestamps } = brightnessWave(6, 20, 40, 8, 30);
    assert.ok(detectFlicker(brightness, timestamps, 30).detected);
  });
});

// Found by a rare property failure (11.76 Hz at 6 % amplitude, 120 fps, not detected): the amplitude was read from
// the tallest bin only, which is up to ~15 % low when the flicker falls between two bins.
describe("detectFlicker measures amplitude wherever the frequency falls", () => {
  it("reports a 6–30 % flicker's amplitude within 1.5 points, between bins or on them", () => {
    fc.assert(
      fc.property(
        fc.float({ min: fr(2.5), max: fr(14), noNaN: true }),
        fc.float({ min: fr(6), max: fr(30), noNaN: true }),
        (freq, amp) => {
          const { brightness, timestamps } = brightnessWave(freq, amp, MEAN, 10, 120);
          const f = detectFlicker(brightness, timestamps, 120);
          assert.ok(f.detected, `not detected: ${freq.toFixed(2)} Hz at ${amp.toFixed(1)} %`);
          const reported = parseFloat(f.evidence.split(",")[1]);
          assert.ok(Math.abs(reported - amp) <= 1.5, `reported ${reported} % for ${amp.toFixed(1)} % at ${freq.toFixed(2)} Hz`);
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });
});
