import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fc from "fast-check";
import { detectWhine } from "../src/detect/whine.ts";
import { sineTone, whiteNoise } from "./helpers.ts";

const DUR = 3;
const fround = Math.fround;

describe("detectWhine", () => {
  it("detects narrow tone 8–18 kHz at 48000 Hz sample rate", () => {
    fc.assert(
      fc.property(fc.integer({ min: 8000, max: 18000 }), (freq) => {
        const sig = sineTone(freq, DUR, 48000, 0.6);
        const result = detectWhine(sig, 48000);
        assert.ok(result.detected, `expected detected=true for ${freq} Hz at 48kHz, evidence: ${result.evidence}`);
        return true;
      }),
      { numRuns: 30 },
    );
  });

  it("detects narrow tone 8–18 kHz at 44100 Hz sample rate", () => {
    fc.assert(
      fc.property(fc.integer({ min: 8000, max: 18000 }), (freq) => {
        const sig = sineTone(freq, DUR, 44100, 0.6);
        const result = detectWhine(sig, 44100);
        assert.ok(result.detected, `expected detected=true for ${freq} Hz at 44100Hz, evidence: ${result.evidence}`);
        return true;
      }),
      { numRuns: 30 },
    );
  });

  it("detects 12 kHz tone at 44100 Hz", () => {
    const sig = sineTone(12000, DUR, 44100, 0.6);
    const result = detectWhine(sig, 44100);
    assert.ok(result.detected, `expected detected=true for 12 kHz at 44100 Hz, evidence: ${result.evidence}`);
  });

  it("detects 12 kHz tone at 48000 Hz", () => {
    const sig = sineTone(12000, DUR, 48000, 0.6);
    const result = detectWhine(sig, 48000);
    assert.ok(result.detected, `expected detected=true for 12 kHz at 48000 Hz, evidence: ${result.evidence}`);
  });

  it("rejects white noise", () => {
    fc.assert(
      fc.property(fc.float({ min: fround(0.01), max: fround(0.5), noNaN: true }), (amp) => {
        const sig = whiteNoise(DUR, 48000, amp);
        const result = detectWhine(sig, 48000);
        assert.ok(!result.detected, `expected detected=false for white noise, evidence: ${result.evidence}`);
        return true;
      }),
      { numRuns: 20 },
    );
  });

  it("rejects broadband 8–18 kHz signal (white noise has no narrow peak)", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        // White noise fills all bins uniformly — no single bin stands out 20 dB above
        // its neighbours, so the peak-above-floor check will reject it.
        const sr = 48000;
        const sig = whiteNoise(DUR, sr, 0.3);
        const result = detectWhine(sig, sr);
        assert.ok(!result.detected, `expected detected=false for white noise broadband, evidence: ${result.evidence}`);
        return true;
      }),
      { numRuns: 5 },
    );
  });

  it("rejects tone below 8 kHz", () => {
    fc.assert(
      fc.property(fc.integer({ min: 100, max: 7900 }), (freq) => {
        const sig = sineTone(freq, DUR, 48000, 0.6);
        const result = detectWhine(sig, 48000);
        assert.ok(!result.detected, `expected detected=false for ${freq} Hz, evidence: ${result.evidence}`);
        return true;
      }),
      { numRuns: 30 },
    );
  });

  it("rejects tone above sampleRate/2 − 1 kHz", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        // At 48000 Hz, the whine detector's upper limit is min(18000, 23000) = 18000 Hz.
        // A tone at 23500 Hz (sampleRate/2 − 500) is above that cap and must be rejected.
        const sr = 48000;
        const freq = sr / 2 - 500; // 23500 Hz
        const sig = sineTone(freq, DUR, sr, 0.6);
        const result = detectWhine(sig, sr);
        assert.ok(!result.detected, `expected detected=false for ${freq} Hz (above cap), evidence: ${result.evidence}`);
        return true;
      }),
      { numRuns: 5 },
    );
  });

  it("confidence is always in [0, 1]", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(new Float32Array(Math.round(DUR * 48000))),
          fc.integer({ min: 8000, max: 18000 }).map((f) => sineTone(f, DUR, 48000, 0.6)),
          fc.float({ min: fround(0.01), max: fround(0.5), noNaN: true }).map((a) => whiteNoise(DUR, 48000, a)),
        ),
        (sig) => {
          const result = detectWhine(sig, 48000);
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
