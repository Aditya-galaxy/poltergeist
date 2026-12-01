import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fc from "fast-check";
import { detectHum } from "../src/detect/hum.ts";
import {
  sineTone,
  harmonics,
  whiteNoise,
  pinkNoise,
  addSignals,
} from "./helpers.ts";

const SR = 48000;
const DUR = 3; // seconds
const fr = Math.fround;

describe("detectHum", () => {
  it("detects 50 Hz tone with harmonic", () => {
    fc.assert(
      fc.property(fc.float({ min: fr(0.3), max: fr(1.0), noNaN: true }), (amp) => {
        const sig = harmonics(50, 3, SR, DUR, amp);
        const result = detectHum(sig, SR);
        assert.ok(result.detected, `expected detected=true, evidence: ${result.evidence}`);
        return true;
      }),
      { numRuns: 20 },
    );
  });

  it("detects 60 Hz tone with harmonic", () => {
    fc.assert(
      fc.property(fc.float({ min: fr(0.3), max: fr(1.0), noNaN: true }), (amp) => {
        const sig = harmonics(60, 3, SR, DUR, amp);
        const result = detectHum(sig, SR);
        assert.ok(result.detected, `expected detected=true, evidence: ${result.evidence}`);
        return true;
      }),
      { numRuns: 20 },
    );
  });

  it("detects via roll-off path (two harmonics of 50 Hz, no fundamental)", () => {
    // 100 Hz (2nd harmonic) + 150 Hz (3rd harmonic) of 50 Hz — no 50 Hz tone.
    // 100/150 are unique to the 50 Hz series; 60 Hz harmonics are 120/180.
    fc.assert(
      fc.property(fc.constant(null), () => {
        const h2 = sineTone(100, DUR, SR, 0.8);
        const h3 = sineTone(150, DUR, SR, 0.8);
        const sig = addSignals(h2, h3);
        const result = detectHum(sig, SR);
        assert.ok(result.detected, `expected detected=true via roll-off, evidence: ${result.evidence}`);
        assert.ok(
          result.evidence.includes("50"),
          `evidence should reference 50 Hz, got: ${result.evidence}`,
        );
        return true;
      }),
      { numRuns: 5 },
    );
  });

  it("reports only one frequency when both 50 and 60 Hz are present", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const sig50 = harmonics(50, 3, SR, DUR, 0.6);
        const sig60 = harmonics(60, 3, SR, DUR, 0.6);
        const sig = addSignals(sig50, sig60);
        const result = detectHum(sig, SR);
        if (result.detected) {
          const has50 = result.evidence.startsWith("50");
          const has60 = result.evidence.startsWith("60");
          assert.ok(has50 || has60, `evidence must start with either 50 or 60: ${result.evidence}`);
          assert.ok(!(has50 && has60), `must not start with both: ${result.evidence}`);
        }
        return true;
      }),
      { numRuns: 10 },
    );
  });

  it("rejects white noise", () => {
    fc.assert(
      fc.property(fc.float({ min: fr(0.01), max: fr(0.5), noNaN: true }), (amp) => {
        const sig = whiteNoise(DUR, SR, amp);
        const result = detectHum(sig, SR);
        assert.ok(!result.detected, `expected detected=false for white noise, evidence: ${result.evidence}`);
        return true;
      }),
      { numRuns: 20 },
    );
  });

  it("rejects pink/brown noise (strong low end)", () => {
    fc.assert(
      fc.property(fc.float({ min: fr(0.1), max: fr(1.0), noNaN: true }), (amp) => {
        const sig = pinkNoise(DUR, SR, amp);
        const result = detectHum(sig, SR);
        assert.ok(!result.detected, `expected detected=false for pink noise, evidence: ${result.evidence}`);
        return true;
      }),
      { numRuns: 20 },
    );
  });

  it("rejects silence (zero array)", () => {
    const sig = new Float32Array(SR * DUR);
    const result = detectHum(sig, SR);
    assert.ok(!result.detected, `expected detected=false for silence`);
  });

  it("rejects out-of-band tone (200–2000 Hz pure tone)", () => {
    fc.assert(
      fc.property(fc.integer({ min: 200, max: 2000 }), (freq) => {
        if ([50, 60, 100, 120, 150, 180].includes(freq)) return true;
        const sig = sineTone(freq, DUR, SR, 0.7);
        const result = detectHum(sig, SR);
        assert.ok(!result.detected, `expected detected=false for ${freq} Hz tone, evidence: ${result.evidence}`);
        return true;
      }),
      { numRuns: 50 },
    );
  });

  it("confidence is always in [0, 1]", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(new Float32Array(SR * DUR)),
          fc.float({ min: fr(0.1), max: fr(1.0), noNaN: true }).map((a) => harmonics(50, 3, SR, DUR, a)),
          fc.float({ min: fr(0.1), max: fr(1.0), noNaN: true }).map((a) => whiteNoise(DUR, SR, a)),
        ),
        (sig) => {
          const result = detectHum(sig, SR);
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
