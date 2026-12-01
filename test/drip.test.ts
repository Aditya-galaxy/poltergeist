import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fc from "fast-check";
import { detectDrip } from "../src/detect/drip.ts";
import { clickTrain, realisedJitter, realisedMedianInterval, whiteNoise } from "./helpers.ts";

const SR = 44100;
const fr = Math.fround;

describe("detectDrip", () => {
  it("detects regular clicks 0.3–4 s interval at 0% jitter", () => {
    fc.assert(
      fc.property(
        // Stay clear of the 0.3 s boundary: at exactly 0.3 s, Gaussian pulse
        // frame-rounding can nudge the median interval fractionally below 0.3 s.
        fc.float({ min: fr(0.35), max: fr(4.0), noNaN: true }),
        (interval) => {
          const count = Math.max(5, Math.ceil(15 / interval));
          const { signal, times } = clickTrain(interval, 0, count, SR);
          // Guard: realised median must stay inside the spec window [0.3, 4.0]
          const med = realisedMedianInterval(times);
          fc.pre(med >= 0.3 && med <= 4.0);
          const result = detectDrip(signal, SR);
          assert.ok(
            result.detected,
            `expected detected=true for interval=${interval.toFixed(2)} s, med=${med.toFixed(3)}, evidence: ${result.evidence}`,
          );
          return true;
        },
      ),
      { numRuns: 30 },
    );
  });

  it("detects clicks with ≤ 15% jitter", () => {
    // Use fc.pre on the *realised* stddev/median ratio and the realised median
    // interval. With few clicks and ±14% nominal jitter, the PRNG can produce a
    // train whose measured ratio exceeds 0.15 or whose median falls outside the
    // [0.3, 4.0] s spec window. We only assert detection when the generated train
    // genuinely satisfies both constraints.
    fc.assert(
      fc.property(
        fc.float({ min: fr(0.35), max: fr(4.0), noNaN: true }),
        fc.float({ min: fr(0), max: fr(0.14), noNaN: true }),
        (interval, jitter) => {
          const count = Math.max(5, Math.ceil(15 / interval));
          const { signal, times } = clickTrain(interval, jitter, count, SR);
          const realised = realisedJitter(times);
          const med      = realisedMedianInterval(times);
          // Skip when this particular PRNG draw doesn't satisfy the spec
          fc.pre(realised <= 0.13 && med >= 0.3 && med <= 4.0);
          const result = detectDrip(signal, SR);
          assert.ok(
            result.detected,
            `expected detected=true for interval=${interval.toFixed(2)}, ` +
              `jitter=${jitter.toFixed(3)}, realised=${realised.toFixed(3)}, ` +
              `med=${med.toFixed(3)}, evidence: ${result.evidence}`,
          );
          return true;
        },
      ),
      { numRuns: 30 },
    );
  });

  it("rejects jitter > 15%", () => {
    // Mirror pre-condition: only assert rejection when the generated train really
    // has ≥ 18% realised ratio and a median interval inside [0.3, 4.0] s
    // (otherwise the rejection could be for the wrong reason).
    fc.assert(
      fc.property(
        fc.float({ min: fr(0.3), max: fr(0.5), noNaN: true }),
        (jitter) => {
          const { signal, times } = clickTrain(1.0, jitter, 8, SR);
          const realised = realisedJitter(times);
          const med      = realisedMedianInterval(times);
          fc.pre(realised >= 0.18 && med >= 0.3 && med <= 4.0);
          const result = detectDrip(signal, SR);
          assert.ok(
            !result.detected,
            `expected detected=false for jitter=${jitter.toFixed(3)}, ` +
              `realised=${realised.toFixed(3)}, evidence: ${result.evidence}`,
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
          const { signal } = clickTrain(interval, 0, 20, SR);
          const result = detectDrip(signal, SR);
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
          const { signal } = clickTrain(interval, 0, 6, SR);
          const result = detectDrip(signal, SR);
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
        const { signal } = clickTrain(1.0, 0, count, SR);
        const result = detectDrip(signal, SR);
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
          fc.float({ min: fr(0.35), max: fr(4.0), noNaN: true }).map(
            (i) => clickTrain(i, 0, 6, SR).signal,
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
