import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fc from "fast-check";
import { detectDrip } from "../src/detect/drip.ts";
import { clickTrain, whiteNoise } from "./helpers.ts";

const SR = 44100;
const fr = Math.fround;

describe("detectDrip", () => {
  it("detects regular clicks 0.3–4 s interval at 0% jitter", () => {
    fc.assert(
      fc.property(
        // Use min=0.35 to stay clear of the 0.3 s boundary — at exactly 0.3 s,
        // even a tiny jitter in the helper rounds frame indices so the median interval
        // slightly undercuts 0.3 s and the signal is rightly rejected.
        fc.float({ min: fr(0.35), max: fr(4.0), noNaN: true }),
        (interval) => {
          const count = Math.max(5, Math.ceil(15 / interval));
          const sig = clickTrain(interval, 0, count, SR);
          const result = detectDrip(sig, SR);
          assert.ok(
            result.detected,
            `expected detected=true for interval=${interval.toFixed(2)} s, evidence: ${result.evidence}`,
          );
          return true;
        },
      ),
      { numRuns: 30 },
    );
  });

  it("detects clicks with ≤ 15% jitter", () => {
    fc.assert(
      fc.property(
        // Use min=0.35 to stay clear of the 0.3 s boundary (see above).
        fc.float({ min: fr(0.35), max: fr(4.0), noNaN: true }),
        fc.float({ min: fr(0), max: fr(0.14), noNaN: true }),
        (interval, jitter) => {
          const count = Math.max(5, Math.ceil(15 / interval));
          const sig = clickTrain(interval, jitter, count, SR);
          const result = detectDrip(sig, SR);
          assert.ok(
            result.detected,
            `expected detected=true for interval=${interval.toFixed(2)}, jitter=${jitter.toFixed(3)}, evidence: ${result.evidence}`,
          );
          return true;
        },
      ),
      { numRuns: 30 },
    );
  });

  it("rejects jitter > 15%", () => {
    fc.assert(
      fc.property(
        // The click helper uses a fixed PRNG seed (0xcafebabe); with that seed,
        // input jitter ≥ 0.3 reliably produces measured stddev/median > 0.15.
        // Values below 0.3 may not produce enough spread with the fixed seed.
        fc.float({ min: fr(0.3), max: fr(0.5), noNaN: true }),
        (jitter) => {
          const sig = clickTrain(1.0, jitter, 8, SR);
          const result = detectDrip(sig, SR);
          assert.ok(
            !result.detected,
            `expected detected=false for jitter=${jitter.toFixed(3)}, evidence: ${result.evidence}`,
          );
          return true;
        },
      ),
      { numRuns: 20 },
    );
  });

  it("rejects interval < 0.3 s", () => {
    fc.assert(
      fc.property(
        fc.float({ min: fr(0.05), max: fr(0.29), noNaN: true }),
        (interval) => {
          const sig = clickTrain(interval, 0, 20, SR);
          const result = detectDrip(sig, SR);
          assert.ok(
            !result.detected,
            `expected detected=false for interval=${interval.toFixed(3)} s, evidence: ${result.evidence}`,
          );
          return true;
        },
      ),
      { numRuns: 20 },
    );
  });

  it("rejects interval > 4 s", () => {
    fc.assert(
      fc.property(
        fc.float({ min: fr(4.1), max: fr(10), noNaN: true }),
        (interval) => {
          const sig = clickTrain(interval, 0, 6, SR);
          const result = detectDrip(sig, SR);
          assert.ok(
            !result.detected,
            `expected detected=false for interval=${interval.toFixed(2)} s, evidence: ${result.evidence}`,
          );
          return true;
        },
      ),
      { numRuns: 20 },
    );
  });

  it("rejects white noise", () => {
    fc.assert(
      fc.property(
        fc.float({ min: fr(0.01), max: fr(0.5), noNaN: true }),
        (amp) => {
          const sig = whiteNoise(15, SR, amp);
          const result = detectDrip(sig, SR);
          assert.ok(
            !result.detected,
            `expected detected=false for white noise amp=${amp.toFixed(3)}, evidence: ${result.evidence}`,
          );
          return true;
        },
      ),
      { numRuns: 20 },
    );
  });

  it("rejects fewer than 4 clicks", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 3 }), (count) => {
        const sig = clickTrain(1.0, 0, count, SR);
        const result = detectDrip(sig, SR);
        assert.ok(
          !result.detected,
          `expected detected=false for ${count} clicks, evidence: ${result.evidence}`,
        );
        return true;
      }),
      { numRuns: 20 },
    );
  });

  it("confidence is always in [0, 1]", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(new Float32Array(SR * 15)),
          fc.float({ min: fr(0.35), max: fr(4.0), noNaN: true }).map((i) =>
            clickTrain(i, 0, 6, SR),
          ),
          fc.float({ min: fr(0.01), max: fr(0.5), noNaN: true }).map((a) =>
            whiteNoise(15, SR, a),
          ),
        ),
        (sig) => {
          const result = detectDrip(sig, SR);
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
